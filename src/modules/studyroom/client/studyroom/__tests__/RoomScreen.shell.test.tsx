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
    room: { id: 'r', slug: 'library', title: 'Library', rules: 'Mic muted.' },
    viewer: { isJoined: true, userId: 'me', role: owner ? 'OWNER' : 'PARTICIPANT' },
    capabilities: { canJoin: true, canManageParticipants: owner, canControlEnvironment: owner, canEditRoom: owner, canStepDown: owner },
  } as Awaited<ReturnType<typeof studyRoomRepository.getBootstrap>>);
  await act(async () => {
    render(<RoomScreen roomSlug="library" />);
  });
}

const press = (name: string | RegExp) => fireEvent.click(screen.getByRole('button', { name }));
const PEOPLE = /^People, \d+ studying now$/;

describe('RoomScreen', () => {
  beforeEach(() => {
    localStorage.clear();
    pushSpy.mockClear();
    vi.spyOn(studyRoomRepository, 'joinRoom').mockResolvedValue({ success: true, generation: 1 } as Awaited<
      ReturnType<typeof studyRoomRepository.joinRoom>
    >);
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it('names the room and says when nobody else is in it', async () => {
    await enterRoom(false);
    expect(screen.getByRole('heading', { level: 1, name: 'Library' })).toBeTruthy();
    expect(screen.getByRole('button', { name: PEOPLE }).textContent).toContain('Just you');
  });

  it.each([
    ['Tasks', 'Tasks'],
    [PEOPLE, 'Just you so far'],
    ['Chat', 'Chat'],
    ['Sound', 'Sound'],
    ['Scene', 'Scene'],
    ['More', 'Library'],
  ])('opens %s and closes it with Escape', async (button, title) => {
    await enterRoom(true);
    press(button);
    const sheet = screen.getByRole('dialog', { name: title });
    expect(sheet.closest('[inert]')).toBeNull();

    fireEvent.keyDown(sheet, { key: 'Escape' });
    // Chat and Sound stay mounted but unreachable, so drafts and playback survive.
    expect(!sheet.isConnected || sheet.closest('[inert]') !== null).toBe(true);
  });

  it('shows one panel at a time and the same button closes it', async () => {
    await enterRoom(false);
    press('Tasks');
    press(PEOPLE);
    expect(screen.queryByRole('dialog', { name: 'Tasks' })).toBeNull();
    expect(screen.getByRole('dialog', { name: 'Just you so far' })).toBeTruthy();
    press(PEOPLE);
    expect(screen.queryByRole('dialog', { name: 'Just you so far' })).toBeNull();
  });

  it('keeps the goal draft, the tasks and the chat draft when panels close', async () => {
    await enterRoom(false);
    press('Tasks');
    fireEvent.change(screen.getByLabelText('Goal'), { target: { value: 'Write Chapter 1' } });
    fireEvent.change(screen.getByLabelText('New task'), { target: { value: 'Draft outline' } });
    press('Add task');
    press('Tasks');
    press('Tasks');
    expect((screen.getByLabelText('Goal') as HTMLInputElement).value).toBe('Write Chapter 1');
    expect(screen.getByRole('checkbox', { name: 'Draft outline' })).toBeTruthy();

    press('Chat');
    fireEvent.change(screen.getByLabelText('Write a message'), { target: { value: 'half a thought' } });
    press('Chat');
    press('Chat');
    expect((screen.getByLabelText('Write a message') as HTMLInputElement).value).toBe('half a thought');
  });

  it('keeps a private goal out of the people list until it is shared', async () => {
    await enterRoom(false);
    const inPeopleList = () => screen.getByTestId('participant-row-me').textContent?.includes('Secret plan');

    press('Tasks');
    fireEvent.change(screen.getByLabelText('Goal'), { target: { value: 'Secret plan' } });
    fireEvent.blur(screen.getByLabelText('Goal'));
    press(PEOPLE);
    expect(inPeopleList()).toBe(false);

    press('Tasks');
    fireEvent.click(screen.getByLabelText(/Show to the room/));
    press(PEOPLE);
    expect(inPeopleList()).toBe(true);

    press('Tasks');
    fireEvent.click(screen.getByLabelText(/Show to the room/));
    press(PEOPLE);
    expect(inPeopleList()).toBe(false);
  });

  it('offers room management to the owner only', async () => {
    await enterRoom(true);
    press('More');
    press('Manage room');
    expect(screen.getByRole('dialog', { name: 'Manage room' })).toBeTruthy();
    cleanup();

    await enterRoom(false);
    press('More');
    expect(screen.queryByRole('button', { name: 'Manage room' })).toBeNull();
    press('About this room');
    expect(screen.getByText('Mic muted.')).toBeTruthy();
  });

  it('does not let a member change the shared scene, sound or music', async () => {
    await enterRoom(false);
    press('Scene');
    expect(screen.queryByRole('radio')).toBeNull();
    expect(screen.getByText('Everyone sees the same scene. Only a host can change it.')).toBeTruthy();
    press('Sound');
    expect(screen.queryByRole('radio')).toBeNull();
    expect(screen.queryByLabelText('Music link')).toBeNull();
  });

  it('keeps the same music player while panels open and close', async () => {
    await enterRoom(true);
    press('Sound');
    fireEvent.change(screen.getByLabelText('Music link'), {
      target: { value: 'https://www.youtube.com/watch?v=jfKfPfyJRdk' },
    });
    press('Add');
    const player = screen.getByTitle('Room music (YouTube)');
    press('Close Sound');
    press('Tasks');
    expect(screen.getByTitle('Room music (YouTube)')).toBe(player);
  });

  it('has one timer button that starts and pauses', async () => {
    await enterRoom(false);
    press('Start timer');
    expect(screen.queryByRole('button', { name: 'Start timer' })).toBeNull();
    press('Pause timer');
    expect(screen.getByRole('button', { name: 'Resume timer' })).toBeTruthy();
  });

  it('leaves in one tap when nothing would be lost, even for an owner alone', async () => {
    await enterRoom(true);
    press('Leave room');
    expect(pushSpy).toHaveBeenCalledWith('/studyroom');
    expect(screen.getByTestId('room-leaving-stage')).toBeTruthy();
  });

  it('asks before leaving a running timer', async () => {
    await enterRoom(false);
    press('Start timer');
    press('Leave room');
    expect(pushSpy).not.toHaveBeenCalled();
    expect(screen.getByRole('dialog', { name: 'Leave this room?' })).toBeTruthy();
  });
});
