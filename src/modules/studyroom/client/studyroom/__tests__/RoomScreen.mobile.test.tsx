/** @vitest-environment jsdom */
import React from 'react';
import { render, screen, fireEvent, cleanup, act } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { studyRoomRepository } from '@/src/client/repositories/studyRoomRepository';
import { RoomScreen } from '../room/RoomScreen';

const pushSpy = vi.fn();

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: pushSpy, replace: vi.fn() }) }));
vi.mock('next-auth/react', () => ({
  useSession: () => ({ data: { user: { id: 'me', name: 'Lena', image: null } }, status: 'authenticated' }),
}));

async function enterRoom(owner: boolean) {
  vi.spyOn(studyRoomRepository, 'getBootstrap').mockResolvedValue({
    room: { id: 'r', slug: 'library', title: 'Library' },
    viewer: { isJoined: true, userId: 'me', role: owner ? 'OWNER' : 'PARTICIPANT' },
    capabilities: { canJoin: true, canManageParticipants: owner, canControlEnvironment: owner, canEditRoom: owner, canStepDown: owner },
  } as Awaited<ReturnType<typeof studyRoomRepository.getBootstrap>>);
  await act(async () => {
    render(<RoomScreen roomSlug="library" />);
  });
}

const press = (name: string | RegExp) => fireEvent.click(screen.getByRole('button', { name }));

describe('RoomScreen on a phone', () => {
  beforeEach(() => {
    localStorage.clear();
    pushSpy.mockClear();
    vi.stubGlobal('matchMedia', () => ({ matches: true, addEventListener: vi.fn(), removeEventListener: vi.fn() }));
    vi.spyOn(studyRoomRepository, 'joinRoom').mockResolvedValue({ success: true, generation: 1 } as Awaited<
      ReturnType<typeof studyRoomRepository.joinRoom>
    >);
  });

  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it.each([
    ['Tasks', 'Tasks'],
    [/^People$/, /^People · \d+$/],
    ['Chat', 'Chat'],
    ['Music', 'Music'],
    ['Scene', 'Scene'],
  ])('opens and closes the %s sheet from the bottom bar', async (button, title) => {
    await enterRoom(true);
    press(button);
    const sheet = screen.getByRole('dialog', { name: title });
    expect(sheet.closest('[inert]')).toBeNull();

    fireEvent.keyDown(sheet, { key: 'Escape' });
    // Chat and Music stay mounted but unreachable, so drafts and playback survive.
    expect(!sheet.isConnected || sheet.closest('[inert]') !== null).toBe(true);
  });

  it('offers room management to the owner only', async () => {
    await enterRoom(true);
    press('Room menu');
    expect(screen.getByRole('button', { name: 'Manage room' })).toBeTruthy();
    cleanup();

    await enterRoom(false);
    press('Room menu');
    expect(screen.queryByRole('button', { name: 'Manage room' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Timer settings' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Sound mixer' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Room info' })).toBeTruthy();
  });

  it('does not let a member change the shared scene', async () => {
    await enterRoom(false);
    press('Scene');
    expect(screen.queryByRole('radiogroup')).toBeNull();
    expect(screen.getByText('Everyone sees the same scene. Only a host can change it.')).toBeTruthy();
  });

  it('confirms before an owner leaves', async () => {
    await enterRoom(true);
    press('Leave room');
    expect(pushSpy).not.toHaveBeenCalled();
    expect(screen.getByRole('dialog', { name: 'Leave this room?' })).toBeTruthy();
  });

  it('has one timer button that starts and pauses', async () => {
    await enterRoom(false);
    press('Start timer');
    expect(screen.getByRole('button', { name: 'Pause timer' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Start timer' })).toBeNull();
  });
});
