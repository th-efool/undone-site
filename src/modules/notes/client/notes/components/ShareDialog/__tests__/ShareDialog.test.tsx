// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { SharedState } from '@/src/modules/notes/shared/sharing';
import type { Sharing } from '../../../../sharing/noteSharing';
import type { NoteDocument } from '../../../models/notes.models';
import { copyNoteText, sendNoteCopy } from '../../../noteCopy';
import { ShareDialog } from '../ShareDialog';

const at = vi.hoisted(() => ({ sharing: null as unknown, setAudience: vi.fn() }));
vi.mock('../../../noteCopy', () => ({ sendNoteCopy: vi.fn(async () => 'Copy downloaded.'), copyNoteText: vi.fn(async () => 'Copied as text.') }));
vi.mock('../../../../sharing/noteSharing', () => ({ useNoteSharing: () => at.sharing, sharingOf: () => ({ setAudience: at.setAudience }) }));

const note = { id: 'n1', title: 'Paper plan', contentType: 'kanban' } as unknown as NoteDocument;
const sharing = (state?: Partial<SharedState>, more: Partial<Sharing> = {}) => {
  at.sharing = {
    ready: true, guest: false, problems: new Map(), left: new Set(), cohorts: [{ id: 'club', title: 'Paper club', public: false }, { id: 'maths', title: 'Maths', public: false }],
    notes: new Map(state && [['n1', { id: 'abc', noteId: 'n1', open: false, people: [], invites: [], cohorts: [], hidden: [], version: 2, editedAt: null, ...state }]]), withMe: [], friends: [], plan: { editors: 2 }, live: new Map(), ...more,
  } satisfies Sharing;
};
const open = (userId: string | null = 'u1') => {
  const [onMessage, onClose] = [vi.fn(), vi.fn()];
  render(<ShareDialog note={note} userId={userId} onMessage={onMessage} onClose={onClose} />);
  return { onMessage, onClose };
};
beforeEach(() => { sharing(); at.setAudience.mockReset().mockResolvedValue(undefined); });
afterEach(cleanup);

it.each([
  [/Send as a text file/, sendNoteCopy, 'Copy downloaded.'],
  [/Copy the text/, copyNoteText, 'Copied as text.'],
])('%s runs, closes and reports', async (name, action, message) => {
  const { onClose, onMessage } = open();
  expect(screen.getByRole('dialog', { name: 'Share “Paper plan”' })).toBeDefined();
  fireEvent.click(screen.getByRole('button', { name }));
  expect(action).toHaveBeenCalledWith(note, 'u1');
  expect(onClose).toHaveBeenCalled();
  await waitFor(() => expect(onMessage).toHaveBeenCalledWith(message));
});

it('adds and takes away one cohort without touching the others or the link', async () => {
  sharing({ cohorts: ['maths'] });
  open();
  fireEvent.click(screen.getByRole('checkbox', { name: 'Paper club' }));
  expect(at.setAudience).toHaveBeenLastCalledWith('n1', { cohorts: ['maths', 'club'] });
  await waitFor(() => expect(screen.getByRole<HTMLInputElement>('checkbox', { name: 'Maths' }).disabled).toBe(false));
  fireEvent.click(screen.getByRole('checkbox', { name: 'Maths' }));
  expect(at.setAudience).toHaveBeenLastCalledWith('n1', { cohorts: [] });
  await waitFor(() => expect(screen.getByRole<HTMLInputElement>('checkbox', { name: 'Maths' }).disabled).toBe(false));
});

it('turns the link on, and copies it only while it works', async () => {
  const writeText = vi.fn(async () => undefined);
  vi.stubGlobal('navigator', { ...navigator, clipboard: { writeText } });
  open();
  expect(screen.queryByRole('button', { name: 'Copy link' })).toBeNull();
  fireEvent.click(screen.getByRole('switch', { name: /Anyone with the link/ }));
  expect(at.setAudience).toHaveBeenCalledWith('n1', { open: true });
  await waitFor(() => expect(screen.getByRole<HTMLInputElement>('switch').disabled).toBe(false));
  cleanup();
  sharing({ open: true });
  const { onMessage } = open();
  fireEvent.click(screen.getByRole('button', { name: 'Copy link' }));
  await waitFor(() => expect(onMessage).toHaveBeenCalledWith('Link copied.'));
  expect(writeText).toHaveBeenCalledWith(`${window.location.origin}/notes/s/abc`);
  vi.unstubAllGlobals();
});

it('says why it did not work, and puts the tick back', async () => {
  at.setAudience.mockRejectedValue(new Error('You’re offline. Try again when you’re back.'));
  open();
  fireEvent.click(screen.getByRole('checkbox', { name: 'Paper club' }));
  expect((await screen.findByRole('alert')).textContent).toBe('You’re offline. Try again when you’re back.');
  expect(screen.getByRole<HTMLInputElement>('checkbox', { name: 'Paper club' }).checked).toBe(false);
});

it('says that later changes are shared, and which cohort anybody can read', () => {
  sharing(undefined, { cohorts: [{ id: 'club', title: 'Paper club', public: false }, { id: 'maths', title: 'Maths', public: true }] });
  open();
  expect(screen.getByText('They also see what you change later.')).toBeDefined();
  expect(screen.getAllByText('Anyone can join and read')).toHaveLength(1);
  expect(screen.getByRole('checkbox', { name: /Maths.*Anyone can join/ })).toBeDefined();
});

it('does not offer a cohort that took it down', () => {
  sharing({ hidden: ['club'], open: true });
  open();
  expect(screen.getByRole<HTMLInputElement>('checkbox', { name: /Paper club/ }).disabled).toBe(true);
});

it.each([['signed out', null, false], ['the guest account', 'guest', true]])('%s: log in first', (_who, userId, guest) => {
  sharing(undefined, { guest, cohorts: [] });
  open(userId);
  expect(screen.getByRole('link', { name: /Log in/ })).toBeDefined();
  expect(screen.queryByRole('switch')).toBeNull();
});

it('lets a friend in by name, to edit while the plan has room, and changes or ends it', async () => {
  const [kai, sam, nora] = ['Kai', 'Sam', 'Nora'].map((name) => ({ id: name.toLowerCase(), name, username: null, image: null }));
  sharing({ people: [{ ...kai, canEdit: true }] }, { friends: [kai, sam, nora] });
  open();
  expect(screen.getAllByRole('button', { name: /Add$/ })).toHaveLength(2); // Not who is in already.
  fireEvent.click(screen.getByRole('button', { name: /Sam/ }));
  expect(at.setAudience).toHaveBeenLastCalledWith('n1', { person: { id: 'sam', canEdit: true } });
  await waitFor(() => expect(screen.getByRole<HTMLSelectElement>('combobox', { name: 'What Kai can do' }).disabled).toBe(false));
  fireEvent.change(screen.getByRole('combobox', { name: 'What Kai can do' }), { target: { value: 'remove' } });
  expect(at.setAudience).toHaveBeenLastCalledWith('n1', { person: { id: 'kai', canEdit: null } });
  cleanup();
  sharing({ people: [{ ...kai, canEdit: true }, { ...nora, canEdit: true }] }, { friends: [kai, sam, nora] });
  open();
  fireEvent.change(screen.getByRole('textbox', { name: 'Add by name or email' }), { target: { value: 'sa' } });
  fireEvent.click(screen.getByRole('button', { name: /Sam/ }));
  expect(at.setAudience).toHaveBeenLastCalledWith('n1', { person: { id: 'sam', canEdit: false } });
});

it('asks in anybody by email, and gives the link when no email went out', async () => {
  const kim = { email: 'kim@example.com', canEdit: true };
  at.setAudience.mockResolvedValue({ email: kim.email, sent: false, link: 'https://x/notes/join/t' });
  sharing({ invites: [kim] });
  open();
  const field = screen.getByRole('textbox', { name: 'Add by name or email' });
  fireEvent.change(field, { target: { value: 'kim@exam' } });
  expect(screen.queryByRole('button', { name: /Invite/ })).toBeNull();
  fireEvent.change(field, { target: { value: 'Kim@Example.com ' } });
  fireEvent.click(screen.getByRole('button', { name: 'Invite kim@example.com' }));
  expect(at.setAudience).toHaveBeenLastCalledWith('n1', { email: { address: 'kim@example.com', canEdit: true } });
  expect(await screen.findByRole('button', { name: 'Copy their link' })).toBeDefined();
  fireEvent.change(screen.getByRole('combobox', { name: 'What kim@example.com can do' }), { target: { value: 'remove' } });
  expect(at.setAudience).toHaveBeenLastCalledWith('n1', { email: { address: 'kim@example.com', canEdit: null } });
});

it('never offers to let everybody with the link edit', () => {
  sharing({ open: true });
  open();
  expect(screen.queryByRole('combobox')).toBeNull();
  expect(screen.getByText('Can view, without an account')).toBeDefined();
});
