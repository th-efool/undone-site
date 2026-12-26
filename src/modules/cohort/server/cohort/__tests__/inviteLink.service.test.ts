import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));
const cohort = vi.hoisted(() => ({ findFirst: vi.fn(), updateMany: vi.fn() }));
vi.mock('@/src/server/infrastructure/db/postgres/client', () => ({ prisma: { cohort } }));

import { closeInviteLink, getAudience, openInviteLink } from '../inviteLink.service';

const row = { visibility: 'PRIVATE', inviteCode: null, inviteExpiresAt: null as Date | null, creatorId: 'maya', _count: { members: 2 }, members: [] as { role: string }[] };
beforeEach(() => { vi.resetAllMocks(); cohort.findFirst.mockResolvedValue(row); });

describe('invite links', () => {
  it('hides a private cohort from outsiders and its code from ordinary members', async () => {
    await expect(getAudience('tom', 'c1')).resolves.toBeNull();
    cohort.findFirst.mockResolvedValue({ ...row, visibility: 'INVITE_ONLY', inviteCode: 'code', members: [{ role: 'EXPLORER' }] });
    await expect(getAudience('tom', 'c1')).resolves.toMatchObject({ code: null, runs: false });
    await expect(getAudience('maya', 'c1')).resolves.toMatchObject({ code: 'code', runs: true });
  });

  it('lets only whoever runs it open or close the link', async () => {
    cohort.findFirst.mockResolvedValue({ ...row, members: [{ role: 'EXPLORER' }] });
    await expect(openInviteLink('tom', 'c1')).resolves.toBeNull();
    await expect(closeInviteLink('tom', 'c1')).resolves.toBeNull();
    expect(cohort.updateMany).not.toHaveBeenCalled();
    await openInviteLink('maya', 'c1');
    expect(cohort.updateMany).toHaveBeenCalledWith(expect.objectContaining({ data: { visibility: 'INVITE_ONLY', inviteCode: expect.stringMatching(/^[\w-]{16}$/), inviteExpiresAt: expect.any(Date) } }));
  });

  it('forgets a link that ended, and makes a new one', async () => {
    cohort.findFirst.mockResolvedValue({ ...row, visibility: 'INVITE_ONLY', inviteCode: 'old', inviteExpiresAt: new Date(Date.now() - 1000) });
    await expect(getAudience('maya', 'c1')).resolves.toMatchObject({ code: null, until: null });
    await openInviteLink('maya', 'c1');
    expect(cohort.updateMany).toHaveBeenCalledOnce();
  });

  it('never changes a public cohort', async () => {
    cohort.findFirst.mockResolvedValue({ ...row, visibility: 'PUBLIC' });
    await openInviteLink('maya', 'c1');
    expect(cohort.updateMany).not.toHaveBeenCalled();
  });
});
