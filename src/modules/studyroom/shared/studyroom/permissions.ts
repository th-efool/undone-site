/**
 * Single source of truth for study room authority. Client-safe.
 * Server enforcement (studyroom.policy / room-governance.service) and UI gating both read this table.
 */
import type { DelegatedRoomRole, RoomRole } from './contracts';

export type RoomAction =
  | 'room.join'
  | 'room.chat'
  | 'sprint.join'
  | 'goal.publish'
  | 'environment.control'
  | 'sprint.control'
  | 'participant.remove'
  | 'participant.ban'
  | 'role.assignHost'
  | 'role.assignModerator'
  | 'invite.manage'
  | 'room.edit'
  | 'room.lifecycle'
  | 'audit.view'
  | 'controllers.view'
  | 'ownership.transfer';

const MEMBERS: readonly RoomRole[] = ['OWNER', 'MODERATOR', 'HOST', 'PARTICIPANT'];
const CONTROLLERS: readonly RoomRole[] = ['OWNER', 'MODERATOR', 'HOST'];
const MANAGERS: readonly RoomRole[] = ['OWNER', 'MODERATOR'];
const OWNER_ONLY: readonly RoomRole[] = ['OWNER'];

export const ROOM_PERMISSION_MATRIX: Readonly<Record<RoomAction, readonly RoomRole[]>> = {
  // Joining is decided by eligibility, not role: every signed-in role may attempt it.
  'room.join': ['OWNER', 'MODERATOR', 'HOST', 'PARTICIPANT', 'VIEWER'],
  'room.chat': MEMBERS,
  'sprint.join': MEMBERS,
  'goal.publish': MEMBERS,
  'environment.control': CONTROLLERS,
  'sprint.control': CONTROLLERS,
  'participant.remove': MANAGERS,
  'participant.ban': MANAGERS,
  'role.assignHost': MANAGERS,
  'role.assignModerator': OWNER_ONLY,
  'invite.manage': MANAGERS,
  'room.edit': OWNER_ONLY,
  'room.lifecycle': OWNER_ONLY,
  'audit.view': MANAGERS,
  'controllers.view': MANAGERS,
  'ownership.transfer': OWNER_ONLY,
};

export const ROLE_RANK: Readonly<Record<RoomRole, number>> = {
  OWNER: 4,
  MODERATOR: 3,
  HOST: 2,
  PARTICIPANT: 1,
  VIEWER: 1,
};

export function roleCan(role: RoomRole | null | undefined, action: RoomAction): boolean {
  return Boolean(role) && ROOM_PERMISSION_MATRIX[action].includes(role as RoomRole);
}

/** Strict rank comparison used for remove / ban / role revocation. */
export function outranks(actor: RoomRole, target: RoomRole): boolean {
  return ROLE_RANK[actor] > ROLE_RANK[target];
}

/** Which delegated-role action governs granting or revoking `role`. */
export function roleActionFor(role: 'HOST' | 'MODERATOR'): RoomAction {
  return role === 'HOST' ? 'role.assignHost' : 'role.assignModerator';
}

/** A helper row waits as HOST_ASKED or MODERATOR_ASKED until the person says yes, and gives no power before. */
export const askedFor = (role: DelegatedRoomRole) => `${role}_ASKED`;
export function askedRole(role: string | null | undefined): DelegatedRoomRole | null {
  return role === 'HOST_ASKED' ? 'HOST' : role === 'MODERATOR_ASKED' ? 'MODERATOR' : null;
}

export interface RoleResolutionLike {
  role: RoomRole;
  isOwner: boolean;
  isPlatformAdmin: boolean;
  isCohortGovernor: boolean;
}

/** Role used for permission checks: platform admins act as OWNER, cohort governors as at least MODERATOR. */
export function effectiveRoomRole(resolved: RoleResolutionLike): RoomRole {
  if (resolved.isOwner || resolved.isPlatformAdmin) return 'OWNER';
  if (resolved.isCohortGovernor && ROLE_RANK[resolved.role] < ROLE_RANK.MODERATOR) return 'MODERATOR';
  return resolved.role;
}
