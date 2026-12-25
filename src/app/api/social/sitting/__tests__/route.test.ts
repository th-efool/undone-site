import { beforeEach, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));
const f = vi.hoisted(() => ({ user: vi.fn(), sit: vi.fn(), standUp: vi.fn(), left: vi.fn(), later: [] as (() => unknown)[] }));
vi.mock('next/server', async (actual) => ({ ...await actual<typeof import('next/server')>(), after: (work: () => unknown) => f.later.push(work) }));
vi.mock('@/src/app/api/studyroom/security', () => ({ validateMutationOrigin: () => ({ valid: true }) }));
vi.mock('@/src/modules/social/server/session', () => ({ socialUser: f.user, timeZoneOf: async () => 'UTC' }));
vi.mock('@/src/modules/social/server/sitting', () => ({ sit: f.sit, standUp: f.standUp }));
vi.mock('@/src/modules/cohort/server/progress/chunkProgress.service', () => ({ ChunkProgressService: { recordLeft: f.left } }));

import { POST } from '../route';

const piece = { chunkId: 'c', lessonId: 'l', cohortId: 'co', total: 100, sec: 40, pos: 45, back: 1, backAt: 12 };
const ping = (body: object) => POST(new Request('http://localhost/api/social/sitting', { method: 'POST', body: JSON.stringify(body) }));
beforeEach(() => { vi.resetAllMocks(); f.later.length = 0; f.user.mockResolvedValue({ id: 'maya', guest: false }); });

it('answers first and saves the pieces left behind afterwards', async () => {
  f.left.mockRejectedValue(new Error('mongo is down'));
  const error = vi.spyOn(console, 'error').mockImplementation(() => {});
  expect((await ping({ leaving: true, left: [piece] })).status).toBe(204);
  expect(f.standUp).toHaveBeenCalledWith('maya');
  expect(f.left).not.toHaveBeenCalled();
  await expect(f.later[0]()).resolves.toBeUndefined();
  expect(f.left).toHaveBeenCalledWith('maya', [piece]);
  error.mockRestore();
});

it('is a sign of life whatever came along, and saves nothing for the guest account', async () => {
  expect((await ping({ left: 'nonsense' })).status).toBe(204);
  f.user.mockResolvedValue({ id: 'guest', guest: true });
  expect((await ping({ left: [piece] })).status).toBe(204);
  expect(f.sit).toHaveBeenCalledTimes(2);
  expect(f.later).toHaveLength(0);
});
