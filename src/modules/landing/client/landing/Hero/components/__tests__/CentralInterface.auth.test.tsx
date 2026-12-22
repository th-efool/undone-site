// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, fireEvent, waitFor, cleanup } from '@testing-library/react';
import React from 'react';

vi.mock('next-auth/react', () => ({
  useSession: () => ({ data: null, status: 'unauthenticated' }),
}));

import { CentralInterface } from '../CentralInterface';

// jsdom has no matchMedia; the prompt bar reads it to pick the phone layout.
window.matchMedia = vi.fn().mockReturnValue({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() });

describe('CentralInterface unauthenticated handoff', () => {
  let currentHref: string;
  let locationMock: { href: string; search: string; assign: ReturnType<typeof vi.fn> };

  beforeEach(() => {
    sessionStorage.clear();
    vi.restoreAllMocks();
    currentHref = 'http://localhost:3000/';
    locationMock = {
      get href() {
        return currentHref;
      },
      set href(val: string) {
        currentHref = val;
      },
      get search() {
        return currentHref.includes('?') ? currentHref.slice(currentHref.indexOf('?')) : '';
      },
      assign: vi.fn((val: string) => {
        currentHref = val;
      }),
    };
    Object.defineProperty(window, 'location', {
      configurable: true,
      value: locationMock,
      writable: true,
    });
  });

  afterEach(() => {
    cleanup();
    sessionStorage.clear();
  });

  it('redirects a signed-out learner to sign in, returning to /quest/start with the intent kept as a submitted draft', async () => {
    global.fetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ enabled: false, ownerId: null }),
    });

    render(<CentralInterface />);

    const input = screen.getByRole('textbox', { name: /what do you want to learn about/i });
    fireEvent.change(input, { target: { value: 'Learn Quantum Mechanics' } });

    const beginBtn = screen.getByRole('button', { name: /begin journey/i });
    fireEvent.click(beginBtn);

    await waitFor(() => {
      expect(locationMock.href).toBe('/auth?returnTo=%2Fquest%2Fstart');
    });

    // One storage key for the intent.
    expect(sessionStorage.getItem('undone:landing-query')).toBeNull();

    const rawDraft = sessionStorage.getItem('undone:cohort-intake');
    expect(rawDraft).toBeTruthy();
    const saved = JSON.parse(rawDraft!);
    expect(saved.ownerId).toBeNull();
    expect(saved.body.prompt).toBe('Learn Quantum Mechanics');
    expect(saved.submitted).toBe(true);
  });
});
