/** @vitest-environment jsdom */
import React from 'react';
import { screen, fireEvent, cleanup, act, within } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { studyRoomRepository } from '@/src/client/repositories/studyRoomRepository';
import { RoomScreen } from '../room/RoomScreen';
import { renderWithClient } from './withClient';

const pushSpy = vi.fn();

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: pushSpy, replace: vi.fn() }) }));
vi.mock('next-auth/react', () => ({
  useSession: () => ({ data: { user: { id: 'me', name: 'Lena', image: null } }, status: 'authenticated' }),
}));

const seat = (userId: string, role = 'PARTICIPANT') => ({ id: userId, userId, name: userId, username: userId, image: '', role, joinedAt: new Date().toISOString(), tabCount: 1, publicGoal: null });
const PROGRESS = { totalMinutes: 90, todayMinutes: 25, todayRounds: 1, streak: 3, longestStreak: 9, week: [] };

async function enterRoom({ owner = false, slug = 'den', others = [] as string[], guest = false, more = {} as object } = {}) {
  vi.stubGlobal('fetch', vi.fn(async (url: string) => {
    if (url.includes('/roster')) return Response.json([seat('me', owner ? 'OWNER' : 'PARTICIPANT'), ...others.map((id) => seat(id))]);
    if (url.includes('/progress')) return Response.json(guest ? null : PROGRESS);
    if (url.includes('/messages')) return Response.json([]);
    return Response.json({});
  }));
  vi.spyOn(studyRoomRepository, 'getBootstrap').mockResolvedValue({
    room: { id: 'r', slug, title: 'Den', rules: 'Mic muted.', ownerId: slug === 'den' ? 'someone' : null },
    viewer: { isJoined: true, userId: 'me', role: owner ? 'OWNER' : 'PARTICIPANT' },
    channelId: 'c', chatGeneration: 1,
    capabilities: { canJoin: true, canManageParticipants: owner, canManageRoles: owner, canControlEnvironment: owner, canEditRoom: owner, canStepDown: owner },
    ...more,
  } as unknown as Awaited<ReturnType<typeof studyRoomRepository.getBootstrap>>);
  await act(async () => { renderWithClient(<RoomScreen roomSlug={slug} />); });
}

const dock = (name: string | RegExp) => fireEvent.click(within(screen.getByRole('navigation', { name: 'Room tools' })).getByRole('button', { name }));
const press = (name: string | RegExp) => fireEvent.click(screen.getByRole('button', { name }));
const panel = (name: string) => screen.queryByRole('region', { name });
const addTask = (title: string) => {
  fireEvent.change(screen.getByLabelText('Add a task'), { target: { value: title } });
  fireEvent.submit(screen.getByLabelText('Add a task').closest('form')!);
};

describe('RoomScreen', () => {
  beforeEach(() => {
    localStorage.clear();
    pushSpy.mockClear();
    vi.spyOn(studyRoomRepository, 'joinRoom').mockResolvedValue({ success: true, generation: 1 } as Awaited<ReturnType<typeof studyRoomRepository.joinRoom>>);
    vi.spyOn(studyRoomRepository, 'updateRoomGoal').mockResolvedValue({ success: true, publicGoal: null });
  });

  afterEach(() => {
    cleanup();
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('opens with the clock, progress, timer and to-do, and nothing to fill in first', async () => {
    await enterRoom();
    expect(screen.getByRole('heading', { level: 1, name: 'Den' })).toBeTruthy();
    for (const name of ['Progress', 'Pomodoro', 'To-do']) expect(panel(name)).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Close the clock' })).toBeTruthy();
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(await screen.findByText('Level 2')).toBeTruthy();
  });

  it.each([
    [{ askedToHelp: 'HOST' }, 'Yes', '/api/studyroom/r/controllers/me', 'PUT'],
    [{ askedToHelp: 'HOST' }, 'No, thanks', '/api/studyroom/r/controllers/me', 'DELETE'],
    [{ pendingTransfer: { id: 't', recipientId: 'me', status: 'PENDING' } }, 'No, thanks', '/api/studyroom/r/ownership-transfers/t', 'DELETE'],
  ])('takes a yes or a no to %j', async (more, button, url, method) => {
    await enterRoom({ more });
    await act(async () => { press(button); });
    expect(fetch).toHaveBeenCalledWith(url, expect.objectContaining({ method }));
  });

  it('shows several panels at once, closes each from the dock, and remembers them', async () => {
    await enterRoom();
    dock('Calendar');
    dock(/^People/);
    expect(panel('Just you so far')).toBeTruthy();
    expect(panel('Progress')).toBeTruthy();
    dock('Progress');
    expect(panel('Progress')).toBeNull();
    cleanup();

    await enterRoom();
    expect(panel('Progress')).toBeNull();
    expect(panel('Just you so far')).toBeTruthy();
  });

  it('keeps tasks and a half-written message when panels close', async () => {
    await enterRoom();
    addTask('Draft outline');
    dock('To-do');
    dock('To-do');
    expect(screen.getByRole('checkbox', { name: 'Done: Draft outline' })).toBeTruthy();

    dock('Chat');
    fireEvent.change(screen.getByLabelText('Write a message'), { target: { value: 'half a thought' } });
    dock('Chat');
    dock('Chat');
    expect((screen.getByLabelText('Write a message') as HTMLInputElement).value).toBe('half a thought');
  });

  it('tells the room what I am on only after I switch it on', async () => {
    await enterRoom();
    addTask('Secret plan');
    fireEvent.click(screen.getByRole('button', { name: 'Secret plan', pressed: true }));
    dock(/^People/);
    if (!screen.queryByLabelText('Show the room what I’m on')) press('Secret plan');
    const inPeopleList = () => screen.getByTestId('participant-row-me').textContent?.includes('Secret plan');
    expect(inPeopleList()).toBe(false);
    fireEvent.click(screen.getByLabelText('Show the room what I’m on'));
    expect(inPeopleList()).toBe(true);
    fireEvent.click(screen.getByLabelText('Show the room what I’m on'));
    expect(inPeopleList()).toBe(false);
  });

  it('gives the settings and the shared scene to whoever runs the room', async () => {
    await enterRoom({ owner: true });
    dock('More');
    press('Room settings');
    expect(screen.getByRole('dialog')).toBeTruthy();
    cleanup();

    localStorage.clear();
    await enterRoom();
    dock('More');
    expect(screen.queryByRole('button', { name: 'Room settings' })).toBeNull();
    expect(screen.getByText('Mic muted.')).toBeTruthy();
    // A member may change the scene, but only on their own screen.
    dock('Scene');
    fireEvent.click(screen.getByRole('radio', { name: 'Harbour' }));
    expect(screen.getByRole('radio', { name: 'Harbour' }).getAttribute('aria-checked')).toBe('true');
    expect(screen.queryByLabelText('Change it for everyone')).toBeNull();
  });

  it('has one timer button that starts and pauses', async () => {
    await enterRoom();
    press('Start timer');
    press('Pause timer');
    expect(screen.getByRole('button', { name: 'Resume timer' })).toBeTruthy();
  });

  it('is already in the middle of a round in an always-open room', async () => {
    vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-26T10:20:00Z') });
    await enterRoom({ slug: 'lake-lodge' });
    expect(screen.getByRole('timer').textContent).toBe('30:00');
    expect(screen.getByText('In step with the room')).toBeTruthy();
    press('Pause timer');
    expect(screen.getByRole('button', { name: /Back to the room’s round/ })).toBeTruthy();
  });

  it('lets a guest study without keeping or sharing anything', async () => {
    await enterRoom({ slug: 'lake-lodge', guest: true });
    addTask('Chapter 4');
    expect(screen.queryByLabelText('Show the room what I’m on')).toBeNull();
    expect(studyRoomRepository.updateRoomGoal).not.toHaveBeenCalled();
  });

  it('leaves in one tap, also for an owner who is alone', async () => {
    await enterRoom({ owner: true });
    press('Leave');
    expect(pushSpy).toHaveBeenCalledWith('/studyroom');
    expect(screen.getByTestId('room-leaving-stage')).toBeTruthy();
  });

  it('asks an owner who to hand the room to when others are in it', async () => {
    await enterRoom({ owner: true, others: ['Arjun'] });
    press('Leave');
    expect(pushSpy).not.toHaveBeenCalled();
    expect(within(screen.getByRole('dialog', { name: 'Leave this room?' })).getByRole('option', { name: 'Arjun' })).toBeTruthy();
  });

  it('takes a message away after four seconds, although the clock redraws every second', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    await enterRoom();
    vi.stubGlobal('navigator', Object.assign(Object.create(navigator), { clipboard: { writeText: async () => {} } }));
    dock(/^People/);
    await act(async () => press('Copy invite link'));
    expect(screen.getByRole('button', { name: 'Dismiss notification' })).toBeTruthy();
    await act(async () => { await vi.advanceTimersByTimeAsync(4500); });
    expect(screen.queryByRole('button', { name: 'Dismiss notification' })).toBeNull();
  });
});
