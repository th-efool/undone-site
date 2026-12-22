// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { render as testingRender, screen, fireEvent, waitFor, cleanup } from '@testing-library/react';
import React from 'react';

import { ToastProvider } from '@/src/client/components/global/Toast/ToastProvider';
const render = (ui: React.ReactNode) => testingRender(<ToastProvider>{ui}</ToastProvider>);
import { CohortIntakeScreen } from '../CohortIntakeScreen';
import { readIntakeDraft, saveIntakeDraft } from '../intake-draft';

const draft = {
  requestId: '54103d7b-2709-4dd6-bb18-522f96b97241',
  prompt: 'Learn distributed systems',
  mode: 'search' as const,
};

let assignMock = vi.fn();

beforeEach(() => {
  sessionStorage.clear();
  vi.restoreAllMocks();
  // The prompt bar asks for the screen size; jsdom has no matchMedia.
  window.matchMedia = (() => ({ matches: false, addEventListener() {}, removeEventListener() {} })) as unknown as typeof window.matchMedia;
  assignMock = vi.fn();
  Object.defineProperty(window, 'location', {
    configurable: true,
    value: { href: 'http://localhost:3000/', search: '', assign: assignMock },
    writable: true,
  });
});

afterEach(() => {
  cleanup();
  sessionStorage.clear();
});

const failWith = (code: string, status = 503) =>
  vi.fn().mockResolvedValue({ ok: false, status, json: async () => ({ code }) });

it('submits a submitted draft, navigates, and clears every stored copy of the intent', async () => {
  saveIntakeDraft(draft, 'owner-1', { submitted: true });
  sessionStorage.setItem('undone:landing-query', 'stale landing query');
  const fetchMock = vi.fn().mockResolvedValue({ ok: true, json: async () => ({ workspaceId: 'ws-12345' }) });
  global.fetch = fetchMock;

  render(<CohortIntakeScreen ownerId="owner-1" enabled={true} />);

  await waitFor(() => {
    expect(fetchMock).toHaveBeenCalledWith(
      '/api/cohort-builder/intake',
      expect.objectContaining({
        method: 'POST',
        body: JSON.stringify({ ...draft, expectedOwnerId: 'owner-1' }),
        signal: expect.anything(),
      }),
    );
    expect(assignMock).toHaveBeenCalledWith('/quest/build/ws-12345');
  });
  expect(sessionStorage.getItem('undone:cohort-intake')).toBeNull();
  expect(sessionStorage.getItem('undone:landing-query')).toBeNull();
});

it('does not auto-submit a half-typed draft; it sends the learner back to the home hero', async () => {
  saveIntakeDraft(draft, 'owner-1');
  const replaceSpy = vi.fn();
  Object.defineProperty(window, 'location', { configurable: true, value: { ...window.location, replace: replaceSpy, assign: vi.fn() } });
  const fetchMock = vi.fn();
  global.fetch = fetchMock;

  render(<CohortIntakeScreen ownerId="owner-1" enabled={true} />);

  await waitFor(() => expect(replaceSpy).toHaveBeenCalledWith('/'));
  expect(fetchMock.mock.calls.filter(call => call[1]?.method === 'POST')).toHaveLength(0);
  // Clean start page: no fake chat bubble, no pane tabs, no placeholder avatar.
  expect(screen.queryByText(/I’m looking for something new to learn/)).toBeNull();
  expect(screen.queryByRole('navigation', { name: 'Builder views' })).toBeNull();
  expect(screen.queryByRole('link', { name: 'Open your account' })).toBeNull();
});

it('shows a plain-language error with Try again for retryable failures, never the raw code', async () => {
  saveIntakeDraft(draft, 'owner-1', { submitted: true });
  global.fetch = failWith('DURABLE_DRIVER_REQUIRED');

  render(<CohortIntakeScreen ownerId="owner-1" enabled={true} />);

  const alert = await screen.findByRole('alert');
  expect(alert.textContent).toContain('Your words are saved');
  expect(alert.textContent).not.toContain('DURABLE_DRIVER_REQUIRED');
  expect(screen.getByRole('button', { name: /Try again/ })).toBeTruthy();
  expect(readIntakeDraft('owner-1')?.prompt).toBe('Learn distributed systems');
});

it('shows errors in plan mode too (not hidden behind the centered handoff)', async () => {
  saveIntakeDraft({ ...draft, mode: 'plan' }, 'owner-1', { submitted: true });
  global.fetch = failWith('INTAKE_UNAVAILABLE');

  render(<CohortIntakeScreen ownerId="owner-1" enabled={true} />);

  expect((await screen.findByRole('alert')).textContent).toContain('try again');
  expect(screen.getByRole('button', { name: /Try again/ })).toBeTruthy();
});

it('offers Edit instead of Retry for non-retryable codes and returns to the pre-filled prompt', async () => {
  saveIntakeDraft(draft, 'owner-1', { submitted: true });
  global.fetch = failWith('SESSION_CHANGED', 409);

  render(<CohortIntakeScreen ownerId="owner-1" enabled={true} />);

  await screen.findByRole('alert');
  expect(screen.queryByRole('button', { name: /Try again/ })).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: /Edit/ }));
  await waitFor(() => {
    const input = screen.getByRole('textbox', { name: 'What do you want to learn about?' }) as HTMLTextAreaElement;
    expect(input.value).toBe('Learn distributed systems');
  });
});

it('survives an HTML 502 page without crashing', async () => {
  saveIntakeDraft(draft, 'owner-1', { submitted: true });
  global.fetch = vi.fn().mockResolvedValue({
    ok: false,
    status: 502,
    text: async () => '<html><body>Bad gateway</body></html>',
  });

  render(<CohortIntakeScreen ownerId="owner-1" enabled={true} />);

  expect((await screen.findByRole('alert')).textContent).toContain('Undone is having a moment');
});

it('times out into a retryable message', async () => {
  saveIntakeDraft(draft, 'owner-1', { submitted: true });
  global.fetch = vi.fn().mockRejectedValue(new DOMException('The operation timed out', 'TimeoutError'));

  render(<CohortIntakeScreen ownerId="owner-1" enabled={true} />);

  expect((await screen.findByRole('alert')).textContent).toContain('taking longer than usual');
});

it('disabled: keeps prompt and every attachment, offers Browse cohorts and Discard', () => {
  saveIntakeDraft({
    ...draft,
    source: { label: 'Pasted text', text: 'Detailed source text to preserve' },
    sources: [{
      id: 'link-1', version: 1, label: 'Intro lecture', text: 'Lecture text', checksum: 'a'.repeat(64), state: 'ready',
      input: { kind: 'web', url: 'https://example.com/lecture' },
    }],
  }, 'owner-1');

  render(<CohortIntakeScreen ownerId="owner-1" enabled={false} />);

  expect(screen.getByText('Creating new cohorts is paused')).toBeTruthy();
  expect(screen.getAllByText('Learn distributed systems').some(el => el.closest('blockquote'))).toBe(true);
  expect(screen.getByText('Intro lecture')).toBeTruthy();
  expect(screen.getByText(/Retained text: Pasted text/)).toBeTruthy();
  expect(screen.getByRole('link', { name: /Browse cohorts/ }).getAttribute('href')).toBe('/explore');
  expect(screen.queryByText(/intake/i)).toBeNull();

  fireEvent.click(screen.getByRole('button', { name: 'Discard' }));
  expect(sessionStorage.getItem('undone:cohort-intake')).toBeNull();
  expect(screen.getByRole('link', { name: /Browse cohorts/ })).toBeTruthy();
});

it('clears the draft when Discard is clicked after a failure', async () => {
  saveIntakeDraft(draft, 'owner-1', { submitted: true });
  global.fetch = failWith('DURABLE_DRIVER_REQUIRED');

  render(<CohortIntakeScreen ownerId="owner-1" enabled={true} />);

  fireEvent.click(await screen.findByRole('button', { name: 'Discard' }));
  expect(screen.getByRole('textbox', { name: 'What do you want to learn about?' })).toBeTruthy();
  expect(sessionStorage.getItem('undone:cohort-intake')).toBeNull();
});
