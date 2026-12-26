import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));

import {
  clearPermissionsCache,
  getCachedCohortMember,
} from '@/src/server/infrastructure/auth/permissionsCache';

const mocks = vi.hoisted(() => ({
  auth: vi.fn(),
  connect: vi.fn(),
  config: vi.fn(),
  remove: vi.fn(),
  join: vi.fn(),
  findCohort: vi.fn(),
  turnedAway: vi.fn(),
  allowed: vi.fn(),
  codeWorks: vi.fn(),
  tell: vi.fn(),
  revalidateTag: vi.fn(),
}));
vi.mock('next/cache', () => ({ revalidateTag: mocks.revalidateTag, unstable_cache: (run: unknown) => run }));
vi.mock('@/src/modules/cohort/server/cohort/inviteLink.service', () => ({ isInviteCode: mocks.codeWorks }));
vi.mock('@/src/modules/social/server/people', () => ({ tell: mocks.tell }));
vi.mock('@/src/modules/social/server/actions', () => ({ friendsAround: async () => [{ id: 'maya', name: 'Maya', image: null, member: true }, { id: 'jo', name: 'Jo', image: null, member: false }] }));

vi.mock('@/src/server/infrastructure/auth/auth.config', () => ({ auth: mocks.auth }));
vi.mock('@/src/server/infrastructure/db/mongodb/client', () => ({ connectToMongoDB: mocks.connect }));
vi.mock('@/src/server/database/mongo/models/UserCohortConfig', () => ({
  UserCohortConfig: { updateOne: mocks.config },
}));
vi.mock('@/src/server/infrastructure/db/postgres/client', () => ({
  prisma: {
    cohort: { findUnique: mocks.findCohort, count: mocks.turnedAway },
    cohortMember: { deleteMany: mocks.remove, upsert: mocks.join },
  },
}));
vi.mock('@/src/modules/cohort/server/cohort/cohortAccessPolicy', () => ({
  canEnrollCohort: mocks.allowed,
}));

import { DELETE, POST } from './route';

beforeEach(() => {
  vi.resetAllMocks();
  clearPermissionsCache();
  mocks.auth.mockResolvedValue({ user: { id: 'learner' } });
  mocks.config.mockReturnValue({ exec: vi.fn().mockResolvedValue({}) });
  mocks.connect.mockResolvedValue(undefined);
  mocks.remove.mockResolvedValue({ count: 1 });
  mocks.findCohort.mockResolvedValue({
    id: 'systems',
    creatorId: 'creator-1',
    title: 'Systems',
    members: [],
    isPublished: true,
    visibility: 'PUBLIC',
    community: { id: 'comm-systems', chatEnabled: true },
  });
  mocks.join.mockResolvedValue({ role: 'EXPLORER' });
  mocks.turnedAway.mockResolvedValue(0);
  mocks.allowed.mockReturnValue({ allowed: true });
});

const params = () => ({ params: Promise.resolve({ id: 'systems' }) });

describe('cohort subscription removal and join', () => {
  it('turns away somebody who was removed, or blocked by whoever made it', async () => {
    mocks.turnedAway.mockResolvedValue(1);
    expect((await POST(new Request('http://localhost', { method: 'POST' }), params())).status).toBe(403);
    expect(mocks.join).not.toHaveBeenCalled();
  });
  it('rejects unauthenticated deletion before touching data', async () => {
    mocks.auth.mockResolvedValue(null);
    expect((await DELETE(new Request('http://localhost'), params())).status).toBe(401);
    expect(mocks.config).not.toHaveBeenCalled();
    expect(mocks.remove).not.toHaveBeenCalled();
    expect(getCachedCohortMember('systems', 'learner')).toBeNull();
  });

  it('does not let one guest leave for all of them', async () => {
    mocks.auth.mockResolvedValue({ user: { id: 'guest', email: 'guest@undone.com' } });
    expect((await DELETE(new Request('http://localhost'), params())).status).toBe(403);
    expect(mocks.config).not.toHaveBeenCalled();
    expect(mocks.remove).not.toHaveBeenCalled();
  });

  it('removes only the signed-in membership and persists a user-scoped removal marker', async () => {
    expect((await DELETE(new Request('http://localhost'), params())).status).toBe(200);
    expect(mocks.remove).toHaveBeenCalledWith({ where: { userId: 'learner', cohortId: 'systems' } });
    expect(mocks.config).toHaveBeenCalledWith(
      { userId: 'learner', cohortId: 'systems' },
      { $set: { isHidden: true } },
      { upsert: true },
    );
    expect(getCachedCohortMember('systems', 'learner')).toEqual({ isMember: false });
  });

  it('creator leave preserves creator role and does not delete cohort_members row', async () => {
    mocks.auth.mockResolvedValue({ user: { id: 'creator-1' } });
    const res = await DELETE(new Request('http://localhost'), params());
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.isCreator).toBe(true);
    expect(mocks.remove).not.toHaveBeenCalled();
    expect(mocks.config).toHaveBeenCalledWith(
      { userId: 'creator-1', cohortId: 'systems' },
      { $set: { isHidden: true } },
      { upsert: true }
    );
    expect(getCachedCohortMember('systems', 'creator-1')).toEqual({ isMember: true, role: 'CREATOR' });
  });

  it('allows joining again to restore the removed cohort', async () => {
    expect((await POST(new Request('http://localhost'), params())).status).toBe(200);
    expect(mocks.config).toHaveBeenCalledWith(
      { userId: 'learner', cohortId: 'systems' },
      { $set: { isHidden: false, isPaused: false }, $unset: { pausedUntil: 1, pausedReason: 1 } },
      { upsert: true }
    );
    expect(mocks.join).toHaveBeenCalledOnce();
    expect(getCachedCohortMember('systems', 'learner')).toEqual({ isMember: true, role: 'EXPLORER' });
  });

  it('refreshes the learners count at once, and tells who else is there', async () => {
    const body = await (await POST(new Request('http://localhost'), params())).json();
    expect(mocks.revalidateTag).toHaveBeenCalledWith('cohort:systems', { expire: 0 });
    expect(body).toMatchObject({ enrolled: true, chatEnabled: true, friends: [{ name: 'Maya' }] });
    expect(body.friends).toHaveLength(1);
  });

  describe('an invite-only cohort', () => {
    const ask = (body: object) => POST(new Request('http://localhost', { method: 'POST', body: JSON.stringify(body) }), params());
    beforeEach(() => {
      mocks.allowed.mockReturnValue({ allowed: false, reason: 'requires_invitation' });
      mocks.findCohort.mockResolvedValue({ id: 'systems', creatorId: 'creator-1', title: 'Systems', members: [], isPublished: true, visibility: 'INVITE_ONLY', community: null });
    });

    it('stays shut without a link, or with one that was turned off', async () => {
      mocks.codeWorks.mockResolvedValue(false);
      expect((await ask({})).status).toBe(403);
      expect((await ask({ inviteCode: 'old' })).status).toBe(403);
      expect(mocks.join).not.toHaveBeenCalled();
    });

    it('opens with its own link', async () => {
      mocks.codeWorks.mockResolvedValue(true);
      expect((await ask({ inviteCode: 'good' })).status).toBe(200);
      expect(mocks.codeWorks).toHaveBeenCalledWith('systems', 'good');
      expect(mocks.join).toHaveBeenCalledOnce();
    });

    it('tells whoever made it who came in, once', async () => {
      mocks.auth.mockResolvedValue({ user: { id: 'learner', name: 'Tom' } });
      mocks.codeWorks.mockResolvedValue(true);
      await ask({ inviteCode: 'good' });
      expect(mocks.tell).toHaveBeenCalledExactlyOnceWith('creator-1', expect.objectContaining({ actorId: 'learner', title: 'Tom joined with your link', body: 'Systems' }));
      mocks.findCohort.mockResolvedValue({ id: 'systems', creatorId: 'creator-1', title: 'Systems', members: [{ userId: 'learner' }], isPublished: true, visibility: 'INVITE_ONLY', community: null });
      await ask({ inviteCode: 'good' });
      expect(mocks.tell).toHaveBeenCalledOnce();
    });
  });
});
