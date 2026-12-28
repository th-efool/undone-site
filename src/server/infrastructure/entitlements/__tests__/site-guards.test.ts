import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));

const mockGetUser = vi.fn();
const mockCountTry = vi.fn();
const mockResolve = vi.fn();

vi.mock('@/src/server/infrastructure/auth/getUser', () => ({ getUser: () => mockGetUser() }));
vi.mock('@/src/server/infrastructure/rateLimit', () => ({
  addressOf: () => '203.0.113.5',
  countTry: (...args: unknown[]) => mockCountTry(...args),
}));
vi.mock('@/src/server/infrastructure/entitlements/resolver', () => ({
  resolveEntitlementsForUserId: (...args: unknown[]) => mockResolve(...args),
}));

import { tooMany } from '@/src/app/api/import/limit';
import { TIER_LIMITS } from '@/src/shared/entitlements';

describe('site-wide tier guards', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('enforces GUEST YouTube search limit (3/hr) by IP when unauthenticated', async () => {
    mockGetUser.mockResolvedValueOnce(null);
    mockResolve.mockResolvedValueOnce({ limits: TIER_LIMITS.GUEST });
    mockCountTry.mockResolvedValueOnce(false);

    const res = await tooMany(new Request('http://localhost/api/import/youtube/search'), 'search');
    expect(res?.status).toBe(429);
    expect(mockCountTry).toHaveBeenCalledWith('import-search', '203.0.113.5', 3);
  });

  it('enforces ELITE YouTube search limit (200/hr) by userId for Elite or Elite+ Family members', async () => {
    mockGetUser.mockResolvedValueOnce({ id: 'u_elite', email: 'elite@undone.dev' });
    mockResolve.mockResolvedValueOnce({ limits: TIER_LIMITS.ELITE });
    mockCountTry.mockResolvedValueOnce(true);

    const res = await tooMany(new Request('http://localhost/api/import/youtube/search'), 'search');
    expect(res).toBeNull();
    expect(mockCountTry).toHaveBeenCalledWith('import-search', 'u_elite', 200);
  });
});
