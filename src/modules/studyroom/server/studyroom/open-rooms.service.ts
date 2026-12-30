import 'server-only';
import { prisma } from '@/src/server/infrastructure/db/postgres/client';
import { SHARED_GUEST_EMAILS } from '@/src/server/infrastructure/auth/guestAccount';
import { OPEN_ROOMS, openRoomOf, type OpenRoomNow } from '@/src/modules/studyroom/shared/studyroom/openRooms';
import { RoomForbiddenError, RoomQuotaExceededError, type RoomRosterMemberDTO } from '@/src/modules/studyroom/shared/studyroom/contracts';
import { blockedWith } from '@/src/modules/social/server/people';
import { LEASE_DURATION_MS, type JoinRoomResult, type RenewLeaseResult } from './studyroom.service';

const FACES = 5;
/**
 * Everybody who looks around without an account is the same user, and a user sits in one room at a time. So a guest only takes a seat:
 * a lease of their own tab, never a RoomParticipant.
 */
const GUEST_TAB = 'guest:';

let ready: Promise<void> | null = null;

/** Writes the rows of the always-open rooms once per server process. Safe to run at the same time elsewhere. */
export function ensureOpenRooms(): Promise<void> {
  ready ??= write().catch((error) => { ready = null; throw error; });
  return ready;
}

async function write() {
  const slugs = OPEN_ROOMS.map(({ slug }) => slug);
  const where = { slug: { in: slugs }, ownerId: null };
  const select = { id: true, title: true, channel: { select: { id: true } }, realtimeStream: { select: { id: true } } };
  let rows = await prisma.studyRoom.findMany({ where, select });
  if (rows.length < OPEN_ROOMS.length) {
    await prisma.studyRoom.createMany({
      skipDuplicates: true,
      data: OPEN_ROOMS.map((room) => ({
        slug: room.slug, title: room.title, description: room.line, visualPresetId: room.sceneId, thumbnail: `/images/studyrooms/scenes/${room.sceneId}.webp`,
        status: 'OPEN', listing: 'LISTED', capacity: 100, publishedAt: new Date(),
      })),
    });
    rows = await prisma.studyRoom.findMany({ where, select });
  }
  await prisma.channel.createMany({ skipDuplicates: true, data: rows.filter(({ channel }) => !channel).map(({ id, title }) => ({ name: title, studyRoomId: id, messageCounter: 0 })) });
  await prisma.realtimeStream.createMany({ skipDuplicates: true, data: rows.filter(({ realtimeStream }) => !realtimeStream).map(({ id }) => ({ studyRoomId: id, generation: 1, eventCounter: 0 })) });
}

/** Who sits in the always-open rooms right now, counted from seats that are still warm. */
export async function openRoomsNow(viewerId?: string | null): Promise<OpenRoomNow[]> {
  await ensureOpenRooms();
  const rooms = await prisma.studyRoom.findMany({ where: { slug: { in: OPEN_ROOMS.map(({ slug }) => slug) }, ownerId: null }, select: { id: true, slug: true } });
  const people = await peopleIn(rooms.map(({ id }) => id), viewerId);
  return OPEN_ROOMS.map(({ slug }) => {
    const id = rooms.find((room) => room.slug === slug)?.id;
    return { slug, here: 0, faces: [], ...(id && people.get(id)) };
  });
}

/** Counts and faces per room. Guests are counted but have no face, and neither has anybody blocked by the viewer or who blocked them. Signed-out callers receive counts only. */
export async function peopleIn(roomIds: string[], viewerId?: string | null): Promise<Map<string, Pick<OpenRoomNow, 'here' | 'faces'>>> {
  const found = new Map<string, Pick<OpenRoomNow, 'here' | 'faces'>>();
  if (roomIds.length === 0) return found;
  const leases = await prisma.roomLease.findMany({
    where: { studyRoomId: { in: roomIds }, expiresAt: { gt: new Date() } }, orderBy: { createdAt: 'asc' },
    select: { studyRoomId: true, userId: true, tabId: true, user: { select: { name: true, username: true, image: true } } },
  });
  const blocked = viewerId ? await blockedWith(viewerId) : new Set<string>();
  const seen = new Set<string>();
  for (const { studyRoomId, userId, tabId, user } of leases) {
    const guest = tabId.startsWith(GUEST_TAB);
    const key = `${studyRoomId}:${guest ? tabId : userId}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const room = found.get(studyRoomId) ?? { here: 0, faces: [] };
    room.here += 1;
    if (viewerId && !guest && !blocked.has(userId) && room.faces.length < FACES) room.faces.push({ id: userId, name: user.name || user.username || 'Somebody', image: user.image });
    found.set(studyRoomId, room);
  }
  return found;
}

/** How far the room and its chat have come, as "room:<id>:g1=42,roomchat:<id>:g1=7". Without a live connection this is how a page notices that something changed. */
export async function streamsOf(roomId: string): Promise<string> {
  const streams = await prisma.realtimeStream.findMany({
    where: { OR: [{ studyRoomId: roomId }, { channel: { studyRoomId: roomId } }] }, select: { studyRoomId: true, channelId: true, generation: true, eventCounter: true },
  });
  return streams.map(({ studyRoomId, channelId, generation, eventCounter }) => `${studyRoomId ? `room:${studyRoomId}` : `roomchat:${channelId}`}:g${generation}=${eventCounter}`).join(',');
}

export const guestSeats = {
  async join(guestId: string, roomId: string, tabId: string): Promise<JoinRoomResult> {
    const room = await prisma.studyRoom.findFirst({ where: { OR: [{ id: roomId }, { slug: roomId }] }, select: { id: true, slug: true, ownerId: true, capacity: true } });
    if (!room || !openRoomOf(room)) throw new RoomForbiddenError('Guests can sit in the always-open rooms. Make an account for the others.');
    const taken = await prisma.roomLease.count({ where: { studyRoomId: room.id, expiresAt: { gt: new Date() } } });
    if (taken >= room.capacity) throw new RoomQuotaExceededError('Room is at full capacity');
    const seat = { studyRoomId: room.id, generation: 1, expiresAt: new Date(Date.now() + LEASE_DURATION_MS) };
    const tab = GUEST_TAB + tabId;
    const lease = await prisma.roomLease.upsert({ where: { userId_tabId: { userId: guestId, tabId: tab } }, create: { userId: guestId, tabId: tab, ...seat }, update: seat });
    return { success: true, roomId: room.id, slug: room.slug!, generation: 1, isSwitch: false, lease: { leaseId: lease.id, tabId, expiresAt: seat.expiresAt.toISOString() } };
  },

  async renew(guestId: string, tabId: string): Promise<RenewLeaseResult> {
    const expiresAt = new Date(Date.now() + LEASE_DURATION_MS);
    const { count } = await prisma.roomLease.updateMany({ where: { userId: guestId, tabId: GUEST_TAB + tabId, expiresAt: { gt: new Date() } }, data: { expiresAt } });
    return count ? { success: true, expiresAt: expiresAt.toISOString() } : { success: false, reason: 'not_in_room' };
  },

  async leave(guestId: string, tabId: string) {
    await prisma.roomLease.deleteMany({ where: { userId: guestId, tabId: GUEST_TAB + tabId } });
    return { success: true, left: true, remainingLeases: 0 };
  },

  /** Guests on the roster of an open room. The one who asks keeps their own id, so they can be told apart from the others. */
  async roster(roomId: string, asker?: { userId: string; tabId: string | null }): Promise<RoomRosterMemberDTO[]> {
    const leases = await prisma.roomLease.findMany({
      where: { studyRoomId: roomId, tabId: { startsWith: GUEST_TAB }, expiresAt: { gt: new Date() }, user: { email: { in: [...SHARED_GUEST_EMAILS] } } },
      orderBy: { createdAt: 'asc' }, take: 100, select: { id: true, userId: true, tabId: true, createdAt: true },
    });
    return leases.map((lease) => ({
      id: lease.id, userId: asker?.tabId && lease.tabId === GUEST_TAB + asker.tabId ? asker.userId : `guest:${lease.id}`,
      name: 'Guest', username: '', image: '', role: 'VIEWER', joinedAt: lease.createdAt.toISOString(), tabCount: 1, publicGoal: null,
    }));
  },
};
