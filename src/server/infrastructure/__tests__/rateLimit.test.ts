import { afterEach, describe, expect, it, vi } from 'vitest';
import { countTryMemory } from '../rateLimit';

describe('countTryMemory', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('enforces limit per scope and resets after the window expires', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-31T10:00:00Z'));

    const who = `user-${Math.random()}`;
    expect(countTryMemory('feed-req', who, 2, 1)).toBe(true);
    expect(countTryMemory('feed-req', who, 2, 1)).toBe(true);
    expect(countTryMemory('feed-req', who, 2, 1)).toBe(false);

    // Different scope is isolated.
    expect(countTryMemory('other-scope', who, 1, 1)).toBe(true);

    // Window expiry resets the counter.
    vi.advanceTimersByTime(60_001);
    expect(countTryMemory('feed-req', who, 2, 1)).toBe(true);
  });
});
