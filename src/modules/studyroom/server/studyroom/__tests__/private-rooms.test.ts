/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('server-only', () => ({}));
vi.mock('@/src/modules/studyroom/server/studyroom/room-access', async (load) => ({
  ...await load<typeof import('@/src/modules/studyroom/server/studyroom/room-access')>(),
  lockRooms: vi.fn(), lockUser: vi.fn(),
}));

vi.mock('@/src/server/infrastructure/db/postgres/client', () => {
  const prisma: any = {
    user: { findUnique: vi.fn(async ({ where }: any) => ({ id: where.id, email: `${where.id}@example.com`, username: where.id, role: 'EXPLORER' })) },
    studyRoom: { findUnique: vi.fn(), update: vi.fn() },
    cohort: { findUnique: vi.fn() },
    cohortMember: { findUnique: vi.fn() },
    roomController: { findUnique: vi.fn() },
    roomAdmission: { findUnique: vi.fn() },
    roomLease: { findFirst: vi.fn(async () => null), groupBy: vi.fn(async () => []) },
    roomRestriction: { findUnique: vi.fn(async () => null), deleteMany: vi.fn() },
    roomAuditLog: { create: vi.fn() },
    realtimeStream: { upsert: vi.fn(async () => ({ id: 's', generation: 1, eventCounter: 1 })) },
    realtimeEvent: { create: vi.fn() },
    realtimeDelivery: { create: vi.fn() },
  };
  prisma.$transaction = vi.fn(async (cb: any) => cb(prisma));
  return { prisma };
});

import { studyroomPolicy, inviteCodeMatches, type RoomEntity } from '../studyroom.policy';
import { roomInviteService, normalizeListing, generateInviteCode } from '../room-invite.service';
import { prisma } from '@/src/server/infrastructure/db/postgres/client';
import { RoomForbiddenError, RoomValidationError } from '@/src/modules/studyroom/shared/studyroom/contracts';

const db = prisma as any;

const privateRoom: RoomEntity = {
  id: 'room-p', slug: 'secret-den', title: 'Secret', ownerId: 'owner', cohortId: null,
  status: 'OPEN', listing: 'PRIVATE', capacity: 10, revision: 1, inviteCode: 'CODE-123',
};

describe('private room eligibility (SR-09/10)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    db.roomController.findUnique.mockResolvedValue(null);
    db.roomAdmission.findUnique.mockResolvedValue(null);
    db.roomRestriction.findUnique.mockResolvedValue(null);
    db.roomLease.groupBy.mockResolvedValue([]);
  });

  const reason = async (userId: string, inviteCode?: string | null) =>
    (await studyroomPolicy.resolveRoomEligibility(privateRoom, userId, false, prisma as any, { inviteCode })).reason;

  it('lets the owner in without a code', async () => {
    expect(await reason('owner')).toBe('ELIGIBLE');
  });

  it('lets delegated controllers in without a code', async () => {
    db.roomController.findUnique.mockResolvedValue({ role: 'HOST' });
    expect(await reason('host')).toBe('ELIGIBLE');
  });

  it('lets previously admitted users in without a code', async () => {
    db.roomAdmission.findUnique.mockResolvedValue({ studyRoomId: 'room-p', userId: 'friend' });
    expect(await reason('friend')).toBe('ELIGIBLE');
  });

  it('requires an invite from outsiders', async () => {
    expect(await reason('stranger')).toBe('INVITE_REQUIRED');
    expect(await reason('stranger', 'WRONG')).toBe('INVITE_REQUIRED');
    expect(await reason('stranger', 'CODE-123')).toBe('ELIGIBLE');
  });

  it('still blocks banned users holding a valid code', async () => {
    db.roomRestriction.findUnique.mockResolvedValue({ action: 'BAN', expiresAt: null });
    expect(await reason('stranger', 'CODE-123')).toBe('USER_BANNED');
  });

  it('still enforces capacity for invited users', async () => {
    db.roomLease.groupBy.mockResolvedValue(Array.from({ length: 10 }, (_, i) => ({ userId: `u${i}` })));
    expect(await reason('stranger', 'CODE-123')).toBe('ROOM_FULL');
  });

  it('does not apply to unlisted rooms', async () => {
    const r = await studyroomPolicy.resolveRoomEligibility({ ...privateRoom, listing: 'UNLISTED' }, 'stranger', false, prisma as any);
    expect(r.reason).toBe('ELIGIBLE');
  });

  it('compares codes exactly', () => {
    expect(inviteCodeMatches(privateRoom, 'CODE-123')).toBe(true);
    expect(inviteCodeMatches(privateRoom, 'code-123')).toBe(false);
    expect(inviteCodeMatches({ inviteCode: null }, 'CODE-123')).toBe(false);
    expect(inviteCodeMatches(privateRoom, null)).toBe(false);
  });
});

describe('roomInviteService', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    db.studyRoom.findUnique.mockResolvedValue({ ...privateRoom });
    db.roomController.findUnique.mockImplementation(async ({ where }: any) =>
      ({ mod: { role: 'MODERATOR' }, host: { role: 'HOST' } } as any)[where.studyRoomId_userId.userId] ?? null);
    db.roomLease.findFirst.mockResolvedValue(null);
  });

  it('shows the invite link to owner and moderators only', async () => {
    await expect(roomInviteService.getInvite('room-p', 'owner')).resolves.toEqual({
      inviteCode: 'CODE-123', path: '/studyroom/secret-den?invite=CODE-123',
    });
    await expect(roomInviteService.getInvite('room-p', 'mod')).resolves.toMatchObject({ inviteCode: 'CODE-123' });
    await expect(roomInviteService.getInvite('room-p', 'host')).rejects.toThrow(RoomForbiddenError);
    await expect(roomInviteService.getInvite('room-p', 'stranger')).rejects.toThrow(RoomForbiddenError);
  });

  it('rotates to a fresh code, audits and notifies peers', async () => {
    const result = await roomInviteService.rotateInvite('room-p', 'mod');
    expect(result.inviteCode).not.toBe('CODE-123');
    expect(result.inviteCode).toHaveLength(24);
    expect(db.studyRoom.update).toHaveBeenCalledWith({ where: { id: 'room-p' }, data: { inviteCode: result.inviteCode } });
    expect(db.roomAuditLog.create).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ action: 'INVITE_ROTATED' }) }));
    expect(db.realtimeEvent.create).toHaveBeenCalled();
  });

  it('refuses invite links for non-private rooms', async () => {
    db.studyRoom.findUnique.mockResolvedValue({ ...privateRoom, listing: 'LISTED', inviteCode: null });
    await expect(roomInviteService.getInvite('room-p', 'owner')).rejects.toThrow(RoomValidationError);
    await expect(roomInviteService.rotateInvite('room-p', 'owner')).rejects.toThrow(RoomValidationError);
  });

  it('normalizes listing values', () => {
    expect(normalizeListing('private')).toBe('PRIVATE');
    expect(normalizeListing('PUBLIC')).toBe('LISTED');
    expect(() => normalizeListing('SECRET')).toThrow(RoomValidationError);
    expect(generateInviteCode()).toMatch(/^[A-Za-z0-9_-]{24}$/);
  });
});
