import type { Prisma } from '@/generated/prisma/client';
import 'server-only';
import { timingSafeEqual } from 'node:crypto';
import { prisma } from '@/src/server/infrastructure/db/postgres/client';
import { isSharedGuestAccount } from '@/src/server/infrastructure/auth/guestAccount';
import { resolveEntitlementsForUserId } from '@/src/server/infrastructure/entitlements/resolver';
import {
  type RoomRole,
  type RoomCapabilities,
  type RoomEligibilityReason,
  STUDY_ROOM_LIMITS,
  RESERVED_ROOM_SLUGS,
  RoomForbiddenError,
  RoomValidationError,
  RoomQuotaExceededError,
} from '@/src/modules/studyroom/shared/studyroom/contracts';
import { openRoomOf } from '@/src/modules/studyroom/shared/studyroom/openRooms';
import { doorsAt } from '@/src/modules/studyroom/shared/events/contracts';
import { roleCan, outranks, effectiveRoomRole, type RoomAction } from '@/src/modules/studyroom/shared/studyroom/permissions';

export interface RoomEntity {
  id: string;
  slug: string | null;
  title: string;
  ownerId?: string | null;
  cohortId?: string | null;
  status: string;
  listing: string;
  capacity: number;
  revision: number;
  inviteCode?: string | null;
  /** Both set: a cohort event. */
  startsAt?: Date | null;
  endsAt?: Date | null;
}

export interface UserContext {
  userId: string | null;
  platformRole?: string | null; // e.g. ADMIN, CREATOR, EXPLORER
}

export interface ResolvedRoomRole {
  role: RoomRole;
  isOwner: boolean;
  isPlatformAdmin: boolean;
  isCohortGovernor: boolean;
}

export const studyroomPolicy = {
  /**
   * Validates room slug format and checks for reserved words.
   */
  validateRoomSlug(slug: string): string {
    const normalized = slug.trim().toLowerCase();
    if (!normalized || normalized.length < 2 || normalized.length > 64) {
      throw new RoomValidationError('Slug must be between 2 and 64 characters long');
    }

    if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(normalized)) {
      throw new RoomValidationError('Slug must consist of lowercase letters, numbers, and single hyphens');
    }

    if (RESERVED_ROOM_SLUGS.has(normalized)) {
      throw new RoomValidationError(`Slug '${normalized}' is a reserved route path`);
    }

    return normalized;
  },

  /**
   * Resolves the user's authoritative role within a room.
   */
  async resolveUserRoomRole(
    room: RoomEntity,
    userId: string | null,
    platformRole?: string | null,
    client: Prisma.TransactionClient = prisma
  ): Promise<ResolvedRoomRole> {
    let isPlatformAdmin = platformRole === 'ADMIN';

    if (!userId) {
      return {
        role: 'VIEWER',
        isOwner: false,
        isPlatformAdmin: false,
        isCohortGovernor: false,
      };
    }

    if (client.user?.findUnique) {
      const userRecord = await client.user.findUnique({
        where: { id: userId },
        select: { email: true, username: true, role: true },
      });
      isPlatformAdmin = isPlatformAdmin || userRecord?.role === 'ADMIN';
      if (isSharedGuestAccount(userRecord)) {
        return {
          role: 'VIEWER',
          isOwner: false,
          isPlatformAdmin: false,
          isCohortGovernor: false,
        };
      }
    }

    // 1. Cohort Governance Check (if room is attached to a cohort)
    let isCohortGovernor = false;
    if (room.cohortId) {
      const cohort = await client.cohort.findUnique({
        where: { id: room.cohortId },
        select: { creatorId: true },
      });

      if (cohort?.creatorId === userId) {
        isCohortGovernor = true;
      } else {
        const membership = await client.cohortMember.findUnique({
          where: {
            cohortId_userId: {
              cohortId: room.cohortId,
              userId,
            },
          },
          select: { role: true },
        });

        // Whoever left the cohort has no say in its rooms any more, not even in one they opened.
        if (!membership) {
          return { role: isPlatformAdmin ? 'MODERATOR' : 'VIEWER', isOwner: false, isPlatformAdmin, isCohortGovernor: false };
        }
        isCohortGovernor = membership.role === 'CREATOR' || membership.role === 'MODERATOR';
      }
    }

    // 2. Direct Owner Check
    if (room.ownerId && room.ownerId === userId) {
      return {
        role: 'OWNER',
        isOwner: true,
        isPlatformAdmin,
        isCohortGovernor: false,
      };
    }

    // 3. Delegated RoomController Check
    const controller = await client.roomController.findUnique({
      where: {
        studyRoomId_userId: {
          studyRoomId: room.id,
          userId,
        },
      },
      select: { role: true },
    });

    if (controller?.role === 'MODERATOR') {
      return {
        role: 'MODERATOR',
        isOwner: false,
        isPlatformAdmin,
        isCohortGovernor,
      };
    }

    if (controller?.role === 'HOST') {
      return {
        role: 'HOST',
        isOwner: false,
        isPlatformAdmin,
        isCohortGovernor,
      };
    }

    // If cohort governor or platform admin with no local role, project as MODERATOR privileges
    if (isCohortGovernor || isPlatformAdmin) {
      return {
        role: 'MODERATOR',
        isOwner: false,
        isPlatformAdmin,
        isCohortGovernor,
      };
    }

    // 4. Participant vs Viewer check
    const activeLease = await client.roomLease.findFirst({
      where: {
        studyRoomId: room.id,
        userId,
        expiresAt: { gt: new Date() },
      },
    });

    return {
      role: activeLease ? 'PARTICIPANT' : 'VIEWER',
      isOwner: false,
      isPlatformAdmin,
      isCohortGovernor,
    };
  },

  /**
   * Resolves room eligibility: evaluates if user can join, view, or what restriction blocks them.
   */
  async resolveRoomEligibility(
    room: RoomEntity,
    userId: string | null,
    hasActiveLease = false,
    client: Prisma.TransactionClient = prisma,
    options: RoomAccessOptions = {}
  ): Promise<{
    eligible: boolean;
    reason: RoomEligibilityReason;
    details?: Record<string, unknown>;
  }> {
    if (!userId) {
      return { eligible: false, reason: 'NOT_AUTHENTICATED' };
    }

    // Deny shared guest accounts
    if (client.user?.findUnique) {
      const userRecord = await client.user.findUnique({
        where: { id: userId },
        select: { email: true, username: true },
      });
      // Guests may sit in the always-open rooms, and only there.
      if (isSharedGuestAccount(userRecord) && !openRoomOf(room)) {
        return { eligible: false, reason: 'GUEST_RESTRICTED' };
      }
    }

    // 0. A block between this person and the owner: the room is not there for them
    if (room.ownerId && room.ownerId !== userId && (await (client as Partial<typeof client>).userBlock?.findFirst({
      where: { OR: [{ blockerId: userId, blockedId: room.ownerId }, { blockerId: room.ownerId, blockedId: userId }] },
    }))) {
      return { eligible: false, reason: 'NOT_FOUND' };
    }

    // 1. Room Lifecycle State
    const status = (room.status || 'OPEN').toUpperCase();
    if (status === 'DRAFT') {
      // Draft rooms are restricted to managers
      return { eligible: false, reason: 'DRAFT_RESTRICTED' };
    }

    const over = Boolean(room.endsAt && room.endsAt <= new Date());
    if ((status === 'CLOSED' && !over) || status === 'ARCHIVED') {
      return { eligible: false, reason: 'ROOM_CLOSED' };
    }

    // 2. Room Restrictions (Bans & Cooldowns)
    const now = new Date();
    type PolicyPrismaClient = typeof prisma & {
      roomRestriction?: {
        findUnique: (args: {
          where: { studyRoomId_userId: { studyRoomId: string; userId: string } };
        }) => Promise<{ action: string; reason?: string | null; expiresAt?: Date | null } | null>;
      };
      cohortMember?: {
        findUnique: (args: {
          where: { cohortId_userId: { cohortId: string; userId: string } };
          include?: { cohort: { select: { title: boolean } } };
        }) => Promise<{ cohort: { title: string } } | null>;
      };
    };
    const db = client as unknown as PolicyPrismaClient;

    const restriction = db.roomRestriction?.findUnique
      ? await db.roomRestriction.findUnique({
          where: {
            studyRoomId_userId: {
              studyRoomId: room.id,
              userId,
            },
          },
        })
      : null;

    if (restriction) {
      if (restriction.action === 'BAN') {
        if (!restriction.expiresAt || restriction.expiresAt > now) {
          return {
            eligible: false,
            reason: 'USER_BANNED',
            details: { reason: restriction.reason, expiresAt: restriction.expiresAt?.toISOString() },
          };
        }
      } else if (restriction.action === 'REMOVE') {
        if (restriction.expiresAt && restriction.expiresAt > now) {
          return {
            eligible: false,
            reason: 'USER_KICKED_COOLDOWN',
            details: { expiresAt: restriction.expiresAt.toISOString() },
          };
        }
      }
    }

    // 2b. Private (invite-only) rooms: owner, delegated controllers, admitted users or a valid invite code.
    // Somebody who was removed needs a new link: resetting it forgets who was removed (room-invite.service.ts#forgetRemovals).
    const inviteCode = restriction?.action === 'REMOVE' ? null : options.inviteCode;
    if ((room.listing || '').toUpperCase() === 'PRIVATE' && !(await hasPrivateRoomAccess(client, room, userId, inviteCode))) {
      return { eligible: false, reason: 'INVITE_REQUIRED' };
    }

    // 3. Cohort Scope & Membership Check
    if (room.cohortId && db.cohortMember?.findUnique) {
      const membership = await db.cohortMember.findUnique({
        where: {
          cohortId_userId: {
            cohortId: room.cohortId,
            userId,
          },
        },
        include: {
          cohort: { select: { title: true } },
        },
      });

      if (!membership) {
        return {
          eligible: false,
          reason: 'ENROLLMENT_REQUIRED',
          details: { cohortId: room.cohortId },
        };
      }
    }

    // 3b. Events: closed to newcomers before the doors open and once the time is up; whoever is inside stays
    if (room.startsAt && room.endsAt) {
      if (over && (!hasActiveLease || status === 'CLOSED')) return { eligible: false, reason: 'EVENT_OVER' };
      if (!hasActiveLease && doorsAt(room.startsAt) > now) {
        return { eligible: false, reason: 'EVENT_NOT_OPEN', details: { opensAt: doorsAt(room.startsAt).toISOString() } };
      }
    }

    // 4. Capacity Check (if not already inside)
    if (!hasActiveLease) {
      const activeDistinctUsers = await client.roomLease.groupBy({
        by: ['userId'],
        where: {
          studyRoomId: room.id,
          expiresAt: { gt: now },
        },
      });

      const capacity = room.capacity ?? STUDY_ROOM_LIMITS.CAPACITY_MAX;
      if (activeDistinctUsers.length >= capacity) {
        return {
          eligible: false,
          reason: 'ROOM_FULL',
          details: { capacity, onlineCount: activeDistinctUsers.length },
        };
      }
    }

    return { eligible: true, reason: 'ELIGIBLE' };
  },

  /**
   * Computes the complete capability matrix for a room and viewer.
   */
  async evaluateCapabilities(
    room: RoomEntity,
    userId: string | null,
    platformRole?: string | null,
    hasActiveLease = false,
    client: Prisma.TransactionClient = prisma,
    options: RoomAccessOptions = {}
  ): Promise<RoomCapabilities> {
    const roleResolution = await this.resolveUserRoomRole(room, userId, platformRole,client);
    const eligibility = await this.resolveRoomEligibility(room, userId, hasActiveLease, client, options);

    const role = effectiveRoomRole(roleResolution);
    const can = (action: RoomAction) => roleCan(role, action);

    return {
      canJoin: eligibility.eligible,
      canEditRoom: can('room.edit'),
      // Host powers require a live lease in addition to role
      canControlEnvironment: can('environment.control') && hasActiveLease,
      canManageParticipants: can('participant.remove'),
      canTransferOwnership: roleResolution.isOwner, // strictly durable owner
      canChangeLifecycle: can('room.lifecycle'),
      canManageRoles: can('role.assignModerator'),
      canAssignHost: can('role.assignHost'),
      canAssignModerator: can('role.assignModerator'),
      canManageInvites: can('invite.manage'),
      canViewAudit: can('audit.view'),
      canStepDown: roleResolution.isOwner,
      canGiveUpRole: ['HOST', 'MODERATOR'].includes(roleResolution.role) && !roleResolution.isCohortGovernor && !roleResolution.isPlatformAdmin,
      eligibilityReason: eligibility.reason,
    };
  },

  /**
   * Role used for permission checks: platform admins act as OWNER,
   * cohort governors act as at least MODERATOR.
   */
  effectiveRole(resolved: ResolvedRoomRole): RoomRole {
    return effectiveRoomRole(resolved);
  },

  /** Throws RoomForbiddenError unless the resolved actor may perform `action`; returns the effective role. */
  assertRoleCan(resolved: ResolvedRoomRole, action: RoomAction, message?: string): RoomRole {
    const role = this.effectiveRole(resolved);
    if (!roleCan(role, action)) {
      throw new RoomForbiddenError(message ?? `A ${role} cannot perform ${action}`);
    }
    return role;
  },

  /**
   * Asserts whether a user has authority to control the shared environment or sprint.
   * Throws appropriate typed errors on failure.
   */
  async assertCanControlEnvironment(roomId: string, userId: string): Promise<void> {
    if (prisma.user?.findUnique) {
      const userRecord = await prisma.user.findUnique({
        where: { id: userId },
        select: { email: true, username: true },
      });
      if (isSharedGuestAccount(userRecord)) {
        throw new RoomForbiddenError('Guest accounts cannot control room environment');
      }
    }

    const room = await prisma.studyRoom.findUnique({
      where: { id: roomId },
    });

    if (!room) {
      throw new RoomValidationError('Study room not found');
    }

    const activeLease = await prisma.roomLease.findFirst({
      where: {
        studyRoomId: roomId,
        userId,
        expiresAt: { gt: new Date() },
      },
    });

    if (!activeLease) {
      throw new RoomForbiddenError('Must be an active room participant with a live lease to control environment');
    }

    const roleResolution = await this.resolveUserRoomRole(room, userId);
    const hasRole =
      roleResolution.isOwner ||
      roleResolution.isPlatformAdmin ||
      roleResolution.isCohortGovernor ||
      roleResolution.role === 'MODERATOR' ||
      roleResolution.role === 'HOST';

    if (!hasRole) {
      throw new RoomForbiddenError('Only room owner, moderators, or hosts can control room environment');
    }
  },

  /**
   * Evaluates target hierarchy for moderator actions (remove / ban).
   * Prevents moderators from targeting owners or peer moderators.
   * Only OWNER and MODERATOR have moderation permissions.
   */
  assertTargetHierarchy(actorRole: RoomRole, targetRole: RoomRole): void {
    if (!roleCan(actorRole, 'participant.remove')) {
      throw new RoomForbiddenError(`A ${actorRole} does not have moderation authority`);
    }

    if (!outranks(actorRole, targetRole)) {
      throw new RoomForbiddenError(`A ${actorRole} cannot take action against a ${targetRole}`);
    }
  },

  /** An account that may not write may not put words on a room either. */
  async assertMayWrite(userId: string, db: Pick<typeof prisma, 'user'> = prisma): Promise<void> {
    const user = await db.user.findUnique({ where: { id: userId }, select: { restriction: { select: { expiresAt: true } } } });
    const restriction = user?.restriction;
    if (restriction && (!restriction.expiresAt || restriction.expiresAt > new Date())) {
      throw new RoomForbiddenError('You can’t write at the moment.');
    }
  },

  /** Seats a room of this person may have on their plan. */
  async seatLimit(userId: string, db: Pick<typeof prisma, 'user'> = prisma): Promise<{ most: number; plan: string }> {
    const { limits } = await resolveEntitlementsForUserId(userId, db);
    return { most: Math.min(STUDY_ROOM_LIMITS.CAPACITY_MAX, Math.max(STUDY_ROOM_LIMITS.CAPACITY_MIN, limits.studyRoomMaxCapacity)), plan: limits.label };
  },

  /**
   * Enforces room creation quotas. An `event` is not one of the plan's rooms: it has limits of its own (`EVENT`), and only the ceiling for everybody here.
   */
  async assertCreationQuota(userId: string, opening = true, db: Pick<typeof prisma, 'user' | 'studyRoom'> = prisma, event = false): Promise<void> {
    if (db.user?.findUnique) {
      const userRecord = await db.user.findUnique({
        where: { id: userId },
        select: { email: true, username: true },
      });
      if (isSharedGuestAccount(userRecord)) {
        throw new RoomForbiddenError('Guest accounts cannot create study rooms');
      }
      await this.assertMayWrite(userId, db);
    }

    // 1. Max open standalone rooms limit
    const openStandaloneCount = await db.studyRoom.count({
      where: {
        ownerId: userId,
        cohortId: null,
        status: 'OPEN',
      },
    });

    const ent = await resolveEntitlementsForUserId(userId, db);
    const maxOpenRooms = Math.min(STUDY_ROOM_LIMITS.MAX_OPEN_STANDALONE_PER_USER, ent.limits.studyRoomMaxOpenStandalone);
    if (opening && openStandaloneCount >= maxOpenRooms) {
      throw new RoomQuotaExceededError(
        `Your ${ent.limits.label} plan allows up to ${maxOpenRooms} open standalone study rooms`
      );
    }

    // 2. Daily creation limit (past 24 hours)
    const oneDayAgo = new Date(Date.now() - 24 * 60 * 60 * 1000);
    const recentCreationsCount = await db.studyRoom.count({
      where: {
        ownerId: userId,
        createdAt: { gte: oneDayAgo },
        startsAt: event ? { not: null } : null,
      },
    });

    const maxDailyRooms = event ? STUDY_ROOM_LIMITS.MAX_CREATIONS_PER_DAY_PER_USER : Math.min(STUDY_ROOM_LIMITS.MAX_CREATIONS_PER_DAY_PER_USER, ent.limits.studyRoomCreationsPerDay);
    if (recentCreationsCount >= maxDailyRooms) {
      throw new RoomQuotaExceededError(
        event ? `You can plan up to ${maxDailyRooms} in a day` : `Your ${ent.limits.label} plan allows up to ${maxDailyRooms} study room creations per 24 hours`
      );
    }
  },
};

export interface RoomAccessOptions {
  /** Invite code presented with the request (PRIVATE rooms). */
  inviteCode?: string | null;
}

export function inviteCodeMatches(room: Pick<RoomEntity, 'inviteCode'>, inviteCode?: string | null): boolean {
  if (!inviteCode || !room.inviteCode) return false;
  const a = Buffer.from(inviteCode);
  const b = Buffer.from(room.inviteCode);
  return a.length === b.length && timingSafeEqual(a, b);
}

/** Owner, delegated controller, cohort governor, durable admission, or a matching invite code. */
export async function hasPrivateRoomAccess(
  client: Prisma.TransactionClient,
  room: RoomEntity,
  userId: string,
  inviteCode?: string | null
): Promise<boolean> {
  if (room.ownerId === userId || inviteCodeMatches(room, inviteCode)) return true;
  const controller = await client.roomController.findUnique({
    where: { studyRoomId_userId: { studyRoomId: room.id, userId } },
    select: { role: true },
  });
  if (controller) return true;
  if (room.cohortId) {
    const cohort = await client.cohort.findUnique({ where: { id: room.cohortId }, select: { creatorId: true } });
    if (cohort?.creatorId === userId) return true;
    const membership = await client.cohortMember.findUnique({
      where: { cohortId_userId: { cohortId: room.cohortId, userId } },
      select: { role: true },
    });
    if (membership?.role === 'CREATOR' || membership?.role === 'MODERATOR') return true;
  }
  const admission = await client.roomAdmission.findUnique({
    where: { studyRoomId_userId: { studyRoomId: room.id, userId } },
  });
  return Boolean(admission);
}
