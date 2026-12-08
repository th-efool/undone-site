import { describe, it, expect } from 'vitest';
import { ROOM_PERMISSION_MATRIX, roleCan, outranks, effectiveRoomRole, type RoomAction } from '../permissions';
import type { RoomRole } from '../contracts';

const ROLES: RoomRole[] = ['OWNER', 'MODERATOR', 'HOST', 'PARTICIPANT', 'VIEWER'];
const MEMBERS: RoomRole[] = ['OWNER', 'MODERATOR', 'HOST', 'PARTICIPANT'];

// Expected matrix, written out independently of the implementation (plan section 3).
const EXPECTED: Record<RoomAction, RoomRole[]> = {
  'room.join': ROLES,
  'room.chat': MEMBERS,
  'sprint.join': MEMBERS,
  'goal.publish': MEMBERS,
  'environment.control': ['OWNER', 'MODERATOR', 'HOST'],
  'sprint.control': ['OWNER', 'MODERATOR', 'HOST'],
  'participant.remove': ['OWNER', 'MODERATOR'],
  'participant.ban': ['OWNER', 'MODERATOR'],
  'role.assignHost': ['OWNER', 'MODERATOR'],
  'role.assignModerator': ['OWNER'],
  'invite.manage': ['OWNER', 'MODERATOR'],
  'room.edit': ['OWNER'],
  'room.lifecycle': ['OWNER'],
  'audit.view': ['OWNER', 'MODERATOR'],
  'controllers.view': ['OWNER', 'MODERATOR'],
  'ownership.transfer': ['OWNER'],
};

describe('room permission matrix', () => {
  it('covers every action', () => {
    expect(Object.keys(ROOM_PERMISSION_MATRIX).sort()).toEqual(Object.keys(EXPECTED).sort());
  });

  const cases = (Object.keys(EXPECTED) as RoomAction[]).flatMap((action) =>
    ROLES.map((role) => [role, action, EXPECTED[action].includes(role)] as const)
  );
  it.each(cases)('%s on %s -> %s', (role, action, allowed) => {
    expect(roleCan(role, action)).toBe(allowed);
  });

  it('denies a missing role', () => {
    expect(roleCan(null, 'room.chat')).toBe(false);
  });

  it('ranks strictly', () => {
    expect(outranks('OWNER', 'MODERATOR')).toBe(true);
    expect(outranks('MODERATOR', 'HOST')).toBe(true);
    expect(outranks('MODERATOR', 'MODERATOR')).toBe(false);
    expect(outranks('HOST', 'PARTICIPANT')).toBe(true);
    expect(outranks('PARTICIPANT', 'VIEWER')).toBe(false);
  });

  it('maps platform admins to OWNER and cohort governors to at least MODERATOR', () => {
    const base = { isOwner: false, isPlatformAdmin: false, isCohortGovernor: false };
    expect(effectiveRoomRole({ ...base, role: 'PARTICIPANT', isPlatformAdmin: true })).toBe('OWNER');
    expect(effectiveRoomRole({ ...base, role: 'HOST', isCohortGovernor: true })).toBe('MODERATOR');
    expect(effectiveRoomRole({ ...base, role: 'HOST' })).toBe('HOST');
  });
});
