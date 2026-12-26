import 'server-only';
import { prisma } from '@/src/server/infrastructure/db/postgres/client';
import type { Prisma } from '@/generated/prisma/client';
import { isSharedGuestAccount } from '@/src/server/infrastructure/auth/guestAccount';
import { changeCard, postCard } from '@/src/server/infrastructure/db/postgres/repositories/chatCards.repo';
import type { SocialCard } from '@/src/modules/social/shared/cards';
import { showUp, thank } from '@/src/modules/social/server/days';
import { blockedWith, firstName, personSelect, tell, toPerson } from '@/src/modules/social/server/people';
import { DOORS_MS, EVENT, eventName, type CohortEvent, type CohortEvents, type EventLine, type NewEvent } from '@/src/modules/studyroom/shared/events/contracts';
import { RoomConflictError, RoomForbiddenError, RoomNotFoundError, RoomQuotaExceededError, RoomValidationError } from '@/src/modules/studyroom/shared/studyroom/contracts';
import { lockRooms, lockUser } from './room-access';
import { emitRoomChange } from './room-change';
import { roomManagementService } from './room-management.service';

const MINUTE = 60_000;
const DAY = 24 * 60 * MINUTE;
const pathOf = (room: { id: string; slug: string | null }) => `/studyroom/${encodeURIComponent(room.slug ?? room.id)}`;
const gone = () => new RoomNotFoundError('This one isn’t here any more.');

/** My place in the cohort, or a refusal. */
async function member(userId: string, cohortId: string) {
  const [row, me] = await Promise.all([
    prisma.cohortMember.findUnique({ where: { cohortId_userId: { cohortId, userId } }, select: { role: true, cohort: { select: { creatorId: true } } } }),
    prisma.user.findUniqueOrThrow({ where: { id: userId }, select: { ...personSelect, email: true, restriction: { select: { expiresAt: true } } } }),
  ]);
  if (!row) throw new RoomForbiddenError('Only people in this cohort see its events.');
  return { me, guest: isSharedGuestAccount(me), runs: row.cohort.creatorId === userId || row.role !== 'EXPLORER' };
}
async function realMember(userId: string, cohortId: string) {
  const found = await member(userId, cohortId);
  if (found.guest) throw new RoomForbiddenError('Sign in with your own account first. Everybody shares this one.');
  return found;
}

const upcoming = (cohortId: string, now: Date) => ({ cohortId, status: 'OPEN', startsAt: { not: null }, endsAt: { gt: now } }) satisfies Prisma.StudyRoomWhereInput;

/** What is planned and what runs now, the next one first. */
export async function cohortEvents(userId: string, cohortId: string): Promise<CohortEvents> {
  const now = new Date();
  const [{ guest, runs }, blocked] = await Promise.all([member(userId, cohortId), blockedWith(userId)]);
  // Nobody needs to close an event: one that is over and empty is, as soon as somebody looks.
  await prisma.studyRoom.updateMany({
    where: { cohortId, status: 'OPEN', endsAt: { lte: now }, leases: { none: { expiresAt: { gt: now } } } }, data: { status: 'CLOSED', closedAt: now, onlineCount: 0 },
  });
  const not = [...blocked];
  const seen = { userId: { notIn: not }, user: { cohortMemberships: { some: { cohortId } } } };
  const inside = { ...seen, user: { ...seen.user, roomLeases: { some: { expiresAt: { gt: now } } } } };
  const rooms = await prisma.studyRoom.findMany({
    where: { ...upcoming(cohortId, now), ownerId: { notIn: not } }, orderBy: [{ startsAt: 'asc' }, { id: 'asc' }], take: 50,
    select: {
      id: true, slug: true, title: true, startsAt: true, endsAt: true, owner: { select: personSelect },
      going: { where: seen, orderBy: { createdAt: 'asc' }, take: EVENT.faces, select: { user: { select: personSelect } } },
      participants: { where: inside, orderBy: { joinedAt: 'asc' }, take: EVENT.faces, select: { user: { select: personSelect } } },
      _count: { select: { going: { where: seen }, participants: { where: inside } } },
    },
  });
  const mine = new Set((await prisma.roomGoing.findMany({ where: { userId, studyRoomId: { in: rooms.map(({ id }) => id) } }, select: { studyRoomId: true } })).map(({ studyRoomId }) => studyRoomId));
  return {
    guest,
    events: rooms.map(({ owner, ...room }): CohortEvent => {
      const host = toPerson(owner!);
      const live = room.startsAt! <= now;
      const [people, count] = live ? [room.participants, room._count.participants] : [room.going, room._count.going];
      return {
        id: room.id, title: room.title === eventName({ title: null, host }) ? null : room.title, host, startsAt: room.startsAt!.toISOString(), endsAt: room.endsAt!.toISOString(), live,
        going: { count, faces: people.map(({ user }) => toPerson(user)) }, iAmGoing: mine.has(room.id), mine: host.id === userId, mayRemove: !guest && (runs || host.id === userId), path: pathOf(room),
      };
    }),
  };
}

/** Plans one: a room only the cohort sees, its host already going, and one silent card in the cohort's chat. */
export async function planEvent(userId: string, cohortId: string, { startsAt: at, minutes, title: words }: NewEvent): Promise<CohortEvent> {
  const { me } = await realMember(userId, cohortId);
  const now = new Date();
  const startsAt = new Date(at);
  const endsAt = new Date(startsAt.getTime() + minutes * MINUTE);
  if (startsAt.getTime() < now.getTime() - MINUTE) throw new RoomValidationError('That time has passed.');
  if (startsAt.getTime() > now.getTime() + EVENT.daysAhead * DAY) throw new RoomValidationError(`Pick a day in the next ${EVENT.daysAhead} days.`);
  if (me.restriction && (!me.restriction.expiresAt || me.restriction.expiresAt > now)) throw new RoomForbiddenError('You can’t write at the moment.');

  const host = toPerson(me);
  const title = words?.replace(/\s+/g, ' ').trim().slice(0, EVENT.title) || null;
  const name = eventName({ title, host }).slice(0, EVENT.title);
  return prisma.$transaction(async (tx) => {
    // Held to the end, so that two at once cannot slip past the limits together.
    await lockUser(tx, userId);
    const near = { gte: new Date(startsAt.getTime() - EVENT.apartMs), lte: new Date(startsAt.getTime() + EVENT.apartMs) };
    if (await tx.studyRoom.count({ where: { ownerId: userId, status: 'OPEN', startsAt: near } })) throw new RoomConflictError('You already have one at that time.');
    if (await tx.studyRoom.count({ where: { ...upcoming(cohortId, now), ownerId: userId } }) >= EVENT.each) throw new RoomQuotaExceededError('You have two planned already.');
    const { id, slug } = await roomManagementService.createRoomIn(tx, {
      requestId: '', title: name, scopeKind: 'COHORT', cohortId, capacity: 100, visualPresetId: 'library', initialSceneId: 'library', publishImmediately: true,
    }, userId, { startsAt, endsAt });
    await tx.roomGoing.create({ data: { studyRoomId: id, userId } });
    const chat = await tx.channel.findFirst({ where: { community: { cohortId, chatEnabled: true } }, orderBy: { createdAt: 'asc' }, select: { id: true } });
    const times = { startsAt: startsAt.toISOString(), endsAt: endsAt.toISOString() };
    if (chat) {
      const card: SocialCard = { card: 'event', id, cohortId, title, host: host.name, ...times, off: false };
      await postCard(tx, { fromId: userId, channelId: chat.id, line: name, card, silent: true });
    }
    return {
      id, title, host, ...times, live: startsAt <= now, going: { count: 1, faces: [host] }, iAmGoing: true, mine: true, mayRemove: true, path: pathOf({ id, slug }),
    };
  });
}

/** One that is not over, as this person may know it. */
async function eventFor(userId: string, cohortId: string, id: string) {
  const [room, blocked] = await Promise.all([
    prisma.studyRoom.findFirst({ where: { ...upcoming(cohortId, new Date()), id }, select: { id: true, ownerId: true } }), blockedWith(userId),
  ]);
  if (!room || (room.ownerId && blocked.has(room.ownerId))) throw gone();
  return room;
}

export async function setGoing(userId: string, cohortId: string, id: string, going: boolean): Promise<void> {
  await realMember(userId, cohortId);
  await eventFor(userId, cohortId, id);
  if (going) await prisma.roomGoing.createMany({ data: { studyRoomId: id, userId }, skipDuplicates: true });
  else await prisma.roomGoing.deleteMany({ where: { studyRoomId: id, userId } });
}

/** Calls it off, for whoever planned it or runs the cohort. Whoever is inside sees the room close. */
export async function removeEvent(userId: string, cohortId: string, id: string): Promise<void> {
  const { runs } = await realMember(userId, cohortId);
  const { ownerId } = await eventFor(userId, cohortId, id);
  const [{ title, startsAt }, going] = await Promise.all([
    prisma.studyRoom.findUniqueOrThrow({ where: { id }, select: { title: true, startsAt: true } }),
    prisma.roomGoing.findMany({ where: { studyRoomId: id, user: { cohortMemberships: { some: { cohortId } } } }, select: { userId: true } }),
  ]);
  if (!runs && ownerId !== userId) throw new RoomForbiddenError('Only whoever planned it can remove it.');
  const removed = await prisma.$transaction(async (tx) => {
    await lockRooms(tx, [id]);
    const { count } = await tx.studyRoom.updateMany({ where: { id, status: 'OPEN' }, data: { status: 'CLOSED', closedAt: new Date(), onlineCount: 0, revision: { increment: 1 } } });
    if (!count) return false;
    await tx.roomLease.deleteMany({ where: { studyRoomId: id } });
    await tx.roomParticipant.deleteMany({ where: { studyRoomId: id } });
    await tx.roomAuditLog.create({ data: { studyRoomId: id, actorId: userId, action: 'LIFECYCLE_CHANGED', details: { from: 'OPEN', to: 'CLOSED', lifecycleAction: 'CLOSE' } } });
    await emitRoomChange(tx, id, 'room.lifecycle.changed', { roomId: id, status: 'CLOSED', action: 'CLOSE' });
    const card = await tx.message.findFirst({
      where: { channel: { community: { cohortId } }, kind: 'CARD', AND: [{ data: { path: ['card'], equals: 'event' } }, { data: { path: ['id'], equals: id } }] }, select: { id: true, data: true },
    });
    if (card) await changeCard(tx, card.id, { ...(card.data as object), off: true });
    return true;
  });
  if (!removed) return;
  const tells = new Set([ownerId, ...going.map((one) => one.userId)]);
  const body = startsAt! > new Date() ? 'It was called off before it started.' : 'It ended early.';
  await Promise.all([...tells].filter((to) => to && to !== userId).map((to) => tell(to!, { type: 'event_off', title: `“${title}” is off`, body, ref: `/cohort/${cohortId}/events` })));
}

/** For Home: what I said I would come to in the next day, and what runs now in my cohorts. */
export async function myEvents(userId: string): Promise<EventLine[]> {
  const now = new Date();
  const blocked = await blockedWith(userId);
  const rooms = await prisma.studyRoom.findMany({
    where: {
      cohort: { members: { some: { userId } } }, status: 'OPEN', endsAt: { gt: now }, ownerId: { notIn: [...blocked] },
      OR: [{ startsAt: { lte: now } }, { startsAt: { lte: new Date(now.getTime() + DAY) }, going: { some: { userId } } }],
    },
    orderBy: { startsAt: 'asc' }, take: 5, select: { id: true, slug: true, title: true, startsAt: true, cohortId: true },
  });
  return rooms.map((room) => ({
    id: room.id, title: room.title, startsAt: room.startsAt!.toISOString(), path: room.startsAt!.getTime() - DOORS_MS <= now.getTime() ? pathOf(room) : `/cohort/${room.cohortId}/events`,
  }));
}

/** The first one is in: whoever said they would come and is not there yet hears it, this once. Never keeps anybody out of the room. */
export async function tellFirstIsIn(roomId: string, userId: string): Promise<void> {
  try {
    const now = new Date();
    const [room, me, blocked] = await Promise.all([
      prisma.studyRoom.findUniqueOrThrow({
        where: { id: roomId },
        select: {
          id: true, slug: true, cohortId: true, startsAt: true, endsAt: true,
          going: { where: { userId: { not: userId } }, select: { userId: true, user: { select: { cohortMemberships: { select: { cohortId: true } } } } } },
          leases: { where: { expiresAt: { gt: now } }, select: { userId: true } },
        },
      }),
      prisma.user.findUniqueOrThrow({ where: { id: userId }, select: personSelect }),
      blockedWith(userId),
    ]);
    const until = room.startsAt!.getTime() - now.getTime();
    const minutes = (ms: number) => { const count = Math.max(1, Math.ceil(ms / MINUTE)); return `${count} minute${count === 1 ? '' : 's'}`; };
    const body = until > 0 ? `Starts in ${minutes(until)}.` : `${minutes(room.endsAt!.getTime() - now.getTime())} left.`;
    await Promise.all(room.going
      .filter(({ userId: id, user }) => !blocked.has(id) && !room.leases.some((lease) => lease.userId === id) && user.cohortMemberships.some(({ cohortId }) => cohortId === room.cohortId))
      .map(({ userId: id }) => tell(id, { type: 'event_open', actorId: userId, title: `${firstName(me)} is in`, body, ref: pathOf(room) })));
  } catch (error) {
    console.error('[events] nobody was told that somebody is in', error);
  }
}

const STEP = 5 * MINUTE;
/**
 * Ten minutes at an event count for the day, as they do next to a friend. Every sign of life from the room comes by here; the day is
 * counted when a stay reaches ten minutes and again every five after that, for promises of more minutes. Counting twice changes nothing.
 */
export async function countPresence(userId: string, { startsAt, endsAt, joinedAt, seenAt, now }: Record<'startsAt' | 'endsAt' | 'joinedAt' | 'seenAt' | 'now', Date>): Promise<void> {
  const from = Math.max(startsAt.getTime(), joinedAt.getTime());
  const to = Math.min(endsAt.getTime(), now.getTime());
  const steps = (until: number) => Math.floor((Math.min(endsAt.getTime(), until) - from) / STEP);
  if (to - from < 10 * MINUTE || steps(to) === steps(seenAt.getTime())) return;
  try {
    await thank(await prisma.$transaction((tx) => showUp(tx, userId, from, to)));
  } catch (error) {
    console.error('[events] a stay was not counted', error);
  }
}
