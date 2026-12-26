import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
vi.mock('server-only', () => ({}));
vi.mock('next/server', async (original) => ({ ...(await original<object>()), after: (run: () => unknown) => void run() }));
import { openDatabase, somePeople } from '@/src/modules/messaging/server/chat/__tests__/database';

const load = async () => ({
  ...(await import('@/src/server/infrastructure/db/postgres/client')), ...(await import('../room-management.service')), ...(await import('../room-governance.service')),
  ...(await import('../room-invite.service')), ...(await import('../room-discovery.service')), ...(await import('../studyroom.service')), ...(await import('../open-rooms.service')), ...(await import('../studyroom.policy')),
});
let db: Awaited<ReturnType<typeof load>>;
const no = (work: Promise<unknown>, status: number, words = /./) => expect(work).rejects.toMatchObject({ status, message: expect.stringMatching(words) });

beforeAll(async () => { await openDatabase(); db = await load(); }, 120_000);
beforeEach(async () => {
  await db.prisma.studyRoom.deleteMany();
  await db.prisma.cohort.deleteMany();
  await db.prisma.notification.deleteMany();
  // Maya has blocked Arjun.
  await somePeople();
});

let count = 0;
const open = (who = 'maya', listing: 'LISTED' | 'UNLISTED' | 'PRIVATE' = 'LISTED', more: object = {}) =>
  db.roomManagementService.createRoom({ requestId: `q${++count}`, title: 'Library', scopeKind: 'STANDALONE', listing, publishImmediately: true, ...more }, who);
const enter = (who: string, roomId: string, inviteCode?: string | null) => db.studyRoomService.joinRoom({ userId: who, roomId, tabId: `tab-${who}`, inviteCode });
const look = (who: string, roomId: string, code?: string | null) => db.roomManagementService.getRoomBootstrap(roomId, who, code);
const names = async (roomId: string, who: string) => (await db.studyRoomService.getRoomRoster(roomId, who)).map(({ userId }) => userId).sort();
const change = async (roomId: string, input: object, who = 'maya') => {
  const { revision } = await db.prisma.studyRoom.findUniqueOrThrow({ where: { id: roomId } });
  return db.roomManagementService.updateRoomSettings(roomId, { expectedRevision: revision, ...input }, who);
};
const g = () => db.roomGovernanceService;

describe('link-only rooms', () => {
  it('get an address nobody can guess, on creation, on a change and on a reset', async () => {
    const secret = /^[0-9a-f]{32}$/;
    const made = await open('maya', 'UNLISTED');
    expect(made.slug).toMatch(secret);
    const room = await open('sam');
    expect(room.slug).toBe('library');
    expect((await change(room.id, { title: 'Attic' }, 'sam')).slug).toBe('library');
    const { slug } = await change(room.id, { listing: 'UNLISTED' }, 'sam');
    expect(slug).toMatch(secret);
    await no(look('kai', 'library'), 404);
    expect(await look('kai', slug)).toMatchObject({ capabilities: { canJoin: true } });
    expect(await db.roomInviteService.getInvite(room.id, 'sam')).toEqual({ inviteCode: null, path: `/studyroom/${slug}` });
    const { path } = await db.roomInviteService.rotateInvite(room.id, 'sam');
    expect(path).not.toContain(slug);
    await no(look('kai', slug), 404);
    expect((await change(room.id, { listing: 'LISTED' }, 'sam')).slug).toBe(path.split('/').pop());
  });
});

describe('blocks', () => {
  it('hide a room and its owner from each other, in lists, on viewing and on joining', async () => {
    const hers = await open('maya');
    const his = await open('arjun');
    for (const [who, room] of [['arjun', hers], ['maya', his]] as const) {
      await no(look(who, room.id), 404);
      await no(enter(who, room.id), 404);
      expect((await db.roomDiscoveryService.discoverRooms({ tab: 'discover' }, who)).rooms.map(({ id }) => id)).not.toContain(room.id);
    }
    await db.prisma.userBlock.deleteMany();
    const { generation } = await enter('arjun', hers.id);
    await db.prisma.userBlock.create({ data: { blockerId: 'maya', blockedId: 'arjun' } });
    expect(await db.studyRoomService.renewLease({ userId: 'arjun', roomId: hers.id, tabId: 'tab-arjun', generation })).toMatchObject({ success: false });
  });

  it('hide two people from each other in a room of nobody', async () => {
    const [{ slug }] = await db.openRoomsNow();
    const { id } = await db.prisma.studyRoom.findUniqueOrThrow({ where: { slug } });
    for (const who of ['maya', 'arjun', 'sam']) await enter(who, id);
    expect([await names(id, 'maya'), await names(id, 'arjun'), await names(id, 'sam')]).toEqual([['maya', 'sam'], ['arjun', 'sam'], ['arjun', 'maya', 'sam']]);
    expect((await look('arjun', id)).hiddenUserIds).toEqual(['maya']);
    expect((await db.openRoomsNow('maya')).find((room) => room.slug === slug)).toMatchObject({ here: 3, faces: [{ id: 'maya' }, { id: 'sam' }] });
  });

  it('leave everybody visible to whoever may remove people', async () => {
    const room = await open('kai');
    await db.prisma.roomController.create({ data: { studyRoomId: room.id, userId: 'maya', role: 'MODERATOR' } });
    for (const who of ['kai', 'maya', 'arjun']) await enter(who, room.id);
    expect(await names(room.id, 'maya')).toContain('arjun');
    expect(await names(room.id, 'arjun')).not.toContain('maya');
    expect((await look('maya', room.id)).hiddenUserIds).toEqual([]);
  });
});

describe('private rooms', () => {
  it('need a new link after a removal, and say so', async () => {
    const room = await open('maya', 'PRIVATE');
    const { inviteCode } = await db.roomInviteService.getInvite(room.id, 'maya');
    await enter('sam', room.id, inviteCode);
    await g().removeParticipant(room.id, 'sam', undefined, 'maya');
    await db.prisma.roomRestriction.updateMany({ data: { expiresAt: new Date(Date.now() - 1000) } });
    await no(enter('sam', room.id, inviteCode), 403, /invite link/);
    expect((await look('sam', room.id, inviteCode)).capabilities).toMatchObject({ canJoin: false, eligibilityReason: 'INVITE_REQUIRED' });
    await no(look('sam', room.id), 404);
    const next = await db.roomInviteService.rotateInvite(room.id, 'maya');
    await enter('sam', room.id, next.inviteCode);
  });

  it('keep the code from people inside', async () => {
    const room = await open('maya', 'PRIVATE');
    const { inviteCode } = await db.roomInviteService.getInvite(room.id, 'maya');
    await enter('sam', room.id, inviteCode);
    const answers = [await db.studyRoomService.syncRoomEvents({ roomIdOrSlug: room.id, userId: 'sam' }), await look('sam', room.id)];
    expect(JSON.stringify(answers)).not.toContain(inviteCode);
  });

  it('keep whoever is inside when an open room turns private', async () => {
    const room = await open('maya');
    await enter('sam', room.id);
    await change(room.id, { listing: 'PRIVATE' });
    expect((await look('sam', room.id)).viewer.isJoined).toBe(true);
    await no(look('kai', room.id), 404);
  });
});

describe('helpers', () => {
  const role = async (roomId: string, who: string) => (await look(who, roomId)).viewer.role;

  it('are asked, say yes themselves, and may stop', async () => {
    const room = await open('maya');
    await enter('sam', room.id);
    await no(g().setController(room.id, 'sam', 'HOST', 'sam'), 403);
    await g().setController(room.id, 'sam', 'HOST', 'maya');
    expect(await look('sam', room.id)).toMatchObject({ askedToHelp: 'HOST', viewer: { role: 'PARTICIPANT' }, capabilities: { canControlEnvironment: false, canGiveUpRole: false } });
    expect(await g().getControllers(room.id, 'maya')).toMatchObject([{ userId: 'sam', role: 'HOST', asked: true }]);
    // The role that was asked for is the one they get, whatever they send.
    await g().setController(room.id, 'sam', 'MODERATOR', 'sam');
    expect(await look('sam', room.id)).toMatchObject({ askedToHelp: null, viewer: { role: 'HOST' }, capabilities: { canGiveUpRole: true } });
    await g().setController(room.id, 'sam', 'MODERATOR', 'maya');
    expect(await role(room.id, 'sam')).toBe('MODERATOR');
    await g().revokeController(room.id, 'sam', 'sam');
    expect(await role(room.id, 'sam')).toBe('PARTICIPANT');
    await no(g().revokeController(room.id, 'sam', 'sam'), 400, /no role/);
  });

  it('may say no', async () => {
    const room = await open('maya');
    await enter('sam', room.id);
    await g().setController(room.id, 'sam', 'MODERATOR', 'maya');
    await g().revokeController(room.id, 'sam', 'sam');
    expect((await look('sam', room.id)).askedToHelp).toBeNull();
  });

  it('and owners lose their say with the cohort', async () => {
    await db.prisma.cohort.create({ data: { id: 'os', title: 'os', description: '', creatorId: 'kai', members: { create: [{ userId: 'kai', role: 'CREATOR' }, { userId: 'tom', role: 'MODERATOR' }, { userId: 'sam' }] } } });
    const room = await open('tom', 'LISTED', { scopeKind: 'COHORT', cohortId: 'os' });
    await db.prisma.roomController.create({ data: { studyRoomId: room.id, userId: 'sam', role: 'MODERATOR' } });
    await db.prisma.cohortMember.deleteMany({ where: { userId: { in: ['tom', 'sam'] } } });
    await no(change(room.id, { title: 'Mine' }, 'tom'), 403);
    await no(g().banParticipant(room.id, 'kai', undefined, undefined, 'sam'), 403);
    expect((await db.roomDiscoveryService.discoverRooms({ tab: 'my-rooms' }, 'tom')).rooms).toEqual([]);
  });
});

describe('the rest', () => {
  it('removing somebody does not shorten a ban', async () => {
    const room = await open('maya');
    await g().banParticipant(room.id, 'sam', undefined, undefined, 'maya');
    await g().removeParticipant(room.id, 'sam', undefined, 'maya');
    expect(await db.prisma.roomRestriction.findMany()).toMatchObject([{ action: 'BAN', expiresAt: null }]);
  });

  it('an account that may not write cannot open a room or put words on one', async () => {
    const room = await open('sam');
    await db.prisma.userRestriction.create({ data: { userId: 'sam' } });
    await no(open('sam'), 403, /can’t write/);
    await no(change(room.id, { title: 'Rude' }, 'sam'), 403, /can’t write/);
    await change(room.id, { title: 'Library', listing: 'PRIVATE' }, 'sam');
  });

  it('the history tells what was changed, not who came', async () => {
    const room = await open('maya');
    await enter('sam', room.id);
    expect((await g().getAuditLogs(room.id, 'maya')).entries.map(({ action }) => action)).toEqual(['ROOM_CREATED']);
  });

  it('a no to an offered room reaches the owner, and an abandoned room still closes', async () => {
    const room = await open('maya');
    await enter('sam', room.id);
    const offer = async (leaving: boolean) => {
      await g().stepDownAsOwner(room.id, 'maya', { successorUserId: 'sam', leaving });
      const transfer = (await look('sam', room.id)).pendingTransfer!;
      await g().cancelOwnershipTransfer(room.id, transfer.id, 'sam');
      expect((await look('sam', room.id)).pendingTransfer).toBeNull();
    };
    await offer(false);
    expect(await db.prisma.notification.findMany()).toMatchObject([{ userId: 'maya', title: 'Sam said no to your room', body: '“Library” stays yours.' }]);
    const late = new Date(Date.now() + 25 * 60 * 60_000);
    expect(await g().closeAbandonedRooms(late)).toBe(0);
    await offer(true);
    expect(await g().closeAbandonedRooms()).toBe(0);
    expect(await g().closeAbandonedRooms(late)).toBe(1);
  });
});
