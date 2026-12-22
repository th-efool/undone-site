import { beforeEach, describe, expect, it, vi } from 'vitest';

const { auth, loadTrips } = vi.hoisted(() => ({ auth: vi.fn(), loadTrips: vi.fn() }));
vi.mock('@/src/server/infrastructure/auth/auth.config', () => ({ auth }));
vi.mock('@/src/modules/feed-home/server/explore/suitcase.service', () => ({ loadTrips }));

import { GET } from '../route';

describe('GET /api/explore/suitcase', () => {
  beforeEach(() => { auth.mockReset(); loadTrips.mockReset(); });

  it('is empty for someone who is signed out', async () => {
    auth.mockResolvedValue(null);
    expect(await (await GET()).json()).toEqual({ trips: [] });
    expect(loadTrips).not.toHaveBeenCalled();
  });

  it('loads only the signed-in learner and is never shared by a cache', async () => {
    auth.mockResolvedValue({ user: { id: 'me' } });
    loadTrips.mockResolvedValue([{ cohortId: 'c' }]);
    const response = await GET();
    expect(loadTrips).toHaveBeenCalledWith('me');
    expect(await response.json()).toEqual({ trips: [{ cohortId: 'c' }] });
    expect(response.headers.get('Cache-Control')).toBe('private, no-store');
  });

  it('says so when progress cannot be read', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    auth.mockResolvedValue({ user: { id: 'me' } });
    loadTrips.mockRejectedValue(new Error('down'));
    expect((await GET()).status).toBe(503);
  });
});
