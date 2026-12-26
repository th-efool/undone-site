import 'server-only';
import { randomBytes } from 'node:crypto';
import type { Prisma } from '@/generated/prisma/client';
import { prisma } from '@/src/server/infrastructure/db/postgres/client';
import { lockRooms } from './room-access';
import { emitRoomChange } from './room-change';
import { studyroomPolicy, type RoomEntity } from './studyroom.policy';
import {
  ROOM_LISTINGS,
  buildRoomInvitePath,
  type RoomInviteDTO,
  type RoomListing,
  RoomNotFoundError,
  RoomValidationError,
} from '@/src/modules/studyroom/shared/studyroom/contracts';

/** 24 url-safe characters (144 bits). */
export function generateInviteCode(): string {
  return randomBytes(18).toString('base64url');
}

/** The address of a link-only room is its key, so nobody can guess it (128 bits). */
export function generateSecretSlug(): string {
  return randomBytes(16).toString('hex');
}

/** A new link is a new invitation: whoever gets it may come, also somebody who was removed before. Bans stay. */
export async function forgetRemovals(tx: Prisma.TransactionClient, roomId: string): Promise<void> {
  await tx.roomRestriction.deleteMany({ where: { studyRoomId: roomId, action: 'REMOVE' } });
}

const hasSecretLink = (listing: string) => listing === 'PRIVATE' || listing === 'UNLISTED';

export function normalizeListing(listing: unknown): RoomListing {
  if (typeof listing === 'string') {
    const upper = listing.toUpperCase();
    if (upper === 'PUBLIC') return 'LISTED'; // legacy alias
    if ((ROOM_LISTINGS as readonly string[]).includes(upper)) return upper as RoomListing;
  }
  throw new RoomValidationError(`Listing must be one of ${ROOM_LISTINGS.join(', ')}`);
}

export const roomInviteService = {
  /** Current invite link of a private or link-only room. Owner and moderators only. */
  async getInvite(roomId: string, actorUserId: string): Promise<RoomInviteDTO> {
    const room = await prisma.studyRoom.findUnique({ where: { id: roomId } });
    if (!room) throw new RoomNotFoundError();
    const actor = await studyroomPolicy.resolveUserRoomRole(room as unknown as RoomEntity, actorUserId);
    studyroomPolicy.assertRoleCan(actor, 'invite.manage', 'Only the owner or moderators can see the invite link');
    if (!hasSecretLink(room.listing)) {
      throw new RoomValidationError('Everybody can find this room, so it has no secret link');
    }
    if (room.listing === 'UNLISTED') {
      return { inviteCode: null, path: buildRoomInvitePath(room.slug || room.id, null) };
    }
    if (room.inviteCode) {
      return { inviteCode: room.inviteCode, path: buildRoomInvitePath(room.slug || room.id, room.inviteCode) };
    }
    // Legacy PRIVATE row without a code: mint one.
    return this.rotateInvite(roomId, actorUserId);
  },

  /** Replace the link: the code of a private room, the address of a link-only one. The old link stops working; existing admissions are kept. */
  async rotateInvite(roomId: string, actorUserId: string): Promise<RoomInviteDTO> {
    return prisma.$transaction(async (tx) => {
      await lockRooms(tx, [roomId]);
      const room = await tx.studyRoom.findUnique({ where: { id: roomId } });
      if (!room) throw new RoomNotFoundError();
      const actor = await studyroomPolicy.resolveUserRoomRole(room as unknown as RoomEntity, actorUserId, undefined, tx);
      studyroomPolicy.assertRoleCan(actor, 'invite.manage', 'Only the owner or moderators can reset the invite link');
      if (!hasSecretLink(room.listing)) {
        throw new RoomValidationError('Everybody can find this room, so it has no secret link');
      }
      const fresh = room.listing === 'UNLISTED' ? { slug: generateSecretSlug() } : { inviteCode: generateInviteCode() };
      const { slug, inviteCode } = { slug: room.slug || room.id, inviteCode: null, ...fresh };
      await tx.studyRoom.update({ where: { id: roomId }, data: fresh });
      await forgetRemovals(tx, roomId);
      await tx.roomAuditLog.create({
        data: { studyRoomId: roomId, actorId: actorUserId, action: 'INVITE_ROTATED' },
      });
      await emitRoomChange(tx, roomId, 'room.governance.changed', { roomId, kind: 'INVITE_ROTATED' });
      return { inviteCode, path: buildRoomInvitePath(slug, inviteCode) };
    });
  },
};
