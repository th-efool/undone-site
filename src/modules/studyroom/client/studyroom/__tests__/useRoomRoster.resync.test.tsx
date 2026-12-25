/** @vitest-environment jsdom */
import { act, cleanup, renderHook } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { useRoomRoster } from '../hooks/useRoomRoster';

const live = vi.hoisted(() => ({ status: 'disconnected', subscribe: () => () => {} }));
vi.mock('@/src/client/realtime', () => ({ useRealtime: () => live }));
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

/** What the streams say at each look, and which of them were told to load again. */
async function looks(...seen: string[]) {
  const told: unknown[] = [];
  const listen = (event: Event) => told.push((event as CustomEvent).detail);
  window.addEventListener('studyroom:resync', listen);
  vi.stubGlobal('fetch', vi.fn(async () => Response.json([], { headers: { 'X-Room-Streams': seen.length > 1 ? seen.shift()! : seen[0] } })));
  const { result } = renderHook(() => useRoomRoster({ roomId: 'r' }));
  await act(async () => {});
  for (let left = seen.length; left > 0; left -= 1) await act(() => result.current.refresh());
  window.removeEventListener('studyroom:resync', listen);
  return told;
}

it('without a live connection, a stream that moved on is loaded again', async () => {
  live.status = 'disconnected';
  expect(await looks('room:r:g1=4,roomchat:c:g1=7', 'room:r:g1=5,roomchat:c:g1=7')).toEqual(['room:r:g1']);
});

it('says nothing when nothing changed, or when the live connection already did', async () => {
  live.status = 'disconnected';
  expect(await looks('room:r:g1=4', 'room:r:g1=4')).toEqual([]);
  live.status = 'connected';
  expect(await looks('room:r:g1=4', 'room:r:g1=5')).toEqual([]);
});
