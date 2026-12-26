/** @vitest-environment jsdom */
import React from 'react';
import { render, screen, fireEvent, cleanup, waitFor } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import type { RoomCapabilities, RoomRole } from '@/src/modules/studyroom/shared/studyroom/contracts';
import { ParticipantActionsMenu } from '../room/components/ParticipantActionsMenu';
import { LeaveRoomDialog } from '../room/components/LeaveRoomDialog';
import { RoomInvitePanel } from '../components/RoomInvitePanel';

const repo = vi.hoisted(() => ({
  getRoomInvite: vi.fn(),
  rotateRoomInvite: vi.fn(),
}));
vi.mock('@/src/client/repositories/studyRoomRepository', () => ({ studyRoomRepository: repo }));

const base: RoomCapabilities = {
  canJoin: true, canEditRoom: false, canControlEnvironment: false, canManageParticipants: false,
  canTransferOwnership: false, canChangeLifecycle: false, canManageRoles: false,
  canAssignHost: false, canAssignModerator: false, canManageInvites: false, canViewAudit: false, canStepDown: false,
  eligibilityReason: 'ELIGIBLE',
};
const CAPS: Record<'OWNER' | 'MODERATOR' | 'HOST' | 'PARTICIPANT', RoomCapabilities> = {
  OWNER: { ...base, canEditRoom: true, canManageParticipants: true, canTransferOwnership: true, canChangeLifecycle: true,
    canManageRoles: true, canAssignHost: true, canAssignModerator: true, canManageInvites: true, canViewAudit: true, canStepDown: true },
  MODERATOR: { ...base, canManageParticipants: true, canAssignHost: true, canManageInvites: true, canViewAudit: true },
  HOST: { ...base, canControlEnvironment: true },
  PARTICIPANT: base,
};

const ITEMS = ['Ask to be host', 'Make host', 'Take back host', 'Ask to be moderator', 'Make moderator', 'Take back moderator', 'Hand over the room', 'Remove', 'Ban'];

function menuItems(viewer: keyof typeof CAPS, target: RoomRole): string[] {
  render(
    <ParticipantActionsMenu
      roomSlug="den"
      targetUserId="t1"
      targetName="Target"
      targetRole={target}
      capabilities={CAPS[viewer]}
      roomRevision={4}
      canManageParticipants={CAPS[viewer].canManageParticipants}
      canManageRoles={CAPS[viewer].canManageRoles}
    />
  );
  const trigger = screen.queryByLabelText('Moderation actions for Target');
  if (!trigger) return [];
  fireEvent.click(trigger);
  return ITEMS.filter((label) => screen.queryByText(label));
}

describe('ParticipantActionsMenu role matrix (SR-12)', () => {
  afterEach(cleanup);

  it.each([
    ['OWNER', 'PARTICIPANT', ['Ask to be host', 'Ask to be moderator', 'Hand over the room', 'Remove', 'Ban']],
    ['OWNER', 'HOST', ['Take back host', 'Make moderator', 'Hand over the room', 'Remove', 'Ban']],
    ['OWNER', 'MODERATOR', ['Make host', 'Take back moderator', 'Hand over the room', 'Remove', 'Ban']],
    ['OWNER', 'OWNER', []],
    ['MODERATOR', 'PARTICIPANT', ['Ask to be host', 'Remove', 'Ban']],
    ['MODERATOR', 'HOST', ['Take back host', 'Remove', 'Ban']],
    ['MODERATOR', 'MODERATOR', []],
    ['HOST', 'PARTICIPANT', []],
    ['PARTICIPANT', 'PARTICIPANT', []],
  ] as const)('%s viewing a %s sees %j', (viewer, target, expected) => {
    expect(menuItems(viewer, target)).toEqual(expected);
  });

  it('asks before a ban', async () => {
    const fetchMock = vi.fn(async () => Response.json({ success: true }));
    vi.stubGlobal('fetch', fetchMock);
    menuItems('OWNER', 'PARTICIPANT');
    fireEvent.click(screen.getByText('Ban'));
    expect(screen.getByRole('dialog', { name: 'Ban Target?' })).toBeTruthy();
    fireEvent.click(screen.getByText('Cancel'));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(fetchMock).not.toHaveBeenCalled();
    fireEvent.click(screen.getByLabelText('Moderation actions for Target'));
    fireEvent.click(screen.getByText('Ban'));
    fireEvent.click(screen.getByText('Ban'));
    await waitFor(() => expect(fetchMock).toHaveBeenCalledWith('/api/studyroom/den/restrictions', expect.objectContaining({ method: 'POST' })));
    vi.unstubAllGlobals();
  });

  it('offers ownership with the current revision', async () => {
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({ transfer: {} }), { status: 201 }));
    vi.stubGlobal('fetch', fetchMock);
    const onSuccess = vi.fn();
    render(
      <ParticipantActionsMenu roomSlug="den" targetUserId="t1" targetName="Target" targetRole="PARTICIPANT"
        capabilities={CAPS.OWNER} roomRevision={4} canManageParticipants canManageRoles onActionSuccess={onSuccess} />
    );
    fireEvent.click(screen.getByLabelText('Moderation actions for Target'));
    fireEvent.click(screen.getByText('Hand over the room'));
    await waitFor(() => expect(onSuccess).toHaveBeenCalled());
    expect(fetchMock).toHaveBeenCalledWith('/api/studyroom/den/ownership-transfers', expect.objectContaining({
      method: 'POST', body: JSON.stringify({ recipientUserId: 't1', expectedRevision: 4 }),
    }));
    vi.unstubAllGlobals();
  });
});

describe('LeaveRoomDialog owner hand-over (SR-13)', () => {
  afterEach(cleanup);

  it('shows the plain dialog to non-owners', () => {
    render(<LeaveRoomDialog open onStay={vi.fn()} onLeave={vi.fn()} />);
    expect(screen.getByText('Leave room')).toBeTruthy();
    expect(screen.queryByText('Hand over & leave')).toBeNull();
  });

  it.each([
    ['', null],
    ['p1', 'p1'],
  ])('hands over once to the chosen person, or lets the server pick (%j)', async (choice, expected) => {
    const onHandOver = vi.fn(async () => {});
    render(
      <LeaveRoomDialog open onStay={vi.fn()} onLeave={vi.fn()} ownerHandover={{
        candidates: [{ userId: 'm1', name: 'Mia', role: 'MODERATOR' }, { userId: 'p1', name: 'Pat', role: 'PARTICIPANT' }],
        onHandOverAndLeave: onHandOver,
      }} />
    );
    expect(screen.getByText('Leave (stay owner)')).toBeTruthy();
    fireEvent.change(screen.getByLabelText('New owner'), { target: { value: choice } });
    fireEvent.click(screen.getByText('Hand over & leave'));
    await waitFor(() => expect(onHandOver).toHaveBeenCalledWith(expected));
    // The room is closing now, so a second tap must do nothing.
    fireEvent.click(screen.getByText('Handing over'));
    expect(onHandOver).toHaveBeenCalledTimes(1);
  });

  it('shows the server error when no successor exists', async () => {
    render(
      <LeaveRoomDialog open onStay={vi.fn()} onLeave={vi.fn()} ownerHandover={{
        candidates: [],
        onHandOverAndLeave: async () => { throw new Error('No eligible successor is available. Close the room instead.'); },
      }} />
    );
    fireEvent.click(screen.getByText('Hand over & leave'));
    expect((await screen.findByRole('alert')).textContent).toContain('No eligible successor');
  });
});

describe('RoomInvitePanel (SR-14)', () => {
  beforeEach(() => {
    repo.getRoomInvite.mockResolvedValue({ inviteCode: 'OLD', path: '/studyroom/den?invite=OLD' });
    repo.rotateRoomInvite.mockResolvedValue({ inviteCode: 'NEW', path: '/studyroom/den?invite=NEW' });
  });
  afterEach(cleanup);

  it('shows the link and resets it after confirmation', async () => {
    render(<RoomInvitePanel roomSlug="den" />);
    const input = (await screen.findByLabelText('Invite link', { selector: 'input' })) as HTMLInputElement;
    expect(input.value).toContain('/studyroom/den?invite=OLD');
    fireEvent.click(screen.getByText('Reset invite link'));
    fireEvent.click(screen.getByText('Reset link'));
    await waitFor(() => expect(input.value).toContain('invite=NEW'));
    expect(repo.rotateRoomInvite).toHaveBeenCalledWith('den');
  });

  it('surfaces a permission error', async () => {
    repo.getRoomInvite.mockRejectedValueOnce(new Error('Only the owner or moderators can see the invite link'));
    render(<RoomInvitePanel roomSlug="den" />);
    expect((await screen.findByRole('alert')).textContent).toContain('Only the owner or moderators');
  });
});
