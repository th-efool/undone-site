import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));
const db = vi.hoisted(() => ({
  studyRoom: { findMany: vi.fn(), findFirst: vi.fn(), createMany: vi.fn() },
  channel: { createMany: vi.fn() },
  realtimeStream: { createMany: vi.fn(), findMany: vi.fn() },
  roomLease: { findMany: vi.fn(), count: vi.fn(), upsert: vi.fn() },
  userBlock: { findMany: vi.fn(async () => []) },
}));
vi.mock('@/src/server/infrastructure/db/postgres/client', () => ({ prisma: db }));
vi.mock('../studyroom.service', () => ({ LEASE_DURATION_MS: 90_000 }));

import { OPEN_ROOMS } from '@/src/modules/studyroom/shared/studyroom/openRooms';
import { ensureOpenRooms, guestSeats, peopleIn, streamsOf } from '../open-rooms.service';

const lease = (userId: string, tabId: string, name = userId) => ({ studyRoomId: 'r', userId, tabId, user: { name, username: null, image: null } });

describe('always-open rooms on the server', () => {
  beforeEach(() => vi.clearAllMocks());

  it('writes the missing rows once, with a chat and a stream each, and tries again after a failure', async () => {
    db.studyRoom.findMany.mockRejectedValueOnce(new Error('asleep'));
    await expect(ensureOpenRooms()).rejects.toThrow('asleep');

    db.studyRoom.findMany.mockResolvedValueOnce([]).mockResolvedValueOnce(OPEN_ROOMS.map(({ slug, title }) => ({ id: slug, title, channel: null, realtimeStream: null })));
    await Promise.all([ensureOpenRooms(), ensureOpenRooms()]);
    expect(db.studyRoom.createMany).toHaveBeenCalledTimes(1);
    expect(db.studyRoom.createMany.mock.calls[0][0].data).toHaveLength(OPEN_ROOMS.length);
    expect(db.channel.createMany.mock.calls[0][0].data).toHaveLength(OPEN_ROOMS.length);
    expect(db.realtimeStream.createMany.mock.calls[0][0].data).toHaveLength(OPEN_ROOMS.length);
  });

  it('counts a person once however many tabs they have, and guests by tab without a face', async () => {
    db.roomLease.findMany.mockResolvedValue([lease('ann', 'a'), lease('ann', 'b'), lease('g', 'guest:1'), lease('g', 'guest:2')]);
    const room = (await peopleIn(['r'], 'viewer-1')).get('r')!;
    expect(room.here).toBe(3);
    expect(room.faces.map(({ id }) => id)).toEqual(['ann']);

    const anonRoom = (await peopleIn(['r'])).get('r')!;
    expect(anonRoom.here).toBe(3);
    expect(anonRoom.faces).toEqual([]);
  });

  it('seats guests in rooms nobody owns, and only while there is a seat', async () => {
    const lodge = { id: 'r', slug: 'lake-lodge', ownerId: null, capacity: 2 };
    db.studyRoom.findFirst.mockResolvedValueOnce({ ...lodge, ownerId: 'maya' });
    await expect(guestSeats.join('g', 'lake-lodge', 't1')).rejects.toThrow('always-open');

    db.studyRoom.findFirst.mockResolvedValue(lodge);
    db.roomLease.count.mockResolvedValueOnce(2);
    await expect(guestSeats.join('g', 'lake-lodge', 't1')).rejects.toThrow('full capacity');

    db.roomLease.count.mockResolvedValueOnce(1);
    db.roomLease.upsert.mockResolvedValueOnce({ id: 'l1' });
    expect(await guestSeats.join('g', 'lake-lodge', 't1')).toMatchObject({ success: true, slug: 'lake-lodge' });
    expect(db.roomLease.upsert.mock.calls[0][0].create).toMatchObject({ userId: 'g', tabId: 'guest:t1' });
  });

  it('gives the guest who asks their own id, and the others one each', async () => {
    db.roomLease.findMany.mockResolvedValue(['t1', 't2'].map((tab) => ({ id: tab, userId: 'g', tabId: `guest:${tab}`, createdAt: new Date() })));
    expect((await guestSeats.roster('r', { userId: 'g', tabId: 't1' })).map(({ userId }) => userId)).toEqual(['g', 'guest:t2']);
  });

  it('says how far the room and its chat have come', async () => {
    db.realtimeStream.findMany.mockResolvedValue([
      { studyRoomId: 'r', channelId: null, generation: 1, eventCounter: 42 }, { studyRoomId: null, channelId: 'c', generation: 2, eventCounter: 7 },
    ]);
    expect(await streamsOf('r')).toBe('room:r:g1=42,roomchat:c:g2=7');
  });
});
