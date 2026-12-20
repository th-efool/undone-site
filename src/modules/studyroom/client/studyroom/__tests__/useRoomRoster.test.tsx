// @vitest-environment jsdom
import { describe, it, expect, vi } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { useRoomRoster } from '../hooks/useRoomRoster';
import { STUDY_ROOM_LIMITS } from '@/src/modules/studyroom/shared/studyroom/contracts';

vi.mock('@/src/client/realtime', () => ({
  useRealtime: () => null,
}));

vi.mock('../hooks/useRoomRefresh', () => ({
  useRoomRefresh: () => {},
}));

describe('useRoomRoster visibility pause', () => {
  it('pauses roster polling when tab is hidden and refreshes on visibilitychange', async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ members: [] }),
    });
    const originalFetch = global.fetch;
    global.fetch = fetchMock as unknown as typeof fetch;

    const originalDescriptor = Object.getOwnPropertyDescriptor(document, 'visibilityState');
    let visibilityState: DocumentVisibilityState = 'hidden';
    Object.defineProperty(document, 'visibilityState', {
      configurable: true,
      get: () => visibilityState,
    });

    vi.useFakeTimers();
    try {
      renderHook(() => useRoomRoster({ roomId: 'room-1', enabled: true }));

      await act(async () => {
        await Promise.resolve();
        await Promise.resolve();
      });

      const initialCalls = fetchMock.mock.calls.length;
      expect(initialCalls).toBe(1);

      await act(async () => {
        vi.advanceTimersByTime(STUDY_ROOM_LIMITS.ROSTER_POLL_INTERVAL_MS * 2);
        await Promise.resolve();
      });
      expect(fetchMock).toHaveBeenCalledTimes(initialCalls);

      visibilityState = 'visible';
      await act(async () => {
        document.dispatchEvent(new Event('visibilitychange'));
        await Promise.resolve();
      });
      expect(fetchMock.mock.calls.length).toBeGreaterThan(initialCalls);
    } finally {
      vi.useRealTimers();
      global.fetch = originalFetch;
      if (originalDescriptor) {
        Object.defineProperty(document, 'visibilityState', originalDescriptor);
      } else {
        delete (document as { visibilityState?: DocumentVisibilityState }).visibilityState;
      }
    }
  });
});
