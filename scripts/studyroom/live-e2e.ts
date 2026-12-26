/**
 * Live end-to-end check of study room authority flows against the configured Postgres.
 * Creates throwaway users + one room (prefix sr-e2e-<run>) and deletes everything in `finally`.
 * Run (writes to the configured DB; requires STUDYROOM_LIVE_E2E=1): node --conditions=react-server --import tsx --import ./scripts/register-root-environment.mjs scripts/studyroom/live-e2e.ts
 */
if (process.env.STUDYROOM_LIVE_E2E !== '1') {
  console.error('Refusing to run: set STUDYROOM_LIVE_E2E=1 (creates and deletes throwaway rows in the configured database).');
  process.exit(2);
}
import { randomUUID } from 'node:crypto';
import { prisma } from '@/src/server/infrastructure/db/postgres/client';
import { roomManagementService } from '@/src/modules/studyroom/server/studyroom/room-management.service';
import { roomGovernanceService } from '@/src/modules/studyroom/server/studyroom/room-governance.service';
import { roomInviteService } from '@/src/modules/studyroom/server/studyroom/room-invite.service';
import { studyRoomService } from '@/src/modules/studyroom/server/studyroom/studyroom.service';

const run = randomUUID().slice(0, 8);
const results: Array<{ step: string; ok: boolean; detail?: string }> = [];
const ids: Record<string, string> = {};
let roomId = '';
let slug = '';

function check(step: string, ok: boolean, detail?: string) {
  results.push({ step, ok, detail });
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${step}${detail ? `  (${detail})` : ''}`);
}

async function expectReject(step: string, fn: () => Promise<unknown>, match: RegExp) {
  try {
    await fn();
    check(step, false, 'resolved, expected rejection');
  } catch (err) {
    const name = (err as Error).name + ': ' + (err as Error).message;
    check(step, match.test(name), name);
  }
}

const join = (who: string, inviteCode?: string | null) =>
  studyRoomService.joinRoom({ userId: ids[who], roomId, tabId: `tab-${who}-${run}`, inviteCode });
const leave = (who: string) => studyRoomService.leaveRoom({ userId: ids[who], global: true });

async function main() {
  for (const who of ['owner', 'mod', 'host', 'friend', 'stranger', 'late1', 'late2']) {
    const u = await prisma.user.create({
      data: { email: `sr-e2e-${run}-${who}@example.invalid`, username: `sr_e2e_${run}_${who}`, name: `E2E ${who}` },
    });
    ids[u.id] = who;
    ids[who] = u.id;
  }

  // 1. Create a private room
  const created = await roomManagementService.createRoom(
    { requestId: `sr-e2e-${run}`, title: `SR E2E ${run}`, scopeKind: 'STANDALONE', listing: 'PRIVATE', capacity: 5, publishImmediately: true },
    ids.owner
  );
  roomId = created.id;
  slug = created.slug;
  const row = await prisma.studyRoom.findUniqueOrThrow({ where: { id: roomId } });
  check('create PRIVATE room mints invite code', row.listing === 'PRIVATE' && Boolean(row.inviteCode), row.status);
  const firstCode = row.inviteCode!;

  // 2. Owner joins without code; outsiders blocked
  await join('owner');
  check('owner joins private room without code', true);
  await expectReject('stranger without code cannot join', () => join('stranger'), /invite link is required/i);
  await expectReject('stranger without code gets 404 bootstrap', () => roomManagementService.getRoomBootstrap(slug, ids.stranger), /NotFound|not found/i);
  const preview = await roomManagementService.getRoomBootstrap(slug, ids.friend, firstCode);
  check('invite code unlocks bootstrap preview', preview.capabilities.canJoin === true);

  // 3. Join with code records admission
  await join('friend', firstCode);
  const adm = await prisma.roomAdmission.findUnique({ where: { studyRoomId_userId: { studyRoomId: roomId, userId: ids.friend } } });
  check('join with code records admission', Boolean(adm));

  // 4. Rotate invite: old code dead, admitted user keeps access
  const rotated = await roomInviteService.rotateInvite(roomId, ids.owner);
  check('rotate returns a new code', rotated.inviteCode !== firstCode && rotated.path.includes(slug));
  await leave('friend');
  await join('friend');
  check('admitted user rejoins after rotation without code', true);
  await expectReject('old invite code no longer works', () => join('stranger', firstCode), /invite link is required/i);
  await expectReject('participant cannot see invite link', () => roomInviteService.getInvite(roomId, ids.friend), /Forbidden|owner or moderators/i);

  // 5. Roles
  await join('mod', rotated.inviteCode);
  await join('host', rotated.inviteCode);
  await roomGovernanceService.setController(roomId, ids.mod, 'MODERATOR', ids.owner);
  await roomGovernanceService.setController(roomId, ids.mod, 'MODERATOR', ids.mod); // their own yes
  check('owner makes moderator', true);
  await roomGovernanceService.setController(roomId, ids.host, 'HOST', ids.mod);
  await roomGovernanceService.setController(roomId, ids.host, 'HOST', ids.host); // their own yes
  check('moderator makes host', true);
  await expectReject('moderator cannot make moderator', () => roomGovernanceService.setController(roomId, ids.friend, 'MODERATOR', ids.mod), /Forbidden|cannot/i);
  await expectReject('host cannot kick', () => roomGovernanceService.removeParticipant(roomId, ids.friend, undefined, ids.host), /Forbidden|authority/i);
  await expectReject('participant cannot grant host', () => roomGovernanceService.setController(roomId, ids.stranger, 'HOST', ids.friend), /Forbidden|cannot/i);
  const modInvite = await roomInviteService.getInvite(roomId, ids.mod);
  check('moderator can see invite link', modInvite.inviteCode === rotated.inviteCode);
  const hostCaps = (await roomManagementService.getRoomBootstrap(slug, ids.host)).capabilities;
  check('host capabilities: env control, no moderation', hostCaps.canControlEnvironment && !hostCaps.canManageParticipants && !hostCaps.canAssignHost);
  const modCaps = (await roomManagementService.getRoomBootstrap(slug, ids.mod)).capabilities;
  check('moderator capabilities match matrix', Boolean(modCaps.canManageParticipants && modCaps.canAssignHost && !modCaps.canAssignModerator && !modCaps.canEditRoom && modCaps.canManageInvites));

  // 6. Ban strips role + admission; banned user cannot return even with code
  await roomGovernanceService.banParticipant(roomId, ids.host, 'e2e', undefined, ids.mod);
  const hostCtl = await prisma.roomController.findUnique({ where: { studyRoomId_userId: { studyRoomId: roomId, userId: ids.host } } });
  const hostAdm = await prisma.roomAdmission.findUnique({ where: { studyRoomId_userId: { studyRoomId: roomId, userId: ids.host } } });
  check('ban strips controller role and admission', !hostCtl && !hostAdm);
  await expectReject('banned user cannot rejoin with valid code', () => join('host', rotated.inviteCode), /banned/i);
  await expectReject('banned user cannot be given a role', () => roomGovernanceService.setController(roomId, ids.host, 'HOST', ids.owner), /restricted/i);

  // 7. Kick cooldown
  await roomGovernanceService.removeParticipant(roomId, ids.friend, 'e2e', ids.mod);
  await expectReject('kicked user blocked during cooldown', () => join('friend', rotated.inviteCode), /temporarily restricted/i);

  // 8. Concurrent last-seat joins (real row locks)
  const online = (await prisma.roomLease.groupBy({ by: ['userId'], where: { studyRoomId: roomId, expiresAt: { gt: new Date() } } })).length;
  await prisma.studyRoom.update({ where: { id: roomId }, data: { capacity: online + 1 } });
  const race = await Promise.allSettled([join('late1', rotated.inviteCode), join('late2', rotated.inviteCode)]);
  const winners = race.filter((r) => r.status === 'fulfilled').length;
  const fullErrors = race.filter((r) => r.status === 'rejected' && /full capacity/i.test(String((r as PromiseRejectedResult).reason?.message))).length;
  check('concurrent last-seat joins: exactly one wins', winners === 1 && fullErrors === 1, `online before=${online}, winners=${winners}`);

  // 9. Ownership succession
  const accept = async (userId: string) => {
    const offer = await prisma.roomOwnershipTransfer.findFirstOrThrow({ where: { studyRoomId: roomId, recipientId: userId, status: 'PENDING' } });
    await roomGovernanceService.acceptOwnershipTransfer(roomId, offer.id, userId);
  };
  const auto = await roomGovernanceService.stepDownAsOwner(roomId, ids.owner);
  check('nobody owns a room before they accept', (await prisma.studyRoom.findUniqueOrThrow({ where: { id: roomId } })).ownerId === ids.owner);
  await accept(ids.mod);
  const afterAuto = await prisma.studyRoom.findUniqueOrThrow({ where: { id: roomId } });
  const formerOwnerCtl = await prisma.roomController.findUnique({ where: { studyRoomId_userId: { studyRoomId: roomId, userId: ids.owner } } });
  check('step-down auto-picks the moderator', auto.offeredTo === ids.mod && afterAuto.ownerId === ids.mod, ids[auto.offeredTo]);
  check('former owner kept as moderator', formerOwnerCtl?.role === 'MODERATOR');
  await expectReject('former owner can no longer step down', () => roomGovernanceService.stepDownAsOwner(roomId, ids.owner), /durable room owner/i);
  const explicit = await roomGovernanceService.stepDownAsOwner(roomId, ids.mod, { successorUserId: ids.owner, leaving: true });
  await accept(ids.owner);
  const modCtl = await prisma.roomController.findUnique({ where: { studyRoomId_userId: { studyRoomId: roomId, userId: ids.mod } } });
  const ownerCtl = await prisma.roomController.findUnique({ where: { studyRoomId_userId: { studyRoomId: roomId, userId: ids.owner } } });
  check('explicit successor with leaving drops former owner role', explicit.offeredTo === ids.owner && !modCtl && !ownerCtl);
  const audit = await prisma.roomAuditLog.count({ where: { studyRoomId: roomId, action: 'OWNERSHIP_TRANSFER_ACCEPTED' } });
  check('succession audited twice', audit === 2);

  // 10. Everyone leaves: room stays open and empty
  for (const who of ['owner', 'mod', 'late1', 'late2']) await leave(who);
  const finalRoom = await prisma.studyRoom.findUniqueOrThrow({ where: { id: roomId } });
  check('last member leaving keeps room OPEN with 0 online', finalRoom.status === 'OPEN' && finalRoom.onlineCount === 0, `online=${finalRoom.onlineCount}`);
  const events = await prisma.realtimeEvent.count({ where: { stream: { studyRoomId: roomId }, type: 'room.governance.changed' } });
  check('governance changes emitted realtime events', events >= 5, `events=${events}`);
}

async function cleanup() {
  const userIds = Object.entries(ids).filter(([k]) => !k.startsWith('c') || k.length < 20).map(([, v]) => v).filter((v) => v.length > 20);
  if (roomId) await prisma.studyRoom.delete({ where: { id: roomId } }).catch((e) => console.error('room cleanup failed', e.message));
  await prisma.user.deleteMany({ where: { email: { startsWith: `sr-e2e-${run}-` } } }).catch((e) => console.error('user cleanup failed', e.message));
  const leftRooms = await prisma.studyRoom.count({ where: { id: roomId || '__none__' } });
  const leftUsers = await prisma.user.count({ where: { email: { startsWith: `sr-e2e-${run}-` } } });
  console.log(`cleanup: rooms left=${leftRooms}, users left=${leftUsers} (tracked ${userIds.length} ids)`);
}

main()
  .catch((err) => check('unexpected error', false, (err as Error).stack))
  .finally(async () => {
    await cleanup();
    const failed = results.filter((r) => !r.ok).length;
    console.log(`\n${results.length - failed}/${results.length} passed`);
    await prisma.$disconnect();
    process.exit(failed ? 1 : 0);
  });
