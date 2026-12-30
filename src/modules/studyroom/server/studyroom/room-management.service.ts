import 'server-only';
import { lockRooms, lockUser } from './room-access';
import { randomUUID } from 'crypto';
import type { Prisma } from '@/generated/prisma/client';
import { prisma } from '@/src/server/infrastructure/db/postgres/client';
import { inviteCodeMatches, studyroomPolicy, type RoomEntity } from './studyroom.policy';
import { forgetRemovals, generateInviteCode, generateSecretSlug, normalizeListing } from './room-invite.service';
import { emitRoomChange } from './room-change';
import { askedRole } from '@/src/modules/studyroom/shared/studyroom/permissions';
import { blockedWith } from '@/src/modules/social/server/people';
import {
  type CreateRoomInput,
  type CreateRoomResponse,
  type UpdateRoomSettingsInput,
  type UpdateRoomSettingsResponse,
  type RoomLifecycleInput,
  type RoomLifecycleResponse,
  type RoomBootstrapResponse,
  type OwnershipTransferDTO,
  type TransferStatus,
  type RoomStatus,
  type RoomListing,
  STUDY_ROOM_LIMITS,
  RoomNotFoundError,
  RoomForbiddenError,
  RoomConflictError,
  RoomValidationError,
} from '@/src/modules/studyroom/shared/studyroom/contracts';

function sanitizeSlug(raw: string): string {
  return raw
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48);
}

export const roomManagementService = {
  /**
   * Idempotent atomic room creation.
   */
  async createRoom(input: CreateRoomInput, userId: string): Promise<CreateRoomResponse> {
    return prisma.$transaction(tx => this.createRoomIn(tx, input, userId));
  },

  /** In the caller's transaction. With `event` it is a cohort event, which every member may create. */
  async createRoomIn(tx: Prisma.TransactionClient, input: CreateRoomInput, userId: string, event?: { startsAt: Date; endsAt: Date }): Promise<CreateRoomResponse> {
    const {
      requestId,
      title,
      description,
      scopeKind,
      cohortId,
      listing = 'LISTED',
      capacity: asked,
      rules,
      tags = [],
      language = 'en',
      visualPresetId,
      initialSceneId = 'lofi-cafe',
      initialAmbiencePresetId = null,
      publishImmediately = false,
    } = input;

    await lockUser(tx, userId);
    // 1. Idempotency Check: if requestId was already processed, return existing room
    if (requestId) {
      const existingAudit = await tx.roomAuditLog.findFirst({
        where: {
          clientRequestId: requestId,
          actorId: userId,
          action: 'ROOM_CREATED',
        },
        include: {
          room: {
            select: {
              id: true,
              slug: true,
              title: true,
              status: true,
              revision: true,
            },
          },
        },
      });

      if (existingAudit?.room) {
        return {
          id: existingAudit.room.id,
          slug: existingAudit.room.slug || existingAudit.room.id,
          title: existingAudit.room.title,
          status: existingAudit.room.status as RoomStatus,
          revision: existingAudit.room.revision,
          isIdempotentReplay: true,
        };
      }
    }

    // 2. Validate Inputs
    const cleanTitle = (title || '').trim();
    if (
      cleanTitle.length < STUDY_ROOM_LIMITS.TITLE_MIN_LENGTH ||
      cleanTitle.length > STUDY_ROOM_LIMITS.TITLE_MAX_LENGTH
    ) {
      throw new RoomValidationError(
        `Title must be between ${STUDY_ROOM_LIMITS.TITLE_MIN_LENGTH} and ${STUDY_ROOM_LIMITS.TITLE_MAX_LENGTH} characters`
      );
    }

    if (description && description.length > STUDY_ROOM_LIMITS.DESCRIPTION_MAX_LENGTH) {
      throw new RoomValidationError(
        `Description cannot exceed ${STUDY_ROOM_LIMITS.DESCRIPTION_MAX_LENGTH} characters`
      );
    }

    if (rules && rules.length > STUDY_ROOM_LIMITS.RULES_MAX_LENGTH) {
      throw new RoomValidationError(
        `Rules cannot exceed ${STUDY_ROOM_LIMITS.RULES_MAX_LENGTH} characters`
      );
    }

    if (tags.length > STUDY_ROOM_LIMITS.TAGS_MAX_COUNT) {
      throw new RoomValidationError(
        `Maximum ${STUDY_ROOM_LIMITS.TAGS_MAX_COUNT} tags allowed`
      );
    }

    for (const tag of tags) {
      if (tag.length > STUDY_ROOM_LIMITS.TAG_MAX_LENGTH) {
        throw new RoomValidationError(
          `Tag length cannot exceed ${STUDY_ROOM_LIMITS.TAG_MAX_LENGTH} characters`
        );
      }
    }

    const { most, plan } = await studyroomPolicy.seatLimit(userId, tx);
    // An event asks for room for everybody, and a room may leave it open: both get what the plan has.
    const capacity = event || asked === undefined ? Math.min(asked ?? STUDY_ROOM_LIMITS.CAPACITY_DEFAULT, most) : asked;
    if (capacity < STUDY_ROOM_LIMITS.CAPACITY_MIN || capacity > most) {
      throw new RoomValidationError(`Capacity must be between ${STUDY_ROOM_LIMITS.CAPACITY_MIN} and ${most} on your ${plan} plan`);
    }

    // 3. Quota and Scope Checks
    const effectiveScopeKind = scopeKind || (cohortId ? 'COHORT' : 'STANDALONE');
    if (!['STANDALONE','COHORT'].includes(effectiveScopeKind) ||
        (effectiveScopeKind === 'STANDALONE' && cohortId)) {
      throw new RoomValidationError('Invalid room scope');
    }
    await studyroomPolicy.assertCreationQuota(userId, effectiveScopeKind === 'STANDALONE' && publishImmediately, tx, !!event);
    if (effectiveScopeKind === 'COHORT') {
      if (!cohortId) {
        throw new RoomValidationError('Cohort ID is required for cohort-scoped room');
      }

      const cohort = await tx.cohort.findUnique({
        where: { id: cohortId },
        select: { creatorId: true },
      });

      if (!cohort) {
        throw new RoomValidationError('Cohort not found');
      }

      const membership = await tx.cohortMember.findUnique({
        where: { cohortId_userId: { cohortId, userId } },
        select: { role: true },
      });

      const isAuthorized =
        cohort.creatorId === userId ||
        (membership && (event || membership.role === 'CREATOR' || membership.role === 'MODERATOR'));

      if (!isAuthorized) {
        throw new RoomForbiddenError(event ? 'Only people in this cohort can plan something here.' : 'Only cohort creator or moderator can create cohort rooms');
      }
    }

    // 4. Generate Slug with Collision Handling
    const cleanListing = normalizeListing(listing);
    const baseSlug = cleanListing === 'UNLISTED' ? generateSecretSlug() : sanitizeSlug(cleanTitle) || 'study-room';
    studyroomPolicy.validateRoomSlug(baseSlug);

    let targetSlug = baseSlug;
    let collisionCount = 0;
    while (collisionCount < 10) {
      const existing = await tx.studyRoom.findUnique({
        where: { slug: targetSlug },
        select: { id: true },
      });
      if (!existing) break;
      collisionCount++;
      targetSlug = `${baseSlug}-${Math.floor(1000 + Math.random() * 9000)}`;
    }

    if (collisionCount >= 10) {
      throw new RoomConflictError('Could not allocate unique room slug; please try a different title');
    }

    const initialStatus = publishImmediately ? 'OPEN' : 'DRAFT';
    const now = new Date();

    // 5. Atomic Transaction: Room, Channel, RealtimeStream, RoomEnvironment, AuditLog
    const room = await (async () => {
      const createdRoom = await tx.studyRoom.create({
        data: {
          title: cleanTitle,
          slug: targetSlug,
          description: description?.trim() || null,
          thumbnail: visualPresetId ? `/images/studyrooms/scenes/${visualPresetId}.webp` : '/images/studyrooms/scenes/lake-lodge.webp',
          ownerId: userId,
          cohortId: effectiveScopeKind === 'COHORT' ? cohortId : null,
          listing: cleanListing,
          inviteCode: cleanListing === 'PRIVATE' ? generateInviteCode() : null,
          capacity,
          rules: rules?.trim() || null,
          tags,
          language,
          visualPresetId: visualPresetId || null,
          status: initialStatus,
          revision: 1,
          publishedAt: publishImmediately ? now : null,
          onlineCount: 0,
          ...event,
        },
      });

      // Chat Channel
      await tx.channel.create({
        data: {
          name: createdRoom.title,
          studyRoomId: createdRoom.id,
          messageCounter: 0,
        },
      });

      // Event Stream
      await tx.realtimeStream.create({
        data: {
          studyRoomId: createdRoom.id,
          generation: 1,
          eventCounter: 0,
        },
      });

      // Shared Environment
      await tx.roomEnvironment.create({
        data: {
          studyRoomId: createdRoom.id,
          sceneId: initialSceneId,
          soundscapeId: initialAmbiencePresetId,
          revision: 1,
          updatedByUserId: userId,
        },
      });

      // Durable Audit Log
      await tx.roomAuditLog.create({
        data: {
          studyRoomId: createdRoom.id,
          actorId: userId,
          action: 'ROOM_CREATED',
          clientRequestId: requestId || null,
          details: {
            title: cleanTitle,
            slug: targetSlug,
            scopeKind,
            cohortId: effectiveScopeKind === 'COHORT' ? cohortId : null,
            status: initialStatus,
            capacity,
          },
        },
      });

      return createdRoom;
    })();

    return {
      id: room.id,
      slug: room.slug || room.id,
      title: room.title,
      status: room.status as RoomStatus,
      revision: room.revision,
    };
  },

  /**
   * Updates room metadata with expectedRevision concurrency protection.
   */
  async updateRoomSettings(
    roomSlugOrId: string,
    input: UpdateRoomSettingsInput,
    userId: string
  ): Promise<UpdateRoomSettingsResponse> {
    const { expectedRevision, title, description, listing, capacity, rules, tags, language, visualPresetId } = input;

    const room = await prisma.studyRoom.findFirst({
      where: {
        OR: [{ id: roomSlugOrId }, { slug: roomSlugOrId }],
      },
    });

    if (!room) {
      throw new RoomNotFoundError();
    }

    // Authority Check: Owner or Platform Admin only
    const roleRes = await studyroomPolicy.resolveUserRoomRole(room as unknown as RoomEntity, userId);
    if (!roleRes.isOwner && !roleRes.isPlatformAdmin) {
      throw new RoomForbiddenError('Only room owner can modify room settings');
    }

    // Optimistic Concurrency Check
    if (room.revision !== expectedRevision) {
      throw new RoomConflictError();
    }

    const says = (next: string | null | undefined, now: string | null) => next !== undefined && (next?.trim() || null) !== (now || null);
    if (says(title, room.title) || says(description, room.description) || says(rules, room.rules) || tags?.some((tag) => !room.tags.includes(tag))) {
      await studyroomPolicy.assertMayWrite(userId);
    }

    // Validation
    if (room.startsAt && listing !== undefined && normalizeListing(listing) !== room.listing) {
      throw new RoomValidationError('Everybody in the cohort can come to this one.');
    }
    if (capacity !== undefined) {
      if (capacity < STUDY_ROOM_LIMITS.CAPACITY_MIN || capacity > STUDY_ROOM_LIMITS.CAPACITY_MAX) {
        throw new RoomValidationError(`Capacity must be between ${STUDY_ROOM_LIMITS.CAPACITY_MIN} and ${STUDY_ROOM_LIMITS.CAPACITY_MAX}`);
      }
      // A room keeps the seats it has when a plan ends; only more of them ask for the plan.
      if (capacity > room.capacity) {
        const { most, plan } = await studyroomPolicy.seatLimit(room.ownerId ?? userId);
        if (capacity > most) throw new RoomValidationError(`Capacity must be between ${STUDY_ROOM_LIMITS.CAPACITY_MIN} and ${most} on ${room.ownerId && room.ownerId !== userId ? 'the owner’s' : 'your'} ${plan} plan`);
      }
    }

    if (title !== undefined) {
      const clean = title.trim();
      if (clean.length < STUDY_ROOM_LIMITS.TITLE_MIN_LENGTH || clean.length > STUDY_ROOM_LIMITS.TITLE_MAX_LENGTH) {
        throw new RoomValidationError(`Title must be between ${STUDY_ROOM_LIMITS.TITLE_MIN_LENGTH} and ${STUDY_ROOM_LIMITS.TITLE_MAX_LENGTH} characters`);
      }
    }

    const updated = await prisma.$transaction(async (tx) => {
      await lockRooms(tx, [room.id]);
      const current = await tx.studyRoom.findUniqueOrThrow({ where: { id: room.id } });
      if (current.revision !== expectedRevision || current.ownerId !== room.ownerId) throw new RoomConflictError();
      const nextListing = listing !== undefined ? normalizeListing(listing) : undefined;
      const turned = nextListing !== undefined && nextListing !== normalizeListing(current.listing) ? nextListing : null;
      const res = await tx.studyRoom.update({
        where: { id: room.id },
        data: {
          title: title !== undefined ? title.trim() : undefined,
          description: description !== undefined ? (description ? description.trim() : null) : undefined,
          listing: nextListing,
          slug: turned === 'UNLISTED' ? generateSecretSlug() : undefined,
          inviteCode: nextListing === undefined ? undefined : nextListing === 'PRIVATE' ? current.inviteCode ?? generateInviteCode() : null,
          capacity: capacity !== undefined ? capacity : undefined,
          rules: rules !== undefined ? (rules ? rules.trim() : null) : undefined,
          tags: tags !== undefined ? tags : undefined,
          language: language !== undefined ? language : undefined,
          visualPresetId: visualPresetId !== undefined ? visualPresetId : undefined,
          revision: { increment: 1 },
        },
      });

      await tx.roomAuditLog.create({
        data: {
          studyRoomId: room.id,
          actorId: userId,
          action: 'SETTINGS_UPDATED',
          details: { previousRevision: room.revision, newRevision: res.revision },
        },
      });

      if (turned === 'PRIVATE') {
        // Whoever is inside when the door closes stays, and may come back.
        const inside = await tx.roomLease.findMany({ where: { studyRoomId: room.id, expiresAt: { gt: new Date() } }, distinct: ['userId'], select: { userId: true } });
        await tx.roomAdmission.createMany({ data: inside.map((one) => ({ studyRoomId: room.id, userId: one.userId })), skipDuplicates: true });
        await forgetRemovals(tx, room.id);
      }
      // The page of everybody inside learns the new address.
      if (turned) await emitRoomChange(tx, room.id, 'room.governance.changed', { roomId: room.id });

      return res;
    });

    return {
      id: updated.id,
      slug: updated.slug || updated.id,
      revision: updated.revision,
      updatedAt: updated.updatedAt.toISOString(),
    };
  },

  /**
   * Transitions room lifecycle state (PUBLISH, CLOSE, REOPEN, ARCHIVE, RESTORE).
   */
  async transitionLifecycle(
    roomSlugOrId: string,
    input: RoomLifecycleInput,
    userId: string
  ): Promise<RoomLifecycleResponse> {
    const { action, expectedRevision, requestId } = input;

    const room = await prisma.studyRoom.findFirst({
      where: {
        OR: [{ id: roomSlugOrId }, { slug: roomSlugOrId }],
      },
    });

    if (!room) {
      throw new RoomNotFoundError();
    }

    // Authority Check: Owner or Platform Admin only
    const roleRes = await studyroomPolicy.resolveUserRoomRole(room as unknown as RoomEntity, userId);
    if (!roleRes.isOwner && !roleRes.isPlatformAdmin) {
      throw new RoomForbiddenError('Only room owner can alter room lifecycle');
    }

    // Optimistic Concurrency Check
    if (room.revision !== expectedRevision) {
      throw new RoomConflictError();
    }

    const currentStatus = room.status.toUpperCase();
    let nextStatus: string;
    const now = new Date();
    let publishedAt: Date | undefined;
    let closedAt: Date | null | undefined;
    let archivedAt: Date | null | undefined;

    switch (action) {
      case 'PUBLISH':
        if (currentStatus !== 'DRAFT') {
          throw new RoomValidationError(`Cannot publish room in status ${currentStatus}`);
        }
        nextStatus = 'OPEN';
        publishedAt = now;
        break;

      case 'CLOSE':
        if (currentStatus !== 'OPEN') {
          throw new RoomValidationError(`Cannot close room in status ${currentStatus}`);
        }
        nextStatus = 'CLOSED';
        closedAt = now;
        break;

      case 'REOPEN':
        if (room.startsAt) {
          throw new RoomValidationError('This one is over. Plan a new one.');
        }
        if (currentStatus !== 'CLOSED') {
          throw new RoomValidationError(`Cannot reopen room in status ${currentStatus}`);
        }
        nextStatus = 'OPEN';
        closedAt = null;
        break;

      case 'ARCHIVE':
        if (currentStatus !== 'CLOSED') {
          throw new RoomValidationError('Room must be CLOSED before it can be ARCHIVED');
        }
        nextStatus = 'ARCHIVED';
        archivedAt = now;
        break;

      case 'RESTORE':
        if (currentStatus !== 'ARCHIVED') {
          throw new RoomValidationError('Only ARCHIVED rooms can be restored');
        }
        nextStatus = 'CLOSED';
        archivedAt = null;
        break;

      default:
        throw new RoomValidationError(`Invalid lifecycle action: ${action}`);
    }

    const result = await prisma.$transaction(async (tx) => {
      if (room.ownerId) await lockUser(tx, room.ownerId);
      await lockRooms(tx, [room.id]);
      const current = await tx.studyRoom.findUniqueOrThrow({ where: { id: room.id } });
      if (current.revision !== expectedRevision || current.ownerId !== room.ownerId) throw new RoomConflictError();
      if (nextStatus === 'OPEN' && !room.cohortId && room.ownerId) {
        const count = await tx.studyRoom.count({ where: { ownerId: room.ownerId, cohortId: null, status: 'OPEN' } });
        if (count >= STUDY_ROOM_LIMITS.MAX_OPEN_STANDALONE_PER_USER) throw new RoomConflictError('Open room limit reached');
      }
      // If closing room, evict all active leases and participant presence records
      if (action === 'CLOSE') {
        await tx.roomLease.deleteMany({
          where: { studyRoomId: room.id },
        });
        await tx.roomParticipant.deleteMany({
          where: { studyRoomId: room.id },
        });
      }

      const updated = await tx.studyRoom.update({
        where: { id: room.id },
        data: {
          status: nextStatus,
          publishedAt: publishedAt !== undefined ? publishedAt : undefined,
          closedAt: closedAt !== undefined ? closedAt : undefined,
          archivedAt: archivedAt !== undefined ? archivedAt : undefined,
          onlineCount: action === 'CLOSE' ? 0 : undefined,
          revision: { increment: 1 },
        },
      });

      await tx.roomAuditLog.create({
        data: {
          studyRoomId: room.id,
          actorId: userId,
          action: 'LIFECYCLE_CHANGED',
          clientRequestId: requestId || null,
          details: {
            from: currentStatus,
            to: nextStatus,
            lifecycleAction: action,
            newRevision: updated.revision,
          },
        },
      });

      // Emit outbox event & increment generation if closing/archiving
      if (tx.realtimeStream?.findUnique && tx.realtimeEvent?.create && tx.realtimeDelivery?.create) {
        let stream = await tx.realtimeStream.findUnique({
          where: { studyRoomId: room.id },
        });
        if (stream) {
          const shouldAdvanceGen = action === 'CLOSE' || action === 'ARCHIVE';
          if (tx.realtimeStream?.update) {
            stream = await tx.realtimeStream.update({
              where: { id: stream.id },
              data: {
                eventCounter: { increment: 1 },
                generation: shouldAdvanceGen ? { increment: 1 } : undefined,
              },
            });
          }
          const lifecycleEventId = randomUUID();
          await tx.realtimeEvent.create({
            data: {
              streamId: stream.id,
              sequence: stream.eventCounter,
              id: lifecycleEventId, // RealtimeDelivery.eventId references RealtimeEvent.id
              eventId: lifecycleEventId,
              schemaVersion: 1,
              type: 'room.lifecycle.changed',
              generation: stream.generation,
              entityId: room.id,
              payload: {
                roomId: room.id,
                status: nextStatus,
                action,
                revision: updated.revision,
                occurredAt: now.toISOString(),
              },
            },
          });
          await tx.realtimeDelivery.create({
            data: {
              eventId: lifecycleEventId,
              destination: `room:${room.id}:g${stream.generation}`,
              status: 'PENDING',
            },
          });
        }
      }

      return updated;
    });

    return {
      id: result.id,
      slug: result.slug || result.id,
      status: result.status as RoomStatus,
      revision: result.revision,
      occurredAt: now.toISOString(),
    };
  },

  /**
   * Room preview/bootstrap safe metadata and capabilities.
   */
  async getRoomBootstrap(roomSlugOrId: string, userId: string | null, inviteCode?: string | null): Promise<RoomBootstrapResponse> {
    const room = await prisma.studyRoom.findFirst({
      where: {
        OR: [{ id: roomSlugOrId }, { slug: roomSlugOrId }],
      },
      include: {
        owner: {
          select: { id: true, name: true, username: true },
        },
        cohort: {
          select: { id: true, title: true, visibility: true },
        },
        channel: {
          select: { id: true, realtimeStream:{select:{generation:true}} },
        },
        realtimeStream: {
          select: { generation: true },
        },

      },
    });

    if (!room) {
      throw new RoomNotFoundError();
    }

    // Active lease check for viewer
    let activeLease: { expiresAt: Date; generation: number } | null = null;
    if (userId) {
      activeLease = await prisma.roomLease.findFirst({
        where: {
          studyRoomId: room.id,
          userId,
          expiresAt: { gt: new Date() },
        },
        select: { expiresAt: true, generation: true },
      });
    }

    const roleRes = await studyroomPolicy.resolveUserRoomRole(room as unknown as RoomEntity, userId);
    const capabilities = await studyroomPolicy.evaluateCapabilities(
      room as unknown as RoomEntity,
      userId,
      null,
      Boolean(activeLease),
      undefined,
      { inviteCode }
    );

    const admitted = Boolean(activeLease) && capabilities.canJoin;
    const managing = capabilities.canEditRoom;
    // A member who is too early or too late for an event is told when it is; everybody else learns nothing.
    const timed = capabilities.eligibilityReason === 'EVENT_NOT_OPEN' || capabilities.eligibilityReason === 'EVENT_OVER';
    // Somebody removed from a private room is told why their old link does nothing.
    const outdated = capabilities.eligibilityReason === 'INVITE_REQUIRED' && inviteCodeMatches(room, inviteCode);
    if (!managing && !capabilities.canJoin && !timed && !outdated &&
        (capabilities.eligibilityReason === 'NOT_FOUND' || room.listing === 'UNLISTED' || room.listing === 'PRIVATE' || room.cohortId || room.status !== 'OPEN')) {
      throw new RoomNotFoundError();
    }

    // Pending ownership transfer check for recipient
    let pendingTransfer: OwnershipTransferDTO | null = null;
    if (userId && prisma.roomOwnershipTransfer?.findFirst) {
      const transfer = await prisma.roomOwnershipTransfer.findFirst({
        where: {
          studyRoomId: room.id,
          recipientId: userId,
          status: 'PENDING',
          expiresAt: { gt: new Date() },
        },
        include: {
          recipient: { select: { id: true, name: true, username: true } },
        },
      });
      if (transfer) {
        pendingTransfer = {
          id: transfer.id,
          studyRoomId: transfer.studyRoomId,
          senderId: transfer.senderId,
          recipientId: transfer.recipientId,
          recipientName: transfer.recipient?.name || transfer.recipient?.username || null,
          status: transfer.status as TransferStatus,
          expectedRevision: transfer.expectedRevision,
          expiresAt: transfer.expiresAt.toISOString(),
          createdAt: transfer.createdAt.toISOString(),
        };
      }
    }

    const helper = admitted && userId
      ? await prisma.roomController.findUnique({ where: { studyRoomId_userId: { studyRoomId: room.id, userId } }, select: { role: true } })
      : null;
    // Whoever may remove people has to see what everybody writes.
    const hiddenUserIds = admitted && userId && !capabilities.canManageParticipants ? [...(await blockedWith(userId))] : [];

    interface BootstrapRelations {
      channel?: { id: string } | null;
      environment?: {
        sceneId?: string | null;
        soundscapeId?: string | null;
        musicPresetId?: string | null;
        musicStreamUrl?: string | null;
        revision?: number | null;
        updatedAt?: Date | string | null;
      } | null;
      sprints?: Array<{
        id: string;
        status: string;
        targetDurationSeconds: number;
        elapsedSeconds: number;
        revision: number;
        deadline?: Date | string | null;
      }>;
    }
    const shared = admitted ? await prisma.studyRoom.findUnique({where:{id:room.id},select:{
      environment:true,sprints:{where:{status:{in:['ACTIVE','PAUSED']}},orderBy:{startedAt:'desc'},take:1}
    }}) : null;
    const related: BootstrapRelations = {channel:room.channel,environment:shared?.environment,sprints:shared?.sprints};

    return {
      room: {
        id: room.id,
        slug: room.slug || room.id,
        title: room.title,
        description: room.description,
        thumbnail: room.thumbnail,
        visualPresetId: room.visualPresetId,
        status: room.status as RoomStatus,
        listing: room.listing as RoomListing,
        scopeKind: room.cohortId ? 'COHORT' : 'STANDALONE',
        cohortId: room.cohortId,
        cohortTitle: room.cohort?.title || null,
        capacity: room.capacity,
        onlineCount: room.onlineCount,
        rules: admitted || managing ? room.rules : null,
        tags: room.tags,
        language: room.language,
        revision: room.revision,
        streamGeneration: (room as unknown as { realtimeStream?: { generation?: number } | null })?.realtimeStream?.generation ?? 1,
        ownerId: room.ownerId || '',
        ownerName: room.owner?.name || null,
        ownerUsername: room.owner?.username || null,
        createdAt: room.createdAt.toISOString(),
        ...(room.startsAt && { startsAt: room.startsAt.toISOString() }),
      },
      viewer: {
        userId,
        role: roleRes.role,
        isJoined: admitted,
        leaseExpiresAt: activeLease?.expiresAt.toISOString() || null,
        generation: activeLease?.generation || null,
      },
      capabilities,
      pendingTransfer,
      askedToHelp: askedRole(helper?.role),
      hiddenUserIds,
      chatGeneration: room.channel?.realtimeStream?.generation ?? room.realtimeStream?.generation ?? 1,
      // The shared guest account sits here too, but cannot write.
      channelId: admitted && roleRes.role !== 'VIEWER' ? related.channel?.id ?? null : null,
      environment: !admitted ? null : related.environment
        ? {
            sceneId: related.environment.sceneId || 'lofi-cafe',
            soundscapeId: related.environment.soundscapeId || null,
            musicPresetId: related.environment.musicPresetId || null,
            musicStreamUrl: related.environment.musicStreamUrl || null,
            revision: related.environment.revision || 1,
            updatedAt: related.environment.updatedAt
              ? new Date(related.environment.updatedAt).toISOString()
              : new Date().toISOString(),
          }
        : {
            sceneId: room.visualPresetId || 'lofi-cafe',
            soundscapeId: null,
            musicPresetId: null,
            musicStreamUrl: null,
            revision: 1,
            updatedAt: room.createdAt ? new Date(room.createdAt).toISOString() : new Date().toISOString(),
          },
      sprint: admitted && related.sprints?.[0]
        ? {
            id: related.sprints[0].id,
            status: related.sprints[0].status,
            targetDurationSeconds: related.sprints[0].targetDurationSeconds,
            elapsedSeconds: related.sprints[0].elapsedSeconds,
            remainingSeconds: Math.max(
              0,
              related.sprints[0].targetDurationSeconds - related.sprints[0].elapsedSeconds
            ),
            revision: related.sprints[0].revision,
            deadline: related.sprints[0].deadline
              ? new Date(related.sprints[0].deadline).toISOString()
              : null,
          }
        : null,
      serverTime: new Date().toISOString(),
    };
  },
};
