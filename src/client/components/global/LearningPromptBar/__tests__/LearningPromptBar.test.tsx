// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import React from 'react';

import { ToastProvider } from '@/src/client/components/global/Toast/ToastProvider';
import { render as testingRender, screen, fireEvent, cleanup, act, waitFor } from '@testing-library/react';
const render = (ui: React.ReactElement, options?: Parameters<typeof testingRender>[1]) => testingRender(ui, { wrapper: ToastProvider, ...options });
import ReactDOMServer from 'react-dom/server';
import { hydrateRoot } from 'react-dom/client';

const pushMock = vi.fn();
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: pushMock }),
}));

vi.mock('next-auth/react', () => ({
  useSession: () => ({ data: { user: { id: 'test-user-123' } }, status: 'authenticated' }),
}));

import { LearningPromptBar, type LearningPromptBarHandle } from '../LearningPromptBar';
import { readIntakeDraft, saveIntakeDraft } from '@/src/modules/cohort-builder/client/cohortBuilder/intake-draft';

describe('LearningPromptBar Component (Unit B)', () => {
  let fetchMock: ReturnType<typeof vi.fn>;
  let postMock: ReturnType<typeof vi.fn<(url: string, init?: RequestInit) => Promise<unknown>>>;
  const posts = () => fetchMock.mock.calls.filter((call) => call[1]?.method === 'POST');

  beforeEach(() => {
    sessionStorage.clear();
    localStorage.clear();
    pushMock.mockReset();
    postMock = vi.fn();
    fetchMock = vi.fn((url: string, init?: RequestInit) =>
      init?.method === 'POST'
        ? postMock(url, init)
        : Promise.resolve({ ok: true, json: async () => ({ ownerId: 'test-user-123', enabled: true }) }),
    );
    global.fetch = fetchMock as unknown as typeof fetch;
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it('renders one Add link button, no Plus trigger, and no raw-text tabs', () => {
    render(<LearningPromptBar />);

    expect(screen.getByRole('button', { name: /Add link/i })).toBeTruthy();
    expect(screen.queryByRole('button', { name: /Add sources/i })).toBeNull();
    expect(screen.queryByLabelText(/Add sources/i)).toBeNull();
    expect(screen.getByRole('button', { name: /Upload reference material/i })).toBeTruthy();
    expect(screen.getByRole('button', { name: /Plan/i })).toBeTruthy();
    expect(screen.getByRole('button', { name: /Begin journey/i })).toBeTruthy();

    // Expand links
    fireEvent.click(screen.getByRole('button', { name: /Add link/i }));
    expect(screen.getByRole('region', { name: 'Attached links' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: /Paste raw text/i })).toBeNull();
  });

  it('toggling Plan mode on and off performs zero network fetches', () => {
    render(<LearningPromptBar />);
    const input = screen.getByLabelText('What do you want to learn about?');
    fireEvent.change(input, { target: { value: 'Distributed Systems Paxos' } });

    const planBtn = screen.getByRole('button', { name: /Plan/i });
    expect(planBtn.getAttribute('aria-pressed')).toBe('false');

    // Toggle on
    fireEvent.click(planBtn);
    expect(planBtn.getAttribute('aria-pressed')).toBe('true');
    expect(posts()).toHaveLength(0);

    // Toggle off
    fireEvent.click(planBtn);
    expect(planBtn.getAttribute('aria-pressed')).toBe('false');
    expect(posts()).toHaveLength(0);
  });

  it('default primary submit sends search mode once, while primary after Plan sends plan mode once', async () => {
    postMock.mockResolvedValue({
      ok: true,
      json: async () => ({ workspaceId: 'ws-search-1' }),
    });

    const { unmount } = render(<LearningPromptBar />);
    const input = screen.getByLabelText('What do you want to learn about?');
    fireEvent.change(input, { target: { value: 'Learning Rust' } });

    // Submit with search
    fireEvent.click(screen.getByRole('button', { name: /Begin journey/i }));
    await waitFor(() => {
      expect(posts()).toHaveLength(1);
    });

    const searchCallBody = JSON.parse(posts()[0][1].body);
    expect(searchCallBody.mode).toBe('search');
    expect(searchCallBody.prompt).toBe('Learning Rust');

    unmount();
    fetchMock.mockClear();
    postMock.mockClear();
    postMock.mockResolvedValue({
      ok: true,
      json: async () => ({ workspaceId: 'ws-plan-1' }),
    });

    render(<LearningPromptBar />);
    const input2 = screen.getByLabelText('What do you want to learn about?');
    fireEvent.change(input2, { target: { value: 'Learning Compilers' } });

    // Toggle plan mode
    fireEvent.click(screen.getByRole('button', { name: /Plan/i }));
    fireEvent.click(screen.getByRole('button', { name: /Start planning/i }));

    await waitFor(() => {
      expect(posts()).toHaveLength(1);
    });

    const planCallBody = JSON.parse(posts()[0][1].body);
    expect(planCallBody.mode).toBe('plan');
    expect(planCallBody.prompt).toBe('Learning Compilers');
  });

  it('prevents double synchronous submit before rerender', async () => {
    postMock.mockImplementation(() => new Promise((resolve) => setTimeout(() => resolve({
      ok: true,
      json: async () => ({ workspaceId: 'ws-slow-1' }),
    }), 50)));

    render(<LearningPromptBar />);
    const input = screen.getByLabelText('What do you want to learn about?');
    fireEvent.change(input, { target: { value: 'Concurrent click test' } });

    const beginBtn = screen.getByRole('button', { name: /Begin journey/i });
    // Click twice synchronously
    fireEvent.click(beginBtn);
    fireEvent.click(beginBtn);

    await waitFor(() => {
      expect(posts()).toHaveLength(1);
    });
    await waitFor(() => expect(pushMock).toHaveBeenCalledWith('/quest/build/ws-slow-1'));
    expect(posts()).toHaveLength(1);
  });

  it('a picked goal never brings up the keyboard on a touch screen, but still puts the cursor there with a mouse', () => {
    const box = React.createRef<LearningPromptBarHandle>();
    render(<LearningPromptBar ref={box} />);
    const input = screen.getByLabelText<HTMLTextAreaElement>('What do you want to learn about?');
    vi.stubGlobal('matchMedia', (query: string) => ({ matches: query.includes('coarse') }));
    act(() => box.current!.setPrompt('Guitar, finally'));
    expect(input.value).toBe('Guitar, finally');
    expect(document.activeElement).not.toBe(input);
    vi.stubGlobal('matchMedia', () => ({ matches: false }));
    act(() => box.current!.setPrompt('Everything about space'));
    expect(document.activeElement).toBe(input);
    vi.unstubAllGlobals();
  });

  it('an empty box sends the example it is showing', async () => {
    const onSubmit = vi.fn();
    render(<LearningPromptBar suggestion="Guitar, finally" onSubmit={onSubmit} />);
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: /Begin journey/i })); });
    expect(onSubmit).toHaveBeenCalledWith('Guitar, finally');
  });

  it('Enter submits in the selected mode; Shift+Enter inserts a newline', async () => {
    postMock.mockResolvedValue({
      ok: true,
      json: async () => ({ workspaceId: 'ws-enter' }),
    });

    render(<LearningPromptBar />);
    const input = screen.getByLabelText('What do you want to learn about?');
    fireEvent.change(input, { target: { value: 'Keyboard Shortcut Goal' } });
    fireEvent.keyDown(input, { key: 'Enter', shiftKey: true });
    await act(async () => { await Promise.resolve(); });
    expect(posts()).toHaveLength(0);

    fireEvent.keyDown(input, { key: 'Enter' });
    await waitFor(() => {
      expect(posts()).toHaveLength(1);
    });
    const callBody = JSON.parse(posts()[0][1].body);
    expect(callBody.mode).toBe('search');
    expect(callBody.prompt).toBe('Keyboard Shortcut Goal');
    expect(callBody.expectedOwnerId).toBe('test-user-123');
  });

  it('Enter inside link rows does not submit intake and close/reopen retains links', () => {
    render(<LearningPromptBar />);

    // Open links
    fireEvent.click(screen.getByRole('button', { name: /Add link/i }));
    const urlInput = screen.getByLabelText('Add link URL');
    fireEvent.change(urlInput, { target: { value: 'https://example.com/doc' } });
    fireEvent.keyDown(urlInput, { key: 'Enter' });

    // Intake fetch was NOT called
    expect(posts()).toHaveLength(0);

    // Link is added in DOM
    expect(screen.getByText('example.com/doc')).toBeTruthy();

    // Close links
    fireEvent.click(screen.getByLabelText('Close link input'));
    expect(screen.queryByRole('region', { name: 'Attached links' })).toBeNull();

    // Reopen links -> link remains attached
    fireEvent.click(screen.getByRole('button', { name: /Add link/i }));
    expect(screen.getByText('example.com/doc')).toBeTruthy();
  });

  it('timeout re-enables retry with identical requestId, while changing prompt changes requestId', async () => {
    // 1. Timeout attempt
    postMock.mockRejectedValueOnce(new DOMException('The operation timed out', 'TimeoutError'));

    render(<LearningPromptBar />);
    const input = screen.getByLabelText('What do you want to learn about?');
    fireEvent.change(input, { target: { value: 'Retry identity test' } });

    const beginBtn = screen.getByRole('button', { name: /Begin journey/i });
    fireEvent.click(beginBtn);

    await waitFor(() => {
      expect(screen.getByRole('alert').textContent).toMatch(/taking longer than usual|try again/i);
    });
    expect(posts()).toHaveLength(1);
    const firstReqId = JSON.parse(posts()[0][1].body).requestId;
    expect(firstReqId).toBeTruthy();

    // 2. Retry click with same prompt fails again or returns 500
    postMock.mockRejectedValueOnce(new Error('Network error'));

    fireEvent.click(beginBtn);
    await waitFor(() => {
      expect(posts()).toHaveLength(2);
    });
    const secondReqId = JSON.parse(posts()[1][1].body).requestId;
    expect(secondReqId).toBe(firstReqId);
    expect(readIntakeDraft('test-user-123')?.requestId).toBe(firstReqId);

    // 3. Change prompt -> requestId changes
    fireEvent.change(input, { target: { value: 'Brand new prompt inquiry' } });
    postMock.mockResolvedValueOnce({
      ok: true,
      json: async () => ({ workspaceId: 'ws-new-prompt' }),
    });
    fireEvent.click(beginBtn);

    await waitFor(() => {
      expect(posts()).toHaveLength(3);
    });
    const thirdReqId = JSON.parse(posts()[2][1].body).requestId;
    expect(thirdReqId).not.toBe(firstReqId);
    // Success clears the stored intent so a later /quest/start can't resubmit it.
    await waitFor(() => expect(pushMock).toHaveBeenCalledWith('/quest/build/ws-new-prompt'));
    expect(readIntakeDraft('test-user-123')).toBeNull();
    expect(sessionStorage.getItem('undone:cohort-intake')).toBeNull();
  });

  it('request identity matches storage across retries, remounts, and payload variations', async () => {
    postMock.mockRejectedValue(new Error('Network error'));
    const getIntakeCalls = posts;

    // 1. Initial submission
    const { unmount, rerender } = render(<LearningPromptBar />);
    const input = screen.getByLabelText('What do you want to learn about?');
    fireEvent.change(input, { target: { value: 'Identical payload goal' } });

    const beginBtn = screen.getByRole('button', { name: /Begin journey/i });
    fireEvent.click(beginBtn);

    await waitFor(() => {
      expect(getIntakeCalls()).toHaveLength(1);
    });
    const req1 = JSON.parse(getIntakeCalls()[0][1].body).requestId;
    expect(readIntakeDraft('test-user-123')?.requestId).toBe(req1);

    // 2. Rerender between retries
    rerender(<LearningPromptBar />);
    fireEvent.click(beginBtn);

    await waitFor(() => {
      expect(getIntakeCalls()).toHaveLength(2);
    });
    const req2 = JSON.parse(getIntakeCalls()[1][1].body).requestId;
    expect(req2).toBe(req1);
    expect(readIntakeDraft('test-user-123')?.requestId).toBe(req1);

    // 3. Unmount and remount identical draft
    unmount();
    const { unmount: unmount2 } = render(<LearningPromptBar />);
    await waitFor(() => {
      const el = screen.getByLabelText('What do you want to learn about?') as HTMLTextAreaElement;
      expect(el.value).toBe('Identical payload goal');
    });
    fireEvent.click(screen.getByRole('button', { name: /Begin journey/i }));

    await waitFor(() => {
      expect(getIntakeCalls()).toHaveLength(3);
    });
    const req3 = JSON.parse(getIntakeCalls()[2][1].body).requestId;
    expect(req3).toBe(req1);
    expect(readIntakeDraft('test-user-123')?.requestId).toBe(req1);

    // 4. Same prompt but changed mode -> new requestId
    fireEvent.click(screen.getByRole('button', { name: /^Plan$/i }));
    fireEvent.click(screen.getByRole('button', { name: /Start planning/i }));

    await waitFor(() => {
      expect(getIntakeCalls()).toHaveLength(4);
    });
    const req4 = JSON.parse(getIntakeCalls()[3][1].body).requestId;
    expect(req4).not.toBe(req1);
    expect(readIntakeDraft('test-user-123')?.requestId).toBe(req4);

    // 5. Change prompt text on mounted input -> new requestId
    const mountedInput = screen.getByLabelText('What do you want to learn about?');
    fireEvent.change(mountedInput, { target: { value: 'A completely different learning direction' } });
    fireEvent.click(screen.getByRole('button', { name: /Start planning/i }));
    await waitFor(() => {
      expect(getIntakeCalls()).toHaveLength(5);
    });
    const req5 = JSON.parse(getIntakeCalls()[4][1].body).requestId;
    expect(req5).not.toBe(req4);
    expect(readIntakeDraft('test-user-123')?.requestId).toBe(req5);

    unmount2();
  });

  it('renders legacy attached text with preview and remove button', () => {
    saveIntakeDraft(
      {
        requestId: '00000000-0000-4000-8000-000000000001',
        prompt: 'Legacy test',
        mode: 'search',
        source: { label: 'Pasted text', text: 'Old legacy notes about algorithms' },
      },
      'test-user-123'
    );

    render(<LearningPromptBar />);
    expect(screen.getByText('Previously attached text')).toBeTruthy();
    expect(screen.getByText('Old legacy notes about algorithms')).toBeTruthy();

    const removeBtn = screen.getByRole('button', { name: 'Remove previously attached text' });
    fireEvent.click(removeBtn);

    expect(screen.queryByText('Previously attached text')).toBeNull();
  });

  it('413 retains draft and displays friendly error', async () => {
    postMock.mockResolvedValueOnce({
      ok: false,
      status: 413,
      json: async () => ({ code: 'INPUT_TOO_LARGE' }),
    });

    render(<LearningPromptBar />);
    const input = screen.getByLabelText('What do you want to learn about?');
    fireEvent.change(input, { target: { value: 'Large draft test' } });

    fireEvent.click(screen.getByRole('button', { name: /Begin journey/i }));

    await waitFor(() => {
      expect(screen.getByRole('alert').textContent).toMatch(/taking longer than usual|try again/i);
    });

    const draft = readIntakeDraft('test-user-123');
    expect(draft).not.toBeNull();
    expect(draft?.prompt).toBe('Large draft test');
  });

  it('restores ready source in StrictMode and preserves user removal across rerenders', async () => {
    saveIntakeDraft({
      requestId: '00000000-0000-4000-8000-000000000002',
      prompt: 'Persisted StrictMode Goal',
      mode: 'plan',
      sources: [{
        id: 'persisted-link-1',
        version: 1,
        label: 'https://example.com/strict',
        text: 'Strict mode guide text',
        locations: [{ start: 0, end: 23 }],
        checksum: 'a'.repeat(64),
        state: 'ready',
      }],
    }, 'test-user-123');

    const { rerender } = render(
      <React.StrictMode>
        <LearningPromptBar />
      </React.StrictMode>
    );

    // Initial post-hydration restore displays link and plan button
    await waitFor(() => {
      expect(screen.getByText('example.com/strict')).toBeTruthy();
    });
    expect(screen.getByRole('button', { name: /^Plan$/i }).getAttribute('aria-pressed')).toBe('true');

    // Type into prompt
    const input = screen.getByLabelText('What do you want to learn about?');
    fireEvent.change(input, { target: { value: 'User edited prompt' } });

    // Toggle Plan off
    fireEvent.click(screen.getByRole('button', { name: /^Plan$/i }));
    expect(screen.getByRole('button', { name: /^Plan$/i }).getAttribute('aria-pressed')).toBe('false');

    // Rerender with same props
    rerender(
      <React.StrictMode>
        <LearningPromptBar />
      </React.StrictMode>
    );
    expect((input as HTMLTextAreaElement).value).toBe('User edited prompt');
    expect(screen.getByRole('button', { name: /^Plan$/i }).getAttribute('aria-pressed')).toBe('false');
    expect(screen.getByText('example.com/strict')).toBeTruthy();

    // Remove source and rerender
    const removeBtn = screen.getByLabelText(/Remove link/i);
    fireEvent.click(removeBtn);
    expect(screen.queryByText('example.com/strict')).toBeNull();

    rerender(
      <React.StrictMode>
        <LearningPromptBar />
      </React.StrictMode>
    );
    expect(screen.queryByText('example.com/strict')).toBeNull();
  });

  it('controlled value remains parent-owned without firing onChange on mount', async () => {
    saveIntakeDraft({
      requestId: '00000000-0000-4000-8000-000000000003',
      prompt: 'Draft stored prompt',
      mode: 'search',
    }, 'test-user-123');

    const onChange = vi.fn();
    render(<LearningPromptBar value="Controlled Prompt Value" onChange={onChange} />);

    await waitFor(() => {
      const input = screen.getByLabelText('What do you want to learn about?');
      expect((input as HTMLTextAreaElement).value).toBe('Controlled Prompt Value');
    });
    expect(onChange).not.toHaveBeenCalled();
  });

  it('uses the server-confirmed owner id, not the session id, as expectedOwnerId', async () => {
    fetchMock.mockImplementation((url: string, init?: RequestInit) =>
      init?.method === 'POST'
        ? Promise.resolve({ ok: true, json: async () => ({ workspaceId: 'ws-db-owner' }) })
        : Promise.resolve({ ok: true, json: async () => ({ ownerId: 'db-owner-by-email', enabled: true }) }),
    );
    render(<LearningPromptBar />);
    fireEvent.change(screen.getByLabelText('What do you want to learn about?'), { target: { value: 'Owner check' } });
    fireEvent.click(screen.getByRole('button', { name: /Begin journey/i }));
    await waitFor(() => expect(posts()).toHaveLength(1));
    expect(JSON.parse(posts()[0][1].body).expectedOwnerId).toBe('db-owner-by-email');
  });

  it('signed out: keeps the intent as a submitted draft and sends the learner to sign in', async () => {
    fetchMock.mockImplementation(() => Promise.resolve({ ok: true, json: async () => ({ ownerId: null, enabled: true }) }));
    render(<LearningPromptBar />);
    fireEvent.change(screen.getByLabelText('What do you want to learn about?'), { target: { value: 'Learn to knit' } });
    fireEvent.click(screen.getByRole('button', { name: /Begin journey/i }));
    await waitFor(() => expect(pushMock).toHaveBeenCalledWith('/auth?returnTo=%2Fquest%2Fstart'));
    expect(posts()).toHaveLength(0);
    expect(readIntakeDraft('any-owner')?.prompt).toBe('Learn to knit');
  });

  it('flag off: shows a paused notice with Browse cohorts and disables Begin before submitting', async () => {
    fetchMock.mockImplementation(() => Promise.resolve({ ok: true, json: async () => ({ ownerId: 'test-user-123', enabled: false }) }));
    render(<LearningPromptBar />);
    fireEvent.change(screen.getByLabelText('What do you want to learn about?'), { target: { value: 'Paused goal' } });
    await waitFor(() => expect(screen.getByRole('link', { name: 'Browse cohorts' }).getAttribute('href')).toBe('/explore'));
    expect((screen.getByRole('button', { name: /Begin journey/i }) as HTMLButtonElement).disabled).toBe(true);
    expect(posts()).toHaveLength(0);
  });

  it('shows an inline alert with plain words and no raw error codes', async () => {
    postMock.mockResolvedValueOnce({ ok: false, status: 409, json: async () => ({ code: 'SESSION_CHANGED' }) });
    render(<LearningPromptBar />);
    fireEvent.change(screen.getByLabelText('What do you want to learn about?'), { target: { value: 'Alert goal' } });
    fireEvent.click(screen.getByRole('button', { name: /Begin journey/i }));
    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toContain('another tab');
    expect(alert.textContent).not.toMatch(/SESSION_CHANGED|\(/);
  });

  it('caps the prompt at the schema maximum and shows a counter near the limit', () => {
    render(<LearningPromptBar />);
    const input = screen.getByLabelText('What do you want to learn about?') as HTMLTextAreaElement;
    fireEvent.change(input, { target: { value: 'a'.repeat(4100) } });
    expect(input.value).toHaveLength(4000);
    expect(screen.getByText(/4,000 \/ 4,000 characters/)).toBeTruthy();
  });

  it('adds pasted text as an attachment that is sent with the request', async () => {
    postMock.mockResolvedValue({ ok: true, json: async () => ({ workspaceId: 'ws-paste' }) });
    render(<LearningPromptBar />);
    fireEvent.click(screen.getByRole('button', { name: /Paste text/i }));
    fireEvent.change(screen.getByLabelText('Text to add'), { target: { value: 'Week 1: cells. Week 2: genetics.' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add text' }));
    expect(screen.getByText('Pasted notes')).toBeTruthy();
    fireEvent.change(screen.getByLabelText('What do you want to learn about?'), { target: { value: 'My biology class' } });
    fireEvent.click(screen.getByRole('button', { name: /Begin journey/i }));
    await waitFor(() => expect(posts()).toHaveLength(1));
    const body = JSON.parse(posts()[0][1].body);
    expect(body.sources).toHaveLength(1);
    expect(body.sources[0].text).toBe('Week 1: cells. Week 2: genetics.');
  });

  it('a failed attachment does not block Begin; it is skipped with a note and its error clears on remove', async () => {
    fetchMock.mockImplementation((url: string, init?: RequestInit) => {
      if (init?.method === 'POST') return postMock(url, init);
      if (String(url).startsWith('/api/import/link-preview')) return Promise.resolve({ ok: false, status: 404, json: async () => ({}) });
      return Promise.resolve({ ok: true, json: async () => ({ ownerId: 'test-user-123', enabled: true }) });
    });
    postMock.mockResolvedValue({ ok: true, json: async () => ({ workspaceId: 'ws-skip' }) });
    render(<LearningPromptBar />);
    fireEvent.change(screen.getByLabelText('What do you want to learn about?'), { target: { value: 'Skip broken link' } });
    fireEvent.click(screen.getByRole('button', { name: /Add link/i }));
    const urlInput = screen.getByLabelText('Add link URL');
    fireEvent.change(urlInput, { target: { value: 'https://broken.example.com/page' } });
    fireEvent.keyDown(urlInput, { key: 'Enter' });

    await waitFor(() => expect(screen.getByText(/1 link couldn’t be read and will be skipped/)).toBeTruthy());
    expect(screen.getByRole('alert').textContent).toContain('broken.example.com/page');
    const begin = screen.getByRole('button', { name: /Begin journey/i }) as HTMLButtonElement;
    expect(begin.disabled).toBe(false);

    fireEvent.click(screen.getByLabelText(/Remove link/i));
    expect(screen.queryByRole('alert')).toBeNull();

    fireEvent.click(begin);
    await waitFor(() => expect(posts()).toHaveLength(1));
    expect(JSON.parse(posts()[0][1].body).sources).toBeUndefined();
  });

  it('survives throwing storage without crashing and renders usable empty composer', () => {
    const originalGetItem = window.sessionStorage.getItem;
    window.sessionStorage.getItem = () => { throw new Error('Storage disabled'); };

    try {
      render(<LearningPromptBar />);
      expect(screen.getByLabelText('What do you want to learn about?')).toBeTruthy();
      expect(screen.getByRole('button', { name: /Begin journey/i })).toBeTruthy();
    } finally {
      window.sessionStorage.getItem = originalGetItem;
    }
  });

  it('hydrates server-rendered HTML cleanly without mismatch errors when client storage has draft', async () => {
    // 1. Obtain server HTML before seeding browser storage
    const serverHtml = ReactDOMServer.renderToString(<LearningPromptBar />);

    // 2. Seed draft in browser storage
    saveIntakeDraft({
      requestId: '00000000-0000-4000-8000-000000000004',
      prompt: 'Hydration goal from storage',
      mode: 'plan',
      source: { label: 'Pasted text', text: 'Hydration legacy text' },
      sources: [{
        id: 'hydrate-src-1',
        version: 1,
        label: 'https://example.com/hydrate',
        text: 'Hydrate source text',
        locations: [{ start: 0, end: 19 }],
        checksum: 'b'.repeat(64),
        state: 'ready',
      }],
    }, 'test-user-123');

    const recoverableErrors: unknown[] = [];
    const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation((...args) => {
      const msg = args.join(' ');
      if (msg.includes('Hydration') || msg.includes('hydrat')) {
        recoverableErrors.push(msg);
      }
    });

    const container = document.createElement('div');
    document.body.appendChild(container);
    container.innerHTML = serverHtml;

    let root: ReturnType<typeof hydrateRoot> | null = null;
    await act(async () => {
      root = hydrateRoot(container, <LearningPromptBar />, {
        onRecoverableError: (err) => {
          recoverableErrors.push(err);
        },
      });
    });

    try {
      // Must have zero hydration errors
      expect(recoverableErrors).toHaveLength(0);

      // Post-hydration effect populates restored UI
      await waitFor(() => {
        expect(screen.getByText('Hydration legacy text')).toBeTruthy();
      });
      expect(screen.getByText('example.com/hydrate')).toBeTruthy();
      expect(screen.getByRole('button', { name: /^Plan$/i }).getAttribute('aria-pressed')).toBe('true');
    } finally {
      consoleErrorSpy.mockRestore();
      if (root) {
        await act(async () => {
          root?.unmount();
        });
      }
      container.remove();
    }
  });
});

// Use the production notification boundary without changing any draft assertions.
