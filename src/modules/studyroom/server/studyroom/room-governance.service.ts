import 'server-only';
import type { Prisma } from '@/generated/prisma/client';
import { askedFor, askedRole, roleCan, outranks, roleActionFor, effectiveRoomRole } from '@/src/modules/studyroom/shared/studyroom/permissions';
import { lockRooms, lockUser } from './room-access';
import { isSharedGuestAccount } from '@/src/server/infrastructure/auth/guestAccount';
import { emitRoomChange } from './room-change';
import { firstName, tell } from '@/src/modules/social/server/people';
import { randomUUID } from 'crypto';
import { prisma } from '@/src/server/infrastructure/db/postgres/client';
import { studyroomPolicy, type RoomEntity } from './studyroom.policy';
import { roomManagementService } from './room-management.service';
import {
  type DelegatedRoomRole,
  type RoomControllerDTO,
  type RoomRestrictionDTO,
  type OwnershipTransferDTO,
  type RoomAuditLogResponse,
  type RestrictionAction,
  type TransferStatus,
  type RoomAuditAction,
  STUDY_ROOM_LIMITS,
  RoomNotFoundError,
  RoomForbiddenError,
  RoomConflictError,
  RoomValidationError,
} from '@/src/modules/studyroom/shared/studyroom/contracts';

export const roomGovernanceService = {
  /**
   * Retrieves delegated controllers for a study room.
   */
  async getControllers(roomId: string, actorUserId: string): Promise<RoomControllerDTO[]> {
    const room = await prisma.studyRoom.findUnique({
      where: { id: roomId },
      select: { id: true, ownerId: true, cohortId: true, status: true, capacity: true, revision: true },
    });

    if (!room) {
      throw new RoomNotFoundError();
    }

    const actorRole = await studyroomPolicy.resolveUserRoomRole(room as unknown as RoomEntity, actorUserId);
    if (!roleCan(effectiveRoomRole(actorRole), 'controllers.view')) {
      throw new RoomForbiddenError('Only room owner or moderators can view controllers');
    }

    const controllers = await prisma.roomController.findMany({
      where: { studyRoomId: roomId },
      include: {
        user: { select: { id: true, name: true, username: true, image: true } },
      },
      orderBy: { createdAt: 'asc' },
    });

    return controllers.map((c) => ({
      userId: c.userId,
      name: c.user.name,
      username: c.user.username,
      image: c.user.image,
      role: askedRole(c.role) ?? (c.role as DelegatedRoomRole),
      ...(askedRole(c.role) && { asked: true }),
      assignedByUserId: c.assignedByUserId || '',
      assignedAt: c.createdAt.toISOString(),
    }));
  },

  /**
   * Asks somebody to help as MODERATOR or HOST. It counts once they say yes, which they do by setting it for themselves.
   * Somebody who helps already gets the other role at once.
   */
  async setController(
    roomId: string,
    targetUserId: string,
    role: DelegatedRoomRole,
    actorUserId: string
  ): Promise<void> {
    const room = await prisma.studyRoom.findUnique({
      where: { id: roomId },
    });

    if (!room) {
      throw new RoomNotFoundError();
    }

    if (targetUserId === room.ownerId) {
      throw new RoomValidationError('Cannot assign delegated controller role to room owner');
    }

    if (targetUserId === actorUserId) return acceptHelp(roomId, actorUserId);

    await assertCanChangeDelegatedRole(prisma, room as unknown as RoomEntity, actorUserId, targetUserId, role);

    if (!['MODERATOR', 'HOST'].includes(role)) {
      throw new RoomValidationError('Delegated role must be MODERATOR or HOST');
    }

    // Validate target user exists and satisfies room scope
    const targetUser = await prisma.user.findUnique({
      where: { id: targetUserId },
      select: { id: true },
    });
    if (!targetUser) {
      throw new RoomValidationError('Target user not found');
    }

    if (room.cohortId) {
      const membership = await prisma.cohortMember.findUnique({
        where: { cohortId_userId: { cohortId: room.cohortId, userId: targetUserId } },
      });
      if (!membership) {
        throw new RoomValidationError('Target user is not enrolled in the cohort');
      }
    }

    await prisma.$transaction(async (tx) => {
      await lockRooms(tx,[roomId]);
      const locked = await tx.studyRoom.findUniqueOrThrow({where:{id:roomId}});
      if (locked.ownerId !== room.ownerId) throw new RoomConflictError();
      await assertCanChangeDelegatedRole(tx, locked as unknown as RoomEntity, actorUserId, targetUserId, role);
      await assertTargetNotRestricted(tx, roomId, targetUserId);
      await emitRoomChange(tx,roomId,'room.governance.changed',{roomId});
      const held = await tx.roomController.findUnique({ where: { studyRoomId_userId: { studyRoomId: roomId, userId: targetUserId } }, select: { role: true } });
      const helps = held?.role === 'HOST' || held?.role === 'MODERATOR';
      const next = helps ? role : askedFor(role);
      await tx.roomController.upsert({
        where: {
          studyRoomId_userId: {
            studyRoomId: roomId,
            userId: targetUserId,
          },
        },
        create: {
          studyRoomId: roomId,
          userId: targetUserId,
          role: next,
          assignedByUserId: actorUserId,
        },
        update: {
          role: next,
          assignedByUserId: actorUserId,
          updatedAt: new Date(),
        },
      });

      await tx.roomAuditLog.create({
        data: {
          studyRoomId: roomId,
          actorId: actorUserId,
          action: helps ? 'CONTROLLER_ASSIGNED' : 'CONTROLLER_ASKED',
          targetUserId,
          details: { role },
        },
      });
    });
  },

  /**
   * Revokes a delegated role. Everybody may give up their own, or say no to one they were asked to take.
   */
  async revokeController(roomId: string, targetUserId: string, actorUserId: string): Promise<void> {
    const room = await prisma.studyRoom.findUnique({
      where: { id: roomId },
    });

    if (!room) {
      throw new RoomNotFoundError();
    }

    const assertMay = async (db: Prisma.TransactionClient, current: RoomEntity) => {
      if (actorUserId !== targetUserId) return assertCanChangeDelegatedRole(db, current, actorUserId, targetUserId, null);
      const own = await db.roomController.findUnique({ where: { studyRoomId_userId: { studyRoomId: roomId, userId: actorUserId } }, select: { role: true } });
      if (!own) throw new RoomValidationError('You have no role to give up here.');
    };
    await assertMay(prisma, room as unknown as RoomEntity);

    await prisma.$transaction(async (tx) => {
      await lockRooms(tx,[roomId]);
      const locked = await tx.studyRoom.findUniqueOrThrow({where:{id:roomId}});
      if (locked.ownerId !== room.ownerId) throw new RoomConflictError();
      await assertMay(tx, locked as unknown as RoomEntity);
      await emitRoomChange(tx,roomId,'room.governance.changed',{roomId});
      await tx.roomController.deleteMany({
        where: {
          studyRoomId: roomId,
          userId: targetUserId,
        },
      });

      await tx.roomAuditLog.create({
        data: {
          studyRoomId: roomId,
          actorId: actorUserId,
          action: 'CONTROLLER_REVOKED',
          targetUserId,
        },
      });
    });
  },

  /**
   * Removes a participant with a 2-minute rejoin cooldown. Owner or Moderator.
   */
  async removeParticipant(
    roomId: string,
    targetUserId: string,
    reason: string | undefined,
    actorUserId: string
  ): Promise<void> {
    const room = await prisma.studyRoom.findUnique({
      where: { id: roomId },
    });

    if (!room) {
      throw new RoomNotFoundError();
    }

    const actorRoleRes = await studyroomPolicy.resolveUserRoomRole(room as unknown as RoomEntity, actorUserId);
    const targetRoleRes = await studyroomPolicy.resolveUserRoomRole(room as unknown as RoomEntity, targetUserId);

    studyroomPolicy.assertTargetHierarchy(effectiveRoomRole(actorRoleRes), effectiveRoomRole(targetRoleRes));

    const now = new Date();
    const cooldownExpiresAt = new Date(now.getTime() + STUDY_ROOM_LIMITS.KICK_COOLDOWN_MS);

    await prisma.$transaction(async (tx) => {
      await lockUser(tx,targetUserId);
      await lockRooms(tx,[roomId]);
      const currentRoom = await tx.studyRoom.findUniqueOrThrow({where:{id:roomId}});
      const currentActor = await studyroomPolicy.resolveUserRoomRole(currentRoom,actorUserId,undefined,tx);
      const currentTarget = await studyroomPolicy.resolveUserRoomRole(currentRoom,targetUserId,undefined,tx);
      studyroomPolicy.assertTargetHierarchy(effectiveRoomRole(currentActor), effectiveRoomRole(currentTarget));
      // 1. Invalidate active leases and participant presence
      await tx.roomLease.deleteMany({
        where: { studyRoomId: roomId, userId: targetUserId },
      });
      await tx.roomParticipant.deleteMany({
        where: { studyRoomId: roomId, userId: targetUserId },
      });
      // Kick and ban revoke private-room admission (SR-11)
      await tx.roomAdmission?.deleteMany({ where: { studyRoomId: roomId, userId: targetUserId } });

      // An unanswered request to help is an invitation too
      await tx.roomController.deleteMany({ where: { studyRoomId: roomId, userId: targetUserId, role: { in: [askedFor('HOST'), askedFor('MODERATOR')] } } });

      // 2. Set cooldown restriction. A ban is longer than that and stays
      const before = await tx.roomRestriction.findUnique({ where: { studyRoomId_userId: { studyRoomId: roomId, userId: targetUserId } } });
      const banned = before?.action === 'BAN' && (!before.expiresAt || before.expiresAt > now);
      if (!banned) await tx.roomRestriction.upsert({
        where: {
          studyRoomId_userId: {
            studyRoomId: roomId,
            userId: targetUserId,
          },
        },
        create: {
          studyRoomId: roomId,
          userId: targetUserId,
          action: 'REMOVE',
          reason: reason?.trim() || null,
          issuedByUserId: actorUserId,
          expiresAt: cooldownExpiresAt,
        },
        update: {
          action: 'REMOVE',
          reason: reason?.trim() || null,
          issuedByUserId: actorUserId,
          expiresAt: cooldownExpiresAt,
          updatedAt: now,
        },
      });

      // 3. Recalculate online count
      const activeUsers = await tx.roomLease.groupBy({
        by: ['userId'],
        where: {
          studyRoomId: roomId,
          expiresAt: { gt: now },
        },
      });
      await tx.studyRoom.update({
        where: { id: roomId },
        data: { onlineCount: activeUsers.length },
      });

      // 4. Audit Log
      await tx.roomAuditLog.create({
        data: {
          studyRoomId: roomId,
          actorId: actorUserId,
          action: 'PARTICIPANT_REMOVED',
          targetUserId,
          details: { reason, cooldownMinutes: 2 },
        },
      });

      // 5. Emit outbox event
      if (tx.realtimeStream?.findUnique && tx.realtimeEvent?.create && tx.realtimeDelivery?.create) {
        let stream = await tx.realtimeStream.findUnique({
          where: { studyRoomId: roomId },
        });
        if (stream) {
          if (tx.realtimeStream?.update) {
            stream = await tx.realtimeStream.update({
              where: { id: stream.id },
              data: { eventCounter: { increment: 1 } },
            });
          }
          const leftEventId = randomUUID();
          await tx.realtimeEvent.create({
            data: {
              streamId: stream.id,
              sequence: stream.eventCounter,
              id: leftEventId, // RealtimeDelivery.eventId references RealtimeEvent.id
              eventId: leftEventId,
              schemaVersion: 1,
              type: 'room.participant.left',
              generation: stream.generation,
              entityId: targetUserId,
              payload: {
                userId: targetUserId,
                roomId,
                reason: 'KICKED',
                onlineCount: activeUsers.length,
                occurredAt: now.toISOString(),
              },
            },
          });
          await tx.realtimeDelivery.create({
            data: {
              eventId: leftEventId,
              destination: `room:${roomId}:g${stream.generation}`,
              status: 'PENDING',
            },
          });
        }
      }
    });
  },

  /**
   * Bans a user from a room with optional duration. Owner or Moderator.
   */
  async banParticipant(
    roomId: string,
    targetUserId: string,
    reason: string | undefined,
    durationMinutes: number | undefined,
    actorUserId: string
  ): Promise<void> {
    const room = await prisma.studyRoom.findUnique({
      where: { id: roomId },
    });

    if (!room) {
      throw new RoomNotFoundError();
    }

    const actorRoleRes = await studyroomPolicy.resolveUserRoomRole(room as unknown as RoomEntity, actorUserId);
    const targetRoleRes = await studyroomPolicy.resolveUserRoomRole(room as unknown as RoomEntity, targetUserId);

    studyroomPolicy.assertTargetHierarchy(effectiveRoomRole(actorRoleRes), effectiveRoomRole(targetRoleRes));

    const now = new Date();
    const expiresAt = durationMinutes ? new Date(now.getTime() + durationMinutes * 60 * 1000) : null;

    await prisma.$transaction(async (tx) => {
      await lockUser(tx,targetUserId);
      await lockRooms(tx,[roomId]);
      const currentRoom = await tx.studyRoom.findUniqueOrThrow({where:{id:roomId}});
      const currentActor = await studyroomPolicy.resolveUserRoomRole(currentRoom,actorUserId,undefined,tx);
      const currentTarget = await studyroomPolicy.resolveUserRoomRole(currentRoom,targetUserId,undefined,tx);
      studyroomPolicy.assertTargetHierarchy(effectiveRoomRole(currentActor), effectiveRoomRole(currentTarget));
      // 1. Invalidate leases and presence
      await tx.roomLease.deleteMany({
        where: { studyRoomId: roomId, userId: targetUserId },
      });
      await tx.roomParticipant.deleteMany({
        where: { studyRoomId: roomId, userId: targetUserId },
      });
      // Kick and ban revoke private-room admission (SR-11)
      await tx.roomAdmission?.deleteMany({ where: { studyRoomId: roomId, userId: targetUserId } });

      // 2. Upsert ban restriction
      await tx.roomRestriction.upsert({
        where: {
          studyRoomId_userId: {
            studyRoomId: roomId,
            userId: targetUserId,
          },
        },
        create: {
          studyRoomId: roomId,
          userId: targetUserId,
          action: 'BAN',
          reason: reason?.trim() || null,
          issuedByUserId: actorUserId,
          expiresAt,
        },
        update: {
          action: 'BAN',
          reason: reason?.trim() || null,
          issuedByUserId: actorUserId,
          expiresAt,
          updatedAt: now,
        },
      });

      // 2b. A ban strips delegated authority and voids any ownership offer to the target (SR-04)
      await tx.roomController.deleteMany({ where: { studyRoomId: roomId, userId: targetUserId } });
      await tx.roomOwnershipTransfer.updateMany({
        where: { studyRoomId: roomId, recipientId: targetUserId, status: 'PENDING' },
        data: { status: 'CANCELLED' },
      });

      // 3. Recalculate online count
      const activeUsers = await tx.roomLease.groupBy({
        by: ['userId'],
        where: {
          studyRoomId: roomId,
          expiresAt: { gt: now },
        },
      });
      await tx.studyRoom.update({
        where: { id: roomId },
        data: { onlineCount: activeUsers.length },
      });

      // 4. Audit Log
      await tx.roomAuditLog.create({
        data: {
          studyRoomId: roomId,
          actorId: actorUserId,
          action: 'PARTICIPANT_BANNED',
          targetUserId,
          details: { reason, durationMinutes: durationMinutes || 'indefinite' },
        },
      });

      // 5. Emit outbox event
      if (tx.realtimeStream?.findUnique && tx.realtimeEvent?.create && tx.realtimeDelivery?.create) {
        let stream = await tx.realtimeStream.findUnique({
          where: { studyRoomId: roomId },
        });
        if (stream) {
          if (tx.realtimeStream?.update) {
            stream = await tx.realtimeStream.update({
              where: { id: stream.id },
              data: { eventCounter: { increment: 1 } },
            });
          }
          const leftEventId = randomUUID();
          await tx.realtimeEvent.create({
            data: {
              streamId: stream.id,
              sequence: stream.eventCounter,
              id: leftEventId, // RealtimeDelivery.eventId references RealtimeEvent.id
              eventId: leftEventId,
              schemaVersion: 1,
              type: 'room.participant.left',
              generation: stream.generation,
              entityId: targetUserId,
              payload: {
                userId: targetUserId,
                roomId,
                reason: 'BANNED',
                onlineCount: activeUsers.length,
                occurredAt: now.toISOString(),
              },
            },
          });
          await tx.realtimeDelivery.create({
            data: {
              eventId: leftEventId,
              destination: `room:${roomId}:g${stream.generation}`,
              status: 'PENDING',
            },
          });
        }
      }
    });
  },

  /**
   * Unbans a user from a room. Owner or Moderator.
   */
  async unbanParticipant(roomId: string, targetUserId: string, actorUserId: string): Promise<void> {
    const room = await prisma.studyRoom.findUnique({
      where: { id: roomId },
    });

    if (!room) {
      throw new RoomNotFoundError();
    }

    const actorRoleRes = await studyroomPolicy.resolveUserRoomRole(room as unknown as RoomEntity, actorUserId);
    if (!actorRoleRes.isOwner && !actorRoleRes.isPlatformAdmin && actorRoleRes.role !== 'MODERATOR') {
      throw new RoomForbiddenError('Only owner or moderator can unban users');
    }

    await prisma.$transaction(async (tx) => {
      await tx.roomRestriction.deleteMany({
        where: {
          studyRoomId: roomId,
          userId: targetUserId,
        },
      });

      await tx.roomAuditLog.create({
        data: {
          studyRoomId: roomId,
          actorId: actorUserId,
          action: 'PARTICIPANT_UNBANNED',
          targetUserId,
        },
      });
    });
  },

  /**
   * Retrieves room restrictions. Owner or Moderator.
   */
  async getRestrictions(roomId: string, actorUserId: string): Promise<RoomRestrictionDTO[]> {
    const room = await prisma.studyRoom.findUnique({
      where: { id: roomId },
    });

    if (!room) {
      throw new RoomNotFoundError();
    }

    const actorRoleRes = await studyroomPolicy.resolveUserRoomRole(room as unknown as RoomEntity, actorUserId);
    if (!actorRoleRes.isOwner && !actorRoleRes.isPlatformAdmin && actorRoleRes.role !== 'MODERATOR') {
      throw new RoomForbiddenError('Only owner or moderator can view room restrictions');
    }

    const restrictions = await prisma.roomRestriction.findMany({
      where: { studyRoomId: roomId },
      include: {
        user: { select: { id: true, name: true, username: true } },
      },
      orderBy: { createdAt: 'desc' },
    });

    return restrictions.map((r) => ({
      id: r.id,
      studyRoomId: r.studyRoomId,
      userId: r.userId,
      userName: r.user.name || r.user.username || 'User',
      action: r.action as RestrictionAction,
      reason: r.reason,
      issuedByUserId: r.issuedByUserId || '',
      expiresAt: r.expiresAt?.toISOString() || null,
      createdAt: r.createdAt.toISOString(),
    }));
  },

  /**
   * Initiates an ownership transfer proposal. Owner only.
   */
  async proposeOwnershipTransfer(
    roomId: string,
    recipientUserId: string,
    expectedRevision: number,
    actorUserId: string
  ): Promise<OwnershipTransferDTO> {
    const room = await prisma.studyRoom.findUnique({
      where: { id: roomId },
    });

    if (!room) {
      throw new RoomNotFoundError();
    }

    // Strictly durable owner only
    if (room.ownerId !== actorUserId) {
      throw new RoomForbiddenError('Only the durable room owner can propose an ownership transfer');
    }

    if (room.revision !== expectedRevision) {
      throw new RoomConflictError();
    }

    if (recipientUserId === actorUserId) {
      throw new RoomValidationError('Cannot transfer ownership to yourself');
    }

    // Verify recipient user eligibility
    const recipient = await prisma.user.findUnique({
      where: { id: recipientUserId },
      select: { id: true, name: true, username: true },
    });
    if (!recipient) {
      throw new RoomValidationError('Recipient user not found');
    }

    if (room.cohortId) {
      const membership = await prisma.cohortMember.findUnique({
        where: { cohortId_userId: { cohortId: room.cohortId, userId: recipientUserId } },
      });
      if (!membership) {
        throw new RoomValidationError('Recipient must be enrolled in the cohort');
      }
    }

    const now = new Date();
    const expiresAt = new Date(now.getTime() + STUDY_ROOM_LIMITS.TRANSFER_EXPIRY_MS);

    const transfer = await prisma.$transaction(async (tx) => {
      await lockRooms(tx,[roomId]);
      const locked = await tx.studyRoom.findUniqueOrThrow({where:{id:roomId}});
      if (locked.ownerId !== actorUserId || locked.revision !== expectedRevision) throw new RoomConflictError();
      await emitRoomChange(tx,roomId,'room.governance.changed',{roomId});
      // Cancel any prior pending transfer for this room
      await tx.roomOwnershipTransfer.updateMany({
        where: {
          studyRoomId: roomId,
          status: { in: ['PENDING', 'DECLINED'] },
        },
        data: {
          status: 'CANCELLED',
        },
      });

      const created = await tx.roomOwnershipTransfer.create({
        data: {
          studyRoomId: roomId,
          senderId: actorUserId,
          recipientId: recipientUserId,
          status: 'PENDING',
          expectedRevision,
          expiresAt,
        },
      });

      await tx.roomAuditLog.create({
        data: {
          studyRoomId: roomId,
          actorId: actorUserId,
          action: 'OWNERSHIP_TRANSFER_PROPOSED',
          targetUserId: recipientUserId,
          details: { transferId: created.id, expiresAt: expiresAt.toISOString() },
        },
      });

      return created;
    });

    return {
      id: transfer.id,
      studyRoomId: transfer.studyRoomId,
      senderId: transfer.senderId,
      recipientId: transfer.recipientId,
      recipientName: recipient.name || recipient.username || 'User',
      status: transfer.status as TransferStatus,
      expectedRevision: transfer.expectedRevision,
      expiresAt: transfer.expiresAt.toISOString(),
      createdAt: transfer.createdAt.toISOString(),
    };
  },

  /**
   * Accepts an ownership transfer proposal. Recipient only.
   */
  async acceptOwnershipTransfer(
    roomId: string,
    transferId: string,
    recipientUserId: string
  ): Promise<void> {
    const room = await prisma.studyRoom.findUnique({
      where: { id: roomId },
    });

    if (!room) {
      throw new RoomNotFoundError();
    }

    const transfer = await prisma.roomOwnershipTransfer.findUnique({
      where: { id: transferId },
    });

    if (!transfer || transfer.studyRoomId !== roomId) {
      throw new RoomValidationError('Transfer proposal not found');
    }

    if (transfer.recipientId !== recipientUserId) {
      throw new RoomForbiddenError('Only the designated recipient can accept this transfer');
    }

    if (transfer.status !== 'PENDING') {
      throw new RoomValidationError(`Transfer proposal is ${transfer.status}`);
    }

    const now = new Date();
    if (transfer.expiresAt <= now) {
      await prisma.roomOwnershipTransfer.updateMany({
        where: { id: transferId, status: 'PENDING' },
        data: { status: 'EXPIRED' },
      });
      throw new RoomConflictError('Transfer proposal has expired');
    }

    if (room.revision !== transfer.expectedRevision) {
      throw new RoomConflictError('Room revision changed since transfer was proposed');
    }

    // Re-verify recipient eligibility
    if (room.cohortId) {
      const membership = await prisma.cohortMember.findUnique({
        where: { cohortId_userId: { cohortId: room.cohortId, userId: recipientUserId } },
      });
      if (!membership) {
        throw new RoomForbiddenError('Recipient is no longer enrolled in the cohort');
      }
    }

    await prisma.$transaction(async (tx) => {
      await lockRooms(tx,[roomId]);
      const locked = await tx.studyRoom.findUniqueOrThrow({where:{id:roomId}});
      const pending = await tx.roomOwnershipTransfer.findUnique({where:{id:transferId}});
      if (locked.ownerId !== transfer.senderId || locked.revision !== transfer.expectedRevision || pending?.status !== 'PENDING' || pending.expiresAt <= new Date()) throw new RoomConflictError();
      await emitRoomChange(tx,roomId,'room.governance.changed',{roomId});
      // 1. Swap owner and increment revision
      await tx.studyRoom.update({
        where: { id: roomId },
        data: {
          ownerId: recipientUserId,
          revision: { increment: 1 },
        },
      });

      // 1b. New owner needs no delegated row; former owner keeps authority as MODERATOR (SR-05)
      await reassignOwnerRoles(tx, roomId, transfer.senderId, recipientUserId, recipientUserId, !transfer.leaving);

      // 2. Mark transfer ACCEPTED
      await tx.roomOwnershipTransfer.update({
        where: { id: transferId },
        data: {
          status: 'ACCEPTED',
          updatedAt: now,
        },
      });

      // 3. Audit Log
      await tx.roomAuditLog.create({
        data: {
          studyRoomId: roomId,
          actorId: recipientUserId,
          action: 'OWNERSHIP_TRANSFER_ACCEPTED',
          details: { previousOwnerId: room.ownerId, newOwnerId: recipientUserId },
        },
      });
    });
  },

  /**
   * Offers the room to a successor (SR-07/08). The owner stays the owner until they accept.
   * Successor: explicit `successorUserId`, else auto-pick (moderator → host → longest-present live participant).
   * An owner who is `leaving` keeps no role once it is accepted, and nobody accepting closes the room.
   */
  async stepDownAsOwner(
    roomId: string,
    actorUserId: string,
    options: { successorUserId?: string | null; leaving?: boolean } = {}
  ): Promise<{ offeredTo: string }> {
    return prisma.$transaction(async (tx) => {
      await lockRooms(tx, [roomId]);
      const room = await tx.studyRoom.findUnique({ where: { id: roomId } });
      if (!room) throw new RoomNotFoundError();
      if (room.ownerId !== actorUserId) {
        throw new RoomForbiddenError('Only the durable room owner can step down');
      }

      const successorId = options.successorUserId
        ? await assertEligibleSuccessor(tx, room, options.successorUserId, actorUserId)
        : await pickSuccessor(tx, room, actorUserId);
      if (!successorId) {
        throw new RoomConflictError('No eligible successor is available. Close the room instead.');
      }

      await tx.roomOwnershipTransfer.updateMany({
        where: { studyRoomId: roomId, status: { in: ['PENDING', 'DECLINED'] } },
        data: { status: 'CANCELLED' },
      });
      const offer = await tx.roomOwnershipTransfer.create({
        data: {
          studyRoomId: roomId, senderId: actorUserId, recipientId: successorId, expectedRevision: room.revision,
          leaving: options.leaving === true, expiresAt: new Date(Date.now() + STUDY_ROOM_LIMITS.TRANSFER_EXPIRY_MS),
        },
      });
      await tx.roomAuditLog.create({
        data: {
          studyRoomId: roomId,
          actorId: actorUserId,
          action: 'OWNERSHIP_TRANSFER_PROPOSED',
          targetUserId: successorId,
          details: { transferId: offer.id, leaving: offer.leaving, selection: options.successorUserId ? 'EXPLICIT' : 'AUTO' },
        },
      });
      await emitRoomChange(tx, roomId, 'room.governance.changed', { roomId });
      return { offeredTo: successorId };
    });
  },

  /** Rooms whose owner left and whose offer nobody accepted in time. An owner who came back keeps theirs. */
  async closeAbandonedRooms(now = new Date()): Promise<number> {
    const offers = await prisma.roomOwnershipTransfer.findMany({
      where: { status: { in: ['PENDING', 'DECLINED'] }, leaving: true, expiresAt: { lte: now } },
      select: { id: true, studyRoomId: true, senderId: true },
    });
    let closed = 0;
    for (const offer of offers) {
      const { room, back } = await prisma.$transaction(async (tx) => {
        await lockRooms(tx, [offer.studyRoomId]);
        const { count } = await tx.roomOwnershipTransfer.updateMany({ where: { id: offer.id, status: { in: ['PENDING', 'DECLINED'] } }, data: { status: 'EXPIRED' } });
        return {
          room: count ? await tx.studyRoom.findUnique({ where: { id: offer.studyRoomId } }) : null,
          back: await tx.roomLease.findFirst({ where: { studyRoomId: offer.studyRoomId, userId: offer.senderId, expiresAt: { gt: now } } }),
        };
      });
      if (!room || back || room.ownerId !== offer.senderId || room.status !== 'OPEN') continue;
      await roomManagementService.transitionLifecycle(room.id, { action: 'CLOSE', expectedRevision: room.revision, requestId: offer.id }, offer.senderId);
      closed += 1;
    }
    return closed;
  },

  /**
   * Withdraws an offer, or says no to it. The owner hears about a no.
   */
  async cancelOwnershipTransfer(
    roomId: string,
    transferId: string,
    actorUserId: string
  ): Promise<void> {
    const transfer = await prisma.roomOwnershipTransfer.findUnique({
      where: { id: transferId },
      include: { room: true },
    });

    if (!transfer || transfer.studyRoomId !== roomId) {
      throw new RoomValidationError('Transfer proposal not found');
    }

    const isAuthorized =
      transfer.senderId === actorUserId ||
      transfer.recipientId === actorUserId ||
      transfer.room.ownerId === actorUserId;

    if (!isAuthorized) {
      throw new RoomForbiddenError('Unauthorized to cancel this transfer proposal');
    }

    if (transfer.status !== 'PENDING') {
      throw new RoomValidationError(`Cannot cancel transfer with status ${transfer.status}`);
    }

    await prisma.$transaction(async (tx) => {
      await lockRooms(tx,[roomId]);
      const locked = await tx.studyRoom.findUniqueOrThrow({where:{id:roomId}});
      const pending = await tx.roomOwnershipTransfer.findUnique({where:{id:transferId}});
      if (pending?.status !== 'PENDING' || ![pending.senderId,pending.recipientId,locked.ownerId].includes(actorUserId)) throw new RoomConflictError();
      await emitRoomChange(tx,roomId,'room.governance.changed',{roomId});
      await tx.roomOwnershipTransfer.update({
        where: { id: transferId },
        // A room whose owner has left still closes when nobody takes it (closeAbandonedRooms).
        data: { status: pending.leaving && pending.recipientId === actorUserId ? 'DECLINED' : 'CANCELLED' },
      });

      await tx.roomAuditLog.create({
        data: {
          studyRoomId: roomId,
          actorId: actorUserId,
          action: 'OWNERSHIP_TRANSFER_CANCELLED',
          details: { transferId },
        },
      });
    });
    if (transfer.recipientId === actorUserId) {
      const me = await prisma.user.findUnique({ where: { id: actorUserId }, select: { name: true, username: true } });
      await tell(transfer.senderId, {
        type: 'room_declined', actorId: actorUserId, title: `${firstName(me ?? { name: null, username: null })} said no to your room`,
        body: transfer.leaving ? `“${transfer.room.title}” closes soon unless you come back or offer it to somebody else.` : `“${transfer.room.title}” stays yours.`,
        ref: `/studyroom/${encodeURIComponent(transfer.room.slug ?? roomId)}`,
      });
    }
  },

  /**
   * What was changed in the room, page by page. Owner or Moderator. Who came and when is nobody's business and is left out.
   */
  async getAuditLogs(
    roomId: string,
    actorUserId: string,
    cursor?: string,
    limit = 50
  ): Promise<RoomAuditLogResponse> {
    const room = await prisma.studyRoom.findUnique({
      where: { id: roomId },
    });

    if (!room) {
      throw new RoomNotFoundError();
    }

    const roleRes = await studyroomPolicy.resolveUserRoomRole(room as unknown as RoomEntity, actorUserId);
    if (!roleRes.isOwner && !roleRes.isPlatformAdmin && roleRes.role !== 'MODERATOR') {
      throw new RoomForbiddenError('Only room owner or moderator can view audit logs');
    }

    const safeLimit = Math.min(Math.max(limit, 1), 100);

    const logs = await prisma.roomAuditLog.findMany({
      where: { studyRoomId: roomId, action: { notIn: ['ROOM_JOIN', 'ROOM_SWITCH'] } },
      take: safeLimit + 1,
      skip: cursor ? 1 : 0,
      cursor: cursor ? { id: cursor } : undefined,
      orderBy: { createdAt: 'desc' },
      include: {
        actor: { select: { id: true, name: true, username: true } },
        targetUser: { select: { id: true, name: true, username: true } },
      },
    });

    let nextCursor: string | null = null;
    if (logs.length > safeLimit) {
      const nextItem = logs.pop();
      nextCursor = nextItem?.id || null;
    }

    return {
      entries: logs.map((l) => ({
        id: l.id,
        action: l.action as RoomAuditAction,
        actorId: l.actorId || '',
        actorName: l.actor?.name || l.actor?.username || null,
        targetUserId: l.targetUserId,
        targetUserName: l.targetUser?.name || l.targetUser?.username || null,
        clientRequestId: l.clientRequestId,
        details: (l.details as Record<string, unknown>) || null,
        createdAt: l.createdAt.toISOString(),
      })),
      nextCursor,
    };
  },
};


/**
 * Grant (role) or revoke (role = null) a delegated role. Rules (see shared permissions matrix):
 * HOST is managed by owner + moderators; MODERATOR only by the owner; nobody targets an equal or higher rank.
 */
async function assertCanChangeDelegatedRole(
  db: Prisma.TransactionClient,
  room: RoomEntity,
  actorUserId: string,
  targetUserId: string,
  role: DelegatedRoomRole | null
): Promise<void> {
  if (role !== null && role !== 'HOST' && role !== 'MODERATOR') {
    throw new RoomValidationError('Delegated role must be MODERATOR or HOST');
  }
  if (actorUserId === targetUserId) {
    throw new RoomForbiddenError('You cannot change your own room role');
  }
  const actor = effectiveRoomRole(
    await studyroomPolicy.resolveUserRoomRole(room, actorUserId, undefined, db)
  );
  const current = await db.roomController.findUnique({
    where: { studyRoomId_userId: { studyRoomId: room.id, userId: targetUserId } },
    select: { role: true },
  });
  const currentRole: DelegatedRoomRole | null =
    current?.role === 'MODERATOR' || current?.role === 'HOST' ? current.role : askedRole(current?.role);
  if (!roleCan(actor, 'role.assignHost')) {
    throw new RoomForbiddenError(`A ${actor} cannot manage room roles`);
  }
  for (const affected of [role, currentRole]) {
    if (affected && !roleCan(actor, roleActionFor(affected))) {
      throw new RoomForbiddenError(`A ${actor} cannot grant or revoke the ${affected} role`);
    }
  }
  if (currentRole && !outranks(actor, currentRole)) {
    throw new RoomForbiddenError(`A ${actor} cannot change the role of a ${currentRole}`);
  }
}

/** The yes of somebody who was asked to help. */
async function acceptHelp(roomId: string, userId: string): Promise<void> {
  await prisma.$transaction(async (tx) => {
    await lockRooms(tx, [roomId]);
    const key = { studyRoomId_userId: { studyRoomId: roomId, userId } };
    const role = askedRole((await tx.roomController.findUnique({ where: key, select: { role: true } }))?.role);
    if (!role) throw new RoomForbiddenError('You cannot change your own room role');
    await tx.roomController.update({ where: key, data: { role } });
    await tx.roomAuditLog.create({ data: { studyRoomId: roomId, actorId: userId, action: 'CONTROLLER_ASSIGNED', targetUserId: userId, details: { role } } });
    await emitRoomChange(tx, roomId, 'room.governance.changed', { roomId });
  });
}

/** Banned or cooling-down users cannot receive delegated authority (SR-03). */
async function assertTargetNotRestricted(db: Prisma.TransactionClient, roomId: string, userId: string): Promise<void> {
  const restriction = await db.roomRestriction.findUnique({
    where: { studyRoomId_userId: { studyRoomId: roomId, userId } },
  });
  if (restriction && (!restriction.expiresAt || restriction.expiresAt > new Date())) {
    throw new RoomValidationError('Target user is currently restricted from this room');
  }
}

/** After an ownership change: drop the new owner's delegated row, keep the former owner as MODERATOR. */
async function reassignOwnerRoles(
  db: Prisma.TransactionClient,
  roomId: string,
  formerOwnerId: string,
  newOwnerId: string,
  actorUserId: string,
  keepFormerOwnerAsModerator = true
): Promise<void> {
  await db.roomController.deleteMany({ where: { studyRoomId: roomId, userId: newOwnerId } });
  if (!keepFormerOwnerAsModerator) {
    await db.roomController.deleteMany({ where: { studyRoomId: roomId, userId: formerOwnerId } });
    return;
  }
  await db.roomController.upsert({
    where: { studyRoomId_userId: { studyRoomId: roomId, userId: formerOwnerId } },
    create: { studyRoomId: roomId, userId: formerOwnerId, role: 'MODERATOR', assignedByUserId: actorUserId },
    update: { role: 'MODERATOR', assignedByUserId: actorUserId, updatedAt: new Date() },
  });
}

type SuccessionRoom = { id: string; cohortId: string | null };

async function isEligibleSuccessor(db: Prisma.TransactionClient, room: SuccessionRoom, userId: string, ownerId: string): Promise<boolean> {
  const user = await db.user.findUnique({ where: { id: userId }, select: { id: true, email: true, username: true } });
  if (!user || isSharedGuestAccount(user)) return false;
  const blocked = await db.userBlock.findFirst({
    where: { OR: [{ blockerId: ownerId, blockedId: userId }, { blockerId: userId, blockedId: ownerId }] },
  });
  if (blocked) return false;
  const restriction = await db.roomRestriction.findUnique({
    where: { studyRoomId_userId: { studyRoomId: room.id, userId } },
  });
  if (restriction?.action === 'BAN' && (!restriction.expiresAt || restriction.expiresAt > new Date())) return false;
  if (room.cohortId) {
    const membership = await db.cohortMember.findUnique({
      where: { cohortId_userId: { cohortId: room.cohortId, userId } },
    });
    if (!membership) return false;
  }
  return true;
}

async function assertEligibleSuccessor(
  db: Prisma.TransactionClient,
  room: SuccessionRoom,
  successorId: string,
  actorUserId: string
): Promise<string> {
  if (successorId === actorUserId) throw new RoomValidationError('Choose someone else as the new owner');
  const belongs =
    (await db.roomController.findFirst({ where: { studyRoomId: room.id, userId: successorId, role: { in: ['HOST', 'MODERATOR'] } } })) ??
    (await db.roomLease.findFirst({ where: { studyRoomId: room.id, userId: successorId, expiresAt: { gt: new Date() } } }));
  if (!belongs || !(await isEligibleSuccessor(db, room, successorId, actorUserId))) {
    throw new RoomValidationError('That user cannot become the owner of this room');
  }
  return successorId;
}

/** Moderators (oldest first), then hosts, then live participants by join time. */
export async function pickSuccessor(
  db: Prisma.TransactionClient,
  room: SuccessionRoom,
  excludeUserId: string
): Promise<string | null> {
  const controllers = await db.roomController.findMany({
    where: { studyRoomId: room.id, userId: { not: excludeUserId } },
    orderBy: { createdAt: 'asc' },
    select: { userId: true, role: true },
  });
  const ordered = [
    ...controllers.filter((c) => c.role === 'MODERATOR'),
    ...controllers.filter((c) => c.role === 'HOST'),
  ].map((c) => c.userId);

  const liveLeases = await db.roomLease.findMany({
    where: { studyRoomId: room.id, expiresAt: { gt: new Date() }, userId: { not: excludeUserId } },
    select: { userId: true },
  });
  const live = liveLeases.length
    ? await db.roomParticipant.findMany({
        where: { studyRoomId: room.id, userId: { in: [...new Set(liveLeases.map((l) => l.userId))] } },
        orderBy: { joinedAt: 'asc' },
        select: { userId: true },
      })
    : [];
  for (const p of live) if (!ordered.includes(p.userId)) ordered.push(p.userId);

  for (const candidate of ordered) {
    if (await isEligibleSuccessor(db, room, candidate, excludeUserId)) return candidate;
  }
  return null;
}
