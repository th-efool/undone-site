import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));
const cohort = vi.hoisted(() => ({ findFirst: vi.fn(), updateMany: vi.fn() }));
vi.mock('@/src/server/infrastructure/db/postgres/client', () => ({ prisma: { cohort } }));

const setDoor = vi.hoisted(() => vi.fn());
vi.mock('@/src/modules/cohort/server/manage/settings', () => ({ setDoor }));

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

  it('lets the owner and co-managers open and close it, with a line in the history', async () => {
    cohort.findFirst.mockResolvedValue({ ...row, members: [{ role: 'EXPLORER' }] });
    await expect(openInviteLink('tom', 'c1')).resolves.toBeNull();
    await expect(closeInviteLink('tom', 'c1')).resolves.toBeNull();
    expect(cohort.updateMany).not.toHaveBeenCalled();
    await openInviteLink('maya', 'c1');
    expect(setDoor).toHaveBeenLastCalledWith({ userId: 'maya', via: 'web' }, 'c1', 'invited');
    cohort.findFirst.mockResolvedValue({ ...row, visibility: 'INVITE_ONLY', inviteCode: 'code', members: [{ role: 'CREATOR' }] });
    await closeInviteLink('co', 'c1');
    expect(setDoor).toHaveBeenLastCalledWith({ userId: 'co', via: 'web' }, 'c1', 'nobody');
  });

  it('lets a moderator hand out and renew the link, never open or close the door', async () => {
    const members = [{ role: 'MODERATOR' }];
    cohort.findFirst.mockResolvedValue({ ...row, members });
    await expect(openInviteLink('mod', 'c1')).resolves.toBeNull();
    cohort.findFirst.mockResolvedValue({ ...row, members, visibility: 'INVITE_ONLY', inviteCode: 'old', inviteExpiresAt: new Date(Date.now() - 1000) });
    await expect(closeInviteLink('mod', 'c1')).resolves.toBeNull();
    await openInviteLink('mod', 'c1');
    expect(setDoor).not.toHaveBeenCalled();
    expect(cohort.updateMany).toHaveBeenCalledOnce();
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
    await closeInviteLink('maya', 'c1');
    expect(cohort.updateMany).not.toHaveBeenCalled();
    expect(setDoor).not.toHaveBeenCalled();
  });
});
