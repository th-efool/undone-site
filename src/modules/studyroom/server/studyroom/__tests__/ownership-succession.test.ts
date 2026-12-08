/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, it, expect, vi, beforeEach } from 'vitest';

// Database doubles execute serially. The PostgreSQL gate covers real lock interleavings.
vi.mock('@/src/modules/studyroom/server/studyroom/room-access', async (load) => ({
  ...await load<typeof import('@/src/modules/studyroom/server/studyroom/room-access')>(),
  lockRooms: vi.fn(), lockUser: vi.fn(),
}));
vi.mock('server-only', () => ({}));

import { roomGovernanceService } from '../room-governance.service';
import { prisma } from '@/src/server/infrastructure/db/postgres/client';
import {
  RoomNotFoundError,
  RoomForbiddenError,
  RoomConflictError,
  RoomValidationError,
} from '@/src/modules/studyroom/shared/studyroom/contracts';

vi.mock('@/src/server/infrastructure/db/postgres/client', () => ({
  prisma: {
    studyRoom: {
      findUniqueOrThrow: vi.fn(async () => {
      const model = prisma.studyRoom;
      const recent = [model.findUnique,model.findFirst].flatMap(fn => vi.isMockFunction(fn) ? fn.mock.results.slice(-1) : []);
      for (const call of recent) { const room = await call.value; if (room) return room; }
      throw Error('Missing room fixture');
    }),
      findUnique: vi.fn(),
      update: vi.fn(),
    },
    user: {
      findUnique: vi.fn(),
    },
    cohortMember: {
      findUnique: vi.fn(),
    },
    roomController: {
      findUnique: vi.fn(async () => null),
      findMany: vi.fn(),
      upsert: vi.fn(),
      deleteMany: vi.fn(),
    },
    roomRestriction: {
      findUnique: vi.fn(async () => null),
      findMany: vi.fn(),
      upsert: vi.fn(),
      deleteMany: vi.fn(),
    },
    roomOwnershipTransfer: {
      findUnique: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
      updateMany: vi.fn(),
    },
    roomLease: {
      deleteMany: vi.fn(),
      groupBy: vi.fn(),
    },
    roomParticipant: {
      deleteMany: vi.fn(),
    },
    roomAuditLog: {
      create: vi.fn(),
      findMany: vi.fn(),
    },
    realtimeStream:{upsert:vi.fn(async()=>({id:'stream',generation:1,eventCounter:1}))},
    realtimeEvent:{create:vi.fn()},realtimeDelivery:{create:vi.fn()},
    $transaction: vi.fn(async (cb: (tx: any) => Promise<any>) => {
      return cb(prisma);
    }),
  },
}));

vi.mock('../studyroom.policy', () => ({
  studyroomPolicy: {
    resolveUserRoomRole: vi.fn(),
    assertTargetHierarchy: vi.fn(),
  },
}));

import { studyroomPolicy } from '../studyroom.policy';

void studyroomPolicy;

const db = prisma as any;

describe('roomGovernanceService.stepDownAsOwner (SR-07/08)', () => {
  let controllers: Array<{ userId: string; role: string }>;
  let leases: Array<{ userId: string }>;
  let participants: Array<{ userId: string }>;
  let banned: Set<string>;

  beforeEach(() => {
    vi.clearAllMocks();
    controllers = [];
    leases = [];
    participants = [];
    banned = new Set();
    db.studyRoom.findUnique.mockResolvedValue({ id: 'room-1', ownerId: 'owner', cohortId: null, revision: 2 });
    db.user.findUnique.mockImplementation(async ({ where }: any) => ({ id: where.id, email: `${where.id}@example.com`, username: where.id }));
    db.roomRestriction.findUnique.mockImplementation(async ({ where }: any) =>
      banned.has(where.studyRoomId_userId.userId) ? { action: 'BAN', expiresAt: null } : null);
    db.roomController.findMany.mockImplementation(async () => controllers);
    db.roomLease.findMany = vi.fn(async () => leases);
    db.roomParticipant.findMany = vi.fn(async () => participants);
  });

  const newOwner = () => db.studyRoom.update.mock.calls[0]?.[0]?.data?.ownerId;

  it('prefers the oldest moderator', async () => {
    controllers = [{ userId: 'host1', role: 'HOST' }, { userId: 'mod1', role: 'MODERATOR' }];
    leases = [{ userId: 'p1' }];
    participants = [{ userId: 'p1' }];
    await expect(roomGovernanceService.stepDownAsOwner('room-1', 'owner')).resolves.toEqual({ newOwnerId: 'mod1' });
    expect(newOwner()).toBe('mod1');
  });

  it('falls back to a host, then to the longest-present live participant', async () => {
    controllers = [{ userId: 'host1', role: 'HOST' }];
    await expect(roomGovernanceService.stepDownAsOwner('room-1', 'owner')).resolves.toEqual({ newOwnerId: 'host1' });
    vi.clearAllMocks();
    db.studyRoom.findUnique.mockResolvedValue({ id: 'room-1', ownerId: 'owner', cohortId: null });
    controllers = [];
    leases = [{ userId: 'p2' }, { userId: 'p1' }];
    participants = [{ userId: 'p1' }, { userId: 'p2' }];
    await expect(roomGovernanceService.stepDownAsOwner('room-1', 'owner')).resolves.toEqual({ newOwnerId: 'p1' });
  });

  it('skips banned candidates', async () => {
    controllers = [{ userId: 'mod1', role: 'MODERATOR' }, { userId: 'mod2', role: 'MODERATOR' }];
    banned.add('mod1');
    await expect(roomGovernanceService.stepDownAsOwner('room-1', 'owner')).resolves.toEqual({ newOwnerId: 'mod2' });
  });

  it('conflicts when nobody can take over', async () => {
    await expect(roomGovernanceService.stepDownAsOwner('room-1', 'owner')).rejects.toThrow(RoomConflictError);
    expect(db.studyRoom.update).not.toHaveBeenCalled();
  });

  it('honours an explicit successor and validates it', async () => {
    await expect(roomGovernanceService.stepDownAsOwner('room-1', 'owner', { successorUserId: 'p9' }))
      .resolves.toEqual({ newOwnerId: 'p9' });
    banned.add('p8');
    await expect(roomGovernanceService.stepDownAsOwner('room-1', 'owner', { successorUserId: 'p8' }))
      .rejects.toThrow(RoomValidationError);
    await expect(roomGovernanceService.stepDownAsOwner('room-1', 'owner', { successorUserId: 'owner' }))
      .rejects.toThrow(RoomValidationError);
  });

  it('forbids non-owners, including moderators', async () => {
    controllers = [{ userId: 'mod1', role: 'MODERATOR' }];
    await expect(roomGovernanceService.stepDownAsOwner('room-1', 'mod1')).rejects.toThrow(RoomForbiddenError);
  });

  it('keeps former owner as MODERATOR, or drops all roles when leaving; cancels pending transfers', async () => {
    controllers = [{ userId: 'mod1', role: 'MODERATOR' }];
    await roomGovernanceService.stepDownAsOwner('room-1', 'owner');
    expect(db.roomController.upsert).toHaveBeenCalledWith(
      expect.objectContaining({ create: expect.objectContaining({ userId: 'owner', role: 'MODERATOR' }) }));
    expect(db.roomOwnershipTransfer.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({ data: { status: 'CANCELLED' } }));
    expect(db.roomAuditLog.create).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ action: 'OWNERSHIP_SUCCEEDED', targetUserId: 'mod1' }) }));

    vi.clearAllMocks();
    db.studyRoom.findUnique.mockResolvedValue({ id: 'room-1', ownerId: 'owner', cohortId: null });
    await roomGovernanceService.stepDownAsOwner('room-1', 'owner', { leaving: true });
    expect(db.roomController.upsert).not.toHaveBeenCalled();
    expect(db.roomController.deleteMany).toHaveBeenCalledWith({ where: { studyRoomId: 'room-1', userId: 'owner' } });
  });
});
