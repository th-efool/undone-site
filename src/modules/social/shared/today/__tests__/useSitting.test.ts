// @vitest-environment jsdom
import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { leavePiece, takeLeft } from '../left';
import { useSitting } from '../useSitting';

const post = vi.fn<(url: string, init: { body: string }) => Promise<Response>>(async () => new Response(null));
const piece = (chunkId: string, sec = 12) => ({ chunkId, lessonId: 'l', cohortId: 'co', total: 100, sec, pos: sec, back: 0 });
const said = () => post.mock.calls.map(([, { body }]) => JSON.parse(body));
beforeEach(() => { vi.useFakeTimers(); post.mockClear(); vi.stubGlobal('fetch', post); takeLeft(); });
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

it('takes left pieces along with pings that go out anyway, each once', () => {
  const { unmount } = renderHook(() => useSitting(true));
  act(() => { vi.advanceTimersByTime(0); });
  leavePiece(piece('a', 5));
  leavePiece(piece('a', 9));
  act(() => { vi.advanceTimersByTime(4 * 60_000); });
  leavePiece(piece('b'));
  unmount();
  expect(said()).toEqual([{}, { left: [piece('a', 9)] }, { leaving: true, left: [piece('b')] }]);
});

it('holds the latest twenty', () => {
  for (let index = 0; index < 25; index++) leavePiece(piece(String(index)));
  expect(takeLeft().map(({ chunkId }) => chunkId)).toEqual(Array.from({ length: 20 }, (_, index) => String(index + 5)));
});
