// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

const session = vi.hoisted(() => ({ user: null as null | { id: string; email: string } }));
const store = vi.hoisted(() => ({ keep: vi.fn(), takeOut: vi.fn(), listLesson: vi.fn(), targets: vi.fn(), moveTo: vi.fn() }));
vi.mock('next-auth/react', () => ({ useSession: () => ({ data: session.user && { user: session.user } }) }));
vi.mock('../../../client/capture/store', () => store);

import { useLessonCapture, type LessonPlayer } from '../useLessonCapture';

const place = { cohortId: 'c', cohortTitle: 'C', seasonOrder: 1, lessonId: 'l', lessonTitle: 'L', lessonOrder: 1, chunkId: 'p', chunkTitle: 'P', chunkOrder: 1, second: 65 };
const kept = { id: 'k', noteId: 'n', noteTitle: '1.1 L', notebookTitle: 'C', made: true };
let player: LessonPlayer;
let playing = true;
let bookmarked = false;

function Player() {
  const { tools, layer } = useLessonCapture(player, 'l', 'p');
  return <><button onClick={tools.bookmark}>mark</button>{layer}</>;
}

beforeEach(() => {
  playing = true;
  bookmarked = false;
  session.user = { id: 'u', email: 'maya@undone.dev' };
  localStorage.clear();
  store.keep.mockReset().mockResolvedValue(kept);
  store.takeOut.mockReset().mockResolvedValue(async () => {});
  store.listLesson.mockReset().mockResolvedValue([]);
  vi.stubGlobal('fetch', vi.fn(async () => ({ ok: false })));
  vi.stubGlobal('matchMedia', () => ({ matches: false }));
  player = {
    place: () => place, playing: () => playing, setPlaying: (on) => { playing = on; }, goTo: vi.fn(), video: () => null, surface: () => null, cover: () => null,
    bookmarked: () => bookmarked, setBookmarked: (_, on) => { bookmarked = on; },
  };
});
afterEach(cleanup);

it('pauses for writing, keeps the words on Enter, plays on, and takes them back', async () => {
  render(<Player />);
  fireEvent.keyDown(window, { key: 'n' });
  expect(playing).toBe(false);
  const box = screen.getByRole('textbox', { name: 'Your note' });
  fireEvent.change(box, { target: { value: 'Mind the sign' } });
  fireEvent.keyDown(box, { key: 'Enter' });
  expect(playing).toBe(true);
  await screen.findByText('C / 1.1 L');
  expect(store.keep).toHaveBeenCalledWith('u', { kind: 'text', text: 'Mind the sign', place });
  fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
  await waitFor(() => expect(store.takeOut).toHaveBeenCalledWith('u', 'n', 'k', true));
});

it('holds on to words that were not saved, and tries again', async () => {
  store.keep.mockRejectedValueOnce(new Error('full'));
  vi.spyOn(console, 'error').mockImplementation(() => {});
  render(<Player />);
  fireEvent.keyDown(window, { key: 'n' });
  const box = screen.getByRole('textbox', { name: 'Your note' });
  fireEvent.change(box, { target: { value: 'Do not lose me' } });
  fireEvent.keyDown(box, { key: 'Enter' });
  await screen.findByRole('alert');
  expect(localStorage.getItem('undone_capture_draft_p')).toBe('Do not lose me');
  fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
  await screen.findByText('C / 1.1 L');
  expect(store.keep).toHaveBeenCalledTimes(2);
});

it('brings back words typed in the old player', () => {
  localStorage.setItem('sidequest_note_p', 'From before');
  render(<Player />);
  fireEvent.keyDown(window, { key: 'n' });
  expect(screen.getByRole<HTMLTextAreaElement>('textbox').value).toBe('From before');
});

it('keeps a bookmark with its time, and Undo takes the mark off', async () => {
  render(<Player />);
  fireEvent.click(screen.getByText('mark'));
  expect(bookmarked).toBe(true);
  await screen.findByText('Bookmarked');
  expect(store.keep).toHaveBeenCalledWith('u', { kind: 'moment', place });
  await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Undo' })); });
  await waitFor(() => expect(bookmarked).toBe(false));
});

it.each([null, { id: 'g', email: 'guest@undone.com' }])('saves nothing for somebody without an account of their own', async (user) => {
  session.user = user;
  render(<Player />);
  fireEvent.keyDown(window, { key: 'n' });
  expect(screen.getByRole('link', { name: 'Log in' })).toBeDefined();
  expect(playing).toBe(true);
  fireEvent.click(screen.getByText('mark'));
  expect(bookmarked).toBe(true);
  expect(store.keep).not.toHaveBeenCalled();
});
