import 'server-only';
import { randomUUID } from 'crypto';
import type { Prisma } from '@/generated/prisma/client';
import { prisma } from '@/src/server/infrastructure/db/postgres/client';
import { hasRoomAccess, lockRooms } from './room-access';
import {
  type RoomSprintSnapshot,
  type StartSprintInput,
  type ControlSprintInput,
  type SprintStatus,
} from './sprint.contracts';
import { MessagingConflictError, MessagingForbiddenError, MessagingNotFoundError } from '../../../messaging/server/messaging/contracts';

const MIN_SPRINT_DURATION_SEC = 60; // 1 minute
const MAX_SPRINT_DURATION_SEC = 7200; // 2 hours
const DEFAULT_SPRINT_DURATION_SEC = 1500; // 25 minutes

async function emitSprintOutboxEvent(
  tx: Prisma.TransactionClient,
  roomId: string,
  snapshot: RoomSprintSnapshot
) {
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
      const eventId = randomUUID();
      await tx.realtimeEvent.create({
        data: {
          streamId: stream.id,
          sequence: stream.eventCounter,
          id: eventId, // RealtimeDelivery.eventId references RealtimeEvent.id
          eventId,
          schemaVersion: 1,
          type: 'room.sprint.updated',
          generation: stream.generation,
          entityId: snapshot.id,
          entityRevision: snapshot.revision,
          payload: snapshot as unknown as Prisma.InputJsonValue,
        },
      });
      await tx.realtimeDelivery.create({
        data: {
          eventId,
          destination: `room:${roomId}:g${stream.generation}`,
          status: 'PENDING',
        },
      });
    }
  }
}

export const sprintService = {
  /**
   * Resolves a room by ID or slug.
   */
  async resolveRoom(roomSlugOrId: string) {
    return prisma.studyRoom.findFirst({
      where: { OR: [{ id: roomSlugOrId }, { slug: roomSlugOrId }] },
    });
  },

  /**
   * Evaluates if a user has controller/moderator authority in a study room.
   */
  async isRoomController(roomId: string, userId: string): Promise<boolean> {
    return hasRoomAccess(roomId, userId, true);
  },

  /**
   * Starts a shared room sprint atomically.
   */
  async startSprint(input: StartSprintInput): Promise<RoomSprintSnapshot> {
    const { userId, roomId, title } = input;
    const targetDurationSeconds = Math.max(
      MIN_SPRINT_DURATION_SEC,
      Math.min(MAX_SPRINT_DURATION_SEC, input.targetDurationSeconds ?? DEFAULT_SPRINT_DURATION_SEC)
    );

    const isController = await this.isRoomController(roomId, userId);
    if (!isController) {
      throw new MessagingForbiddenError('Only room controllers or moderators can start a sprint');
    }

    const room = await prisma.studyRoom.findUnique({
      where: { id: roomId },
    });
    if (!room) {
      throw new MessagingNotFoundError('Study room not found');
    }

    const now = new Date();
    const deadline = new Date(now.getTime() + targetDurationSeconds * 1000);

    return await prisma.$transaction(async (tx) => {
      await lockRooms(tx,[roomId]);
      if (!(await hasRoomAccess(roomId,userId,true,tx))) throw new MessagingForbiddenError('Control revoked');
      if (room.startsAt && room.startsAt > now) throw new MessagingConflictError('The timer starts by itself when the time comes.');
      // Check if an ACTIVE or PAUSED sprint already exists INSIDE transaction
      const existing = await tx.roomSprint.findFirst({
        where: {
          studyRoomId: roomId,
          status: { in: ['ACTIVE', 'PAUSED'] },
        },
      });

      if (existing) {
        // Check if existing sprint has already expired past its deadline
        if (existing.status === 'ACTIVE' && existing.deadline && existing.deadline <= now) {
          // Complete it automatically inside transaction
          await tx.roomSprint.update({
            where: { id: existing.id },
            data: {
              status: 'COMPLETED',
              endedAt: now,
              deadline: null,
              elapsedSeconds: existing.targetDurationSeconds,
              revision: { increment: 1 },
            },
          });
          await tx.roomSprintParticipant.updateMany({
            where: {
              sprintId: existing.id,
              status: 'JOINED',
            },
            data: {
              status: 'COMPLETED',
              completedAt: now,
            },
          });
        } else {
          throw new MessagingConflictError('A shared sprint is already in progress in this room');
        }
      }

      const created = await tx.roomSprint.create({
        data: {
          studyRoomId: roomId,
          creatorId: userId,
          title: title?.trim() || null,
          targetDurationSeconds,
          elapsedSeconds: 0,
          status: 'ACTIVE',
          startedAt: now,
          resumedAt: now,
          deadline,
          version: 1,
          revision: 1,
        },
      });

      // Auto-join creator
      await tx.roomSprintParticipant.create({
        data: {
          sprintId: created.id,
          userId,
          status: 'JOINED',
          joinedAt: now,
        },
      });

      const snapshot = await this.getSprintSnapshot(created.id, tx);
      await emitSprintOutboxEvent(tx, roomId, snapshot);
      return snapshot;
    });
  },

  /**
   * Joins an active or paused room sprint.
   */
  async joinSprint(userId: string, sprintId: string): Promise<RoomSprintSnapshot> {
    const sprint = await prisma.roomSprint.findUnique({
      where: { id: sprintId },
    });

    if (!sprint) {
      throw new MessagingNotFoundError('Sprint not found');
    }

    if (!['ACTIVE', 'PAUSED'].includes(sprint.status)) {
      throw new MessagingConflictError('Cannot join a sprint that has ended');
    }

    // User must be an active participant in this study room
    if (!(await hasRoomAccess(sprint.studyRoomId, userId))) {
      throw new MessagingForbiddenError('You must join the study room before participating in its sprint');
    }

    return await prisma.$transaction(async (tx) => {
      await tx.roomSprintParticipant.upsert({
        where: {
          sprintId_userId: {
            sprintId,
            userId,
          },
        },
        create: {
          sprintId,
          userId,
          status: 'JOINED',
          joinedAt: new Date(),
        },
        update: {
          status: 'JOINED',
          leftAt: null,
        },
      });

      const snapshot = await this.getSprintSnapshot(sprintId, tx);
      await emitSprintOutboxEvent(tx, sprint.studyRoomId, snapshot);
      return snapshot;
    });
  },

  /**
   * Leaves a room sprint.
   */
  async leaveSprint(userId: string, sprintId: string): Promise<{ success: boolean }> {
    const sprint = await prisma.roomSprint.findUnique({
      where: { id: sprintId },
    });
    if (!sprint) return { success: true };

    const participant = await prisma.roomSprintParticipant.findUnique({
      where: {
        sprintId_userId: {
          sprintId,
          userId,
        },
      },
    });

    if (!participant || participant.status === 'LEFT') {
      return { success: true };
    }

    await prisma.$transaction(async (tx) => {
      await tx.roomSprintParticipant.update({
        where: {
          sprintId_userId: {
            sprintId,
            userId,
          },
        },
        data: {
          status: 'LEFT',
          leftAt: new Date(),
        },
      });

      const snapshot = await this.getSprintSnapshot(sprintId, tx);
      await emitSprintOutboxEvent(tx, sprint.studyRoomId, snapshot);
    });

    return { success: true };
  },

  /**
   * Pauses an active sprint with revision checking.
   */
  async pauseSprint(input: ControlSprintInput): Promise<RoomSprintSnapshot> {
    const { userId, sprintId, expectedRevision } = input;

    return await prisma.$transaction(async (tx) => {
      const sprint = await tx.roomSprint.findUnique({
        where: { id: sprintId },
      });

      if (!sprint) {
        throw new MessagingNotFoundError('Sprint not found');
      }

      await lockRooms(tx,[sprint.studyRoomId]);
      const latest = await tx.roomSprint.findUniqueOrThrow({where:{id:sprintId}});
      if (latest.revision !== sprint.revision) throw new MessagingConflictError('Sprint revision conflict');
      const isController = await hasRoomAccess(sprint.studyRoomId,userId,true,tx);
      if (!isController) {
        throw new MessagingForbiddenError('Only room controllers can pause the sprint');
      }

      if (sprint.revision !== expectedRevision) {
        throw new MessagingConflictError('Sprint revision conflict; please refresh sprint status');
      }

      if (sprint.status !== 'ACTIVE') {
        throw new MessagingConflictError(`Cannot pause sprint in status ${sprint.status}`);
      }

      const now = new Date();
      const lastActiveStart = sprint.resumedAt || sprint.startedAt;
      const additionalElapsed = Math.max(0, Math.floor((now.getTime() - lastActiveStart.getTime()) / 1000));
      const newElapsedSeconds = sprint.elapsedSeconds + additionalElapsed;

      await tx.roomSprint.update({
        where: { id: sprintId },
        data: {
          status: 'PAUSED',
          pausedAt: now,
          deadline: null,
          elapsedSeconds: newElapsedSeconds,
          revision: { increment: 1 },
        },
      });

      const snapshot = await this.getSprintSnapshot(sprintId, tx);
      await emitSprintOutboxEvent(tx, sprint.studyRoomId, snapshot);
      return snapshot;
    });
  },

  /**
   * Resumes a paused sprint with revision checking.
   */
  async resumeSprint(input: ControlSprintInput): Promise<RoomSprintSnapshot> {
    const { userId, sprintId, expectedRevision } = input;

    return await prisma.$transaction(async (tx) => {
      const sprint = await tx.roomSprint.findUnique({
        where: { id: sprintId },
      });

      if (!sprint) {
        throw new MessagingNotFoundError('Sprint not found');
      }

      await lockRooms(tx,[sprint.studyRoomId]);
      const latest = await tx.roomSprint.findUniqueOrThrow({where:{id:sprintId}});
      if (latest.revision !== sprint.revision) throw new MessagingConflictError('Sprint revision conflict');
      const isController = await hasRoomAccess(sprint.studyRoomId,userId,true,tx);
      if (!isController) {
        throw new MessagingForbiddenError('Only room controllers can resume the sprint');
      }

      if (sprint.revision !== expectedRevision) {
        throw new MessagingConflictError('Sprint revision conflict; please refresh sprint status');
      }

      if (sprint.status !== 'PAUSED') {
        throw new MessagingConflictError(`Cannot resume sprint in status ${sprint.status}`);
      }

      const now = new Date();
      const remainingSeconds = Math.max(0, sprint.targetDurationSeconds - sprint.elapsedSeconds);

      if (remainingSeconds <= 0) {
        return this.completeSprint(sprintId, tx);
      }

      const newDeadline = new Date(now.getTime() + remainingSeconds * 1000);

      await tx.roomSprint.update({
        where: { id: sprintId },
        data: {
          status: 'ACTIVE',
          resumedAt: now,
          pausedAt: null,
          deadline: newDeadline,
          revision: { increment: 1 },
        },
      });

      const snapshot = await this.getSprintSnapshot(sprintId, tx);
      await emitSprintOutboxEvent(tx, sprint.studyRoomId, snapshot);
      return snapshot;
    });
  },

  /**
   * Stops/cancels a sprint with revision checking.
   */
  async stopSprint(input: ControlSprintInput): Promise<RoomSprintSnapshot> {
    const { userId, sprintId, expectedRevision } = input;

    return await prisma.$transaction(async (tx) => {
      const sprint = await tx.roomSprint.findUnique({
        where: { id: sprintId },
      });

      if (!sprint) {
        throw new MessagingNotFoundError('Sprint not found');
      }

      await lockRooms(tx,[sprint.studyRoomId]);
      const latest = await tx.roomSprint.findUniqueOrThrow({where:{id:sprintId}});
      if (latest.revision !== sprint.revision) throw new MessagingConflictError('Sprint revision conflict');
      const isController = await hasRoomAccess(sprint.studyRoomId,userId,true,tx);
      if (!isController) {
        throw new MessagingForbiddenError('Only room controllers can stop the sprint');
      }

      if (sprint.revision !== expectedRevision) {
        throw new MessagingConflictError('Sprint revision conflict; please refresh sprint status');
      }

      if (!['ACTIVE', 'PAUSED'].includes(sprint.status)) {
        throw new MessagingConflictError('Sprint has already ended');
      }

      const now = new Date();

      await tx.roomSprint.update({
        where: { id: sprintId },
        data: {
          status: 'CANCELLED',
          endedAt: now,
          deadline: null,
          revision: { increment: 1 },
        },
      });

      const snapshot = await this.getSprintSnapshot(sprintId, tx);
      await emitSprintOutboxEvent(tx, sprint.studyRoomId, snapshot);
      return snapshot;
    });
  },

  /**
   * Atomically completes a sprint once and marks participants completed.
   */
  async completeSprint(sprintId: string, client?: Prisma.TransactionClient | typeof prisma): Promise<RoomSprintSnapshot> {
    const now = new Date();
    const execute = async (tx: Prisma.TransactionClient) => {
      const sprint = await tx.roomSprint.findUnique({
        where: { id: sprintId },
      });

      if (!sprint || ['COMPLETED', 'CANCELLED'].includes(sprint.status)) {
        return this.getSprintSnapshot(sprintId, tx);
      }

      await tx.roomSprint.update({
        where: { id: sprintId },
        data: {
          status: 'COMPLETED',
          endedAt: now,
          deadline: null,
          elapsedSeconds: sprint.targetDurationSeconds,
          revision: { increment: 1 },
        },
      });

      await tx.roomSprintParticipant.updateMany({
        where: {
          sprintId,
          status: 'JOINED',
        },
        data: {
          status: 'COMPLETED',
          completedAt: now,
        },
      });

      const snapshot = await this.getSprintSnapshot(sprintId, tx);
      await emitSprintOutboxEvent(tx, sprint.studyRoomId, snapshot);
      return snapshot;
    };

    if (client && '$transaction' in client === false) {
      return execute(client as Prisma.TransactionClient);
    }
    return prisma.$transaction(execute);
  },

  /**
   * Retrieves the authoritative sprint snapshot by sprintId.
   */
  async getSprintSnapshot(
    sprintId: string,
    client: Prisma.TransactionClient | typeof prisma = prisma
  ): Promise<RoomSprintSnapshot> {
    const sprint = await client.roomSprint.findUnique({
      where: { id: sprintId },
      include: {
        participants: {
          include: {
            user: {
              select: {
                id: true,
                name: true,
                username: true,
                image: true,
              },
            },
          },
          orderBy: { joinedAt: 'asc' },
        },
      },
    });

    if (!sprint) {
      throw new MessagingNotFoundError('Sprint not found');
    }

    const now = new Date();

    // Check if ACTIVE sprint has passed its deadline
    if (sprint.status === 'ACTIVE' && sprint.deadline && now >= sprint.deadline) {
      return this.completeSprint(sprintId, client);
    }

    let remainingSeconds = 0;
    if (sprint.status === 'ACTIVE' && sprint.deadline) {
      remainingSeconds = Math.max(0, Math.floor((sprint.deadline.getTime() - now.getTime()) / 1000));
    } else if (sprint.status === 'PAUSED') {
      remainingSeconds = Math.max(0, sprint.targetDurationSeconds - sprint.elapsedSeconds);
    }

    type ParticipantRow = {
      userId: string;
      status: string;
      joinedAt: Date | string | null;
      user?: {
        id: string;
        name: string | null;
        username: string | null;
        image: string | null;
      } | null;
    };

    const participants = ((sprint.participants || []) as ParticipantRow[]).map((p) => ({
      userId: p.user?.id || p.userId,
      name: p.user?.name || p.user?.username || 'Peer',
      username: p.user?.username || '',
      image: p.user?.image || '/undone-logo.svg',
      status: p.status,
      joinedAt: p.joinedAt ? (typeof p.joinedAt === 'string' ? p.joinedAt : p.joinedAt.toISOString()) : now.toISOString(),
    }));

    return {
      id: sprint.id,
      studyRoomId: sprint.studyRoomId,
      creatorId: sprint.creatorId,
      title: sprint.title,
      targetDurationSeconds: sprint.targetDurationSeconds,
      elapsedSeconds: sprint.elapsedSeconds,
      remainingSeconds,
      status: sprint.status as SprintStatus,
      startedAt: typeof sprint.startedAt === 'string' ? sprint.startedAt : sprint.startedAt.toISOString(),
      deadline: sprint.deadline ? (typeof sprint.deadline === 'string' ? sprint.deadline : sprint.deadline.toISOString()) : null,
      pausedAt: sprint.pausedAt ? (typeof sprint.pausedAt === 'string' ? sprint.pausedAt : sprint.pausedAt.toISOString()) : null,
      endedAt: sprint.endedAt ? (typeof sprint.endedAt === 'string' ? sprint.endedAt : sprint.endedAt.toISOString()) : null,
      version: sprint.version,
      revision: sprint.revision,
      participantCount: participants.filter((p) => p.status === 'JOINED' || p.status === 'COMPLETED').length,
      participants,
    };
  },

  /**
   * An event's timer needs nobody to start it: whoever asks first from `startsAt` on does. It always ends at `endsAt`,
   * and everybody in the room is on it. Stopped by a host, it stays stopped.
   */
  async joinEventSprint(roomId: string, userId: string): Promise<void> {
    await prisma.$transaction(async (tx) => {
      const now = new Date();
      const { startsAt, endsAt } = await tx.studyRoom.findUniqueOrThrow({ where: { id: roomId }, select: { startsAt: true, endsAt: true } });
      if (!startsAt || !endsAt || now < startsAt || now >= endsAt) return;
      await lockRooms(tx, [roomId]);
      const latest = await tx.roomSprint.findFirst({ where: { studyRoomId: roomId }, orderBy: { createdAt: 'desc' }, select: { id: true, status: true, deadline: true } });
      if (latest && (latest.status !== 'ACTIVE' || latest.deadline?.getTime() !== endsAt.getTime())) return;
      const sprintId = latest?.id ?? (await tx.roomSprint.create({
        data: {
          studyRoomId: roomId, creatorId: userId, targetDurationSeconds: Math.round((endsAt.getTime() - startsAt.getTime()) / 1000),
          status: 'ACTIVE', startedAt: startsAt, resumedAt: startsAt, deadline: endsAt,
        },
        select: { id: true },
      })).id;
      // Whoever left the timer keeps their row, so it does not pull them back in.
      const { count } = await tx.roomSprintParticipant.createMany({ data: { sprintId, userId }, skipDuplicates: true });
      if (count) await emitSprintOutboxEvent(tx, roomId, await this.getSprintSnapshot(sprintId, tx));
    });
  },

  /**
   * Retrieves the current active or latest sprint for a study room.
   */
  async getCurrentRoomSprint(roomId: string): Promise<RoomSprintSnapshot | null> {
    const latestSprint = await prisma.roomSprint.findFirst({
      where: {
        studyRoomId: roomId,
      },
      orderBy: { createdAt: 'desc' },
      select: { id: true, status: true, deadline: true },
    });

    if (!latestSprint) {
      return null;
    }

    const now = new Date();
    if (latestSprint.status === 'ACTIVE' && latestSprint.deadline && now >= latestSprint.deadline) {
      return this.completeSprint(latestSprint.id);
    }

    return this.getSprintSnapshot(latestSprint.id);
  },
};
