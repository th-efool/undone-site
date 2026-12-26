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
    userBlock: { findFirst: vi.fn() },
    roomController: {
      findFirst: vi.fn(),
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

vi.mock('../room-management.service', () => ({ roomManagementService: { transitionLifecycle: vi.fn() } }));

import { roomManagementService } from '../room-management.service';
import { studyroomPolicy } from '../studyroom.policy';

void studyroomPolicy;

const db = prisma as any;

describe('roomGovernanceService.stepDownAsOwner (SR-07/08)', () => {
  let controllers: Array<{ userId: string; role: string }>;
  let leases: Array<{ userId: string }>;
  let participants: Array<{ userId: string }>;
  let banned: Set<string>;
  let blocked: Set<string>;

  beforeEach(() => {
    vi.clearAllMocks();
    controllers = [];
    leases = [];
    participants = [];
    banned = new Set();
    blocked = new Set();
    db.userBlock.findFirst.mockImplementation(async ({ where }: any) => (blocked.has(where.OR[0].blockedId) ? {} : null));
    db.roomController.findFirst.mockImplementation(async ({ where }: any) => controllers.find((c) => c.userId === where.userId) ?? null);
    db.roomLease.findFirst = vi.fn(async ({ where }: any) => leases.find((l) => l.userId === where.userId) ?? null);
    db.roomOwnershipTransfer.create.mockImplementation(async ({ data }: any) => ({ id: 'offer-1', ...data }));
    db.studyRoom.findUnique.mockResolvedValue({ id: 'room-1', ownerId: 'owner', cohortId: null, revision: 2 });
    db.user.findUnique.mockImplementation(async ({ where }: any) => ({ id: where.id, email: `${where.id}@example.com`, username: where.id }));
    db.roomRestriction.findUnique.mockImplementation(async ({ where }: any) =>
      banned.has(where.studyRoomId_userId.userId) ? { action: 'BAN', expiresAt: null } : null);
    db.roomController.findMany.mockImplementation(async () => controllers);
    db.roomLease.findMany = vi.fn(async () => leases);
    db.roomParticipant.findMany = vi.fn(async () => participants);
  });

  it('prefers the oldest moderator', async () => {
    controllers = [{ userId: 'host1', role: 'HOST' }, { userId: 'mod1', role: 'MODERATOR' }];
    leases = [{ userId: 'p1' }];
    participants = [{ userId: 'p1' }];
    await expect(roomGovernanceService.stepDownAsOwner('room-1', 'owner')).resolves.toEqual({ offeredTo: 'mod1' });
    // Nobody owns a room they did not say yes to.
    expect(db.studyRoom.update).not.toHaveBeenCalled();
    expect(db.roomOwnershipTransfer.create.mock.calls[0][0].data).toMatchObject({ senderId: 'owner', recipientId: 'mod1', expectedRevision: 2, leaving: false });
  });

  it('falls back to a host, then to the longest-present live participant', async () => {
    controllers = [{ userId: 'host1', role: 'HOST' }];
    await expect(roomGovernanceService.stepDownAsOwner('room-1', 'owner')).resolves.toEqual({ offeredTo: 'host1' });
    vi.clearAllMocks();
    db.studyRoom.findUnique.mockResolvedValue({ id: 'room-1', ownerId: 'owner', cohortId: null, revision: 2 });
    controllers = [];
    leases = [{ userId: 'p2' }, { userId: 'p1' }];
    participants = [{ userId: 'p1' }, { userId: 'p2' }];
    await expect(roomGovernanceService.stepDownAsOwner('room-1', 'owner')).resolves.toEqual({ offeredTo: 'p1' });
  });

  it('skips banned candidates and anybody with a block between them', async () => {
    controllers = [{ userId: 'mod1', role: 'MODERATOR' }, { userId: 'mod3', role: 'MODERATOR' }, { userId: 'mod2', role: 'MODERATOR' }];
    banned.add('mod1');
    blocked.add('mod3');
    await expect(roomGovernanceService.stepDownAsOwner('room-1', 'owner')).resolves.toEqual({ offeredTo: 'mod2' });
  });

  it('conflicts when nobody can take over', async () => {
    await expect(roomGovernanceService.stepDownAsOwner('room-1', 'owner')).rejects.toThrow(RoomConflictError);
    expect(db.roomOwnershipTransfer.create).not.toHaveBeenCalled();
  });

  it('honours an explicit successor and validates it', async () => {
    leases = [{ userId: 'p9' }, { userId: 'p8' }, { userId: 'p7' }];
    blocked.add('p7');
    for (const successorUserId of ['p7', 'never-here']) {
      await expect(roomGovernanceService.stepDownAsOwner('room-1', 'owner', { successorUserId })).rejects.toThrow(RoomValidationError);
    }
    await expect(roomGovernanceService.stepDownAsOwner('room-1', 'owner', { successorUserId: 'p9' }))
      .resolves.toEqual({ offeredTo: 'p9' });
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

  it('replaces an earlier offer and says whether the owner is leaving', async () => {
    controllers = [{ userId: 'mod1', role: 'MODERATOR' }];
    await roomGovernanceService.stepDownAsOwner('room-1', 'owner', { leaving: true });
    expect(db.roomOwnershipTransfer.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({ data: { status: 'CANCELLED' } }));
    expect(db.roomOwnershipTransfer.create.mock.calls[0][0].data).toMatchObject({ recipientId: 'mod1', leaving: true });
    expect(db.roomAuditLog.create).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ action: 'OWNERSHIP_TRANSFER_PROPOSED', targetUserId: 'mod1' }) }));
    expect(db.roomController.upsert).not.toHaveBeenCalled();
  });

  it('closes a room nobody took over, unless its owner is back', async () => {
    db.roomOwnershipTransfer.findMany = vi.fn(async () => [{ id: 'offer-1', studyRoomId: 'room-1', senderId: 'owner' }]);
    db.roomOwnershipTransfer.updateMany.mockResolvedValue({ count: 1 });
    db.studyRoom.findUnique.mockResolvedValue({ id: 'room-1', ownerId: 'owner', cohortId: null, revision: 2, status: 'OPEN' });
    leases = [{ userId: 'owner' }];
    expect(await roomGovernanceService.closeAbandonedRooms()).toBe(0);
    leases = [];
    expect(await roomGovernanceService.closeAbandonedRooms()).toBe(1);
    expect(roomManagementService.transitionLifecycle).toHaveBeenCalledExactlyOnceWith('room-1', { action: 'CLOSE', expectedRevision: 2, requestId: expect.any(String) }, 'owner');
  });
});
