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

describe('roomGovernanceService delegated-role matrix (SR-02..05)', () => {
  const roles: Record<string, { role: any; isOwner: boolean }> = {
    owner: { role: 'OWNER', isOwner: true },
    mod: { role: 'MODERATOR', isOwner: false },
    mod2: { role: 'MODERATOR', isOwner: false },
    host: { role: 'HOST', isOwner: false },
    member: { role: 'PARTICIPANT', isOwner: false },
  };
  const controllerRows: Record<string, string> = { mod: 'MODERATOR', mod2: 'MODERATOR', host: 'HOST' };

  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(prisma.studyRoom.findUnique).mockResolvedValue({ id: 'room-1', ownerId: 'owner', cohortId: null } as any);
    vi.mocked(prisma.user.findUnique).mockResolvedValue({ id: 'x' } as any);
    vi.mocked(studyroomPolicy.resolveUserRoomRole).mockImplementation(async (_room: any, userId: any) => ({
      ...(roles[userId] ?? { role: 'VIEWER', isOwner: false }),
      isPlatformAdmin: false,
      isCohortGovernor: false,
    }));
    vi.mocked((prisma as any).roomController.findUnique).mockImplementation(async ({ where }: any) => {
      const role = controllerRows[where.studyRoomId_userId.userId];
      return role ? { role } : null;
    });
    vi.mocked((prisma as any).roomRestriction.findUnique).mockResolvedValue(null);
  });

  it.each([
    ['owner', 'member', 'HOST', true],
    ['owner', 'member', 'MODERATOR', true],
    ['owner', 'mod', 'HOST', true],
    ['mod', 'member', 'HOST', true],
    ['mod', 'member', 'MODERATOR', false],
    ['mod', 'mod2', 'HOST', false],
    ['host', 'member', 'HOST', false],
    ['member', 'member2', 'HOST', false],
  ])('%s granting %s the %s role -> allowed=%s', async (actor, target, role, allowed) => {
    const run = roomGovernanceService.setController('room-1', target as string, role as any, actor as string);
    if (allowed) {
      await run;
      expect(prisma.roomController.upsert).toHaveBeenCalled();
    } else {
      await expect(run).rejects.toThrow(RoomForbiddenError);
      expect(prisma.roomController.upsert).not.toHaveBeenCalled();
    }
  });

  it.each([
    ['owner', 'mod', true],
    ['owner', 'host', true],
    ['mod', 'host', true],
    ['mod', 'mod2', false],
    ['host', 'member', false],
  ])('%s revoking %s -> allowed=%s', async (actor, target, allowed) => {
    const run = roomGovernanceService.revokeController('room-1', target as string, actor as string);
    if (allowed) await run;
    else await expect(run).rejects.toThrow(RoomForbiddenError);
  });

  it('rejects granting a role to a banned user', async () => {
    vi.mocked((prisma as any).roomRestriction.findUnique).mockResolvedValue({ action: 'BAN', expiresAt: null });
    await expect(roomGovernanceService.setController('room-1', 'member', 'HOST', 'owner')).rejects.toThrow(RoomValidationError);
  });

  it('ban strips the target controller row and cancels transfers addressed to them', async () => {
    vi.mocked(prisma.roomLease.groupBy).mockResolvedValue([] as any);
    (prisma as any).roomAdmission = { deleteMany: vi.fn() };
    await roomGovernanceService.banParticipant('room-1', 'host', 'spam', undefined, 'owner');
    expect((prisma as any).roomAdmission.deleteMany).toHaveBeenCalledWith({ where: { studyRoomId: 'room-1', userId: 'host' } });
    expect(prisma.roomController.deleteMany).toHaveBeenCalledWith({ where: { studyRoomId: 'room-1', userId: 'host' } });
    expect(prisma.roomOwnershipTransfer.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: expect.objectContaining({ recipientId: 'host', status: 'PENDING' }) })
    );
  });

  it('accepting a transfer removes the recipient controller row and keeps former owner as MODERATOR', async () => {
    vi.mocked(prisma.studyRoom.findUnique).mockResolvedValue({ id: 'room-1', ownerId: 'owner', revision: 3 } as any);
    vi.mocked(prisma.roomOwnershipTransfer.findUnique).mockResolvedValue({
      id: 't1', studyRoomId: 'room-1', senderId: 'owner', recipientId: 'mod', status: 'PENDING',
      expectedRevision: 3, expiresAt: new Date(Date.now() + 60_000),
    } as any);
    await roomGovernanceService.acceptOwnershipTransfer('room-1', 't1', 'mod');
    expect(prisma.roomController.deleteMany).toHaveBeenCalledWith({ where: { studyRoomId: 'room-1', userId: 'mod' } });
    expect(prisma.roomController.upsert).toHaveBeenCalledWith(
      expect.objectContaining({ create: expect.objectContaining({ userId: 'owner', role: 'MODERATOR' }) })
    );
  });

  it('controllers list is managers only', async () => {
    await expect(roomGovernanceService.getControllers('room-1', 'member')).rejects.toThrow(RoomForbiddenError);
    vi.mocked(prisma.roomController.findMany).mockResolvedValue([] as any);
    await expect(roomGovernanceService.getControllers('room-1', 'mod')).resolves.toEqual([]);
  });
});

