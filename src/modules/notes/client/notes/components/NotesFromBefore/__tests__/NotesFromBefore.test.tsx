// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { UseNotesResult } from '../../../hooks/useNotes';
import { NotesFromBefore } from '../NotesFromBefore';

const found = vi.hoisted(() => vi.fn());
vi.mock('../../../repositories/notes.repository', () => ({ notesRepository: { notesFromBefore: found } }));

const show = (bringOver = vi.fn(async () => undefined), more: object = {}) => {
  render(<NotesFromBefore notes={{ userId: 'maya', guest: false, bringOver, ...more } as unknown as UseNotesResult} />);
  return bringOver;
};
beforeEach(() => { localStorage.clear(); found.mockReset().mockResolvedValue({ notes: [{ id: 'a' }, { id: 'b' }] }); });
afterEach(cleanup);

it('copies nothing until asked', async () => {
  const bringOver = show();
  const add = await screen.findByRole('button', { name: 'Add them to mine' });
  expect(screen.getByText('2 notes were written on this device before you logged in.')).toBeDefined();
  expect(bringOver).not.toHaveBeenCalled();
  fireEvent.click(add);
  await waitFor(() => expect(screen.queryByRole('region')).toBeNull());
  expect(bringOver).toHaveBeenCalledOnce();
});

it('stays when it did not work', async () => {
  show(vi.fn(async () => { throw new Error('full'); }));
  fireEvent.click(await screen.findByRole('button', { name: 'Add them to mine' }));
  expect((await screen.findByRole('alert')).textContent).toMatch(/still safe here/);
});

it('is not asked again after “Not mine”', async () => {
  show();
  fireEvent.click(await screen.findByRole('button', { name: 'Not mine' }));
  cleanup();
  show();
  await waitFor(() => expect(found).toHaveBeenCalledTimes(2));
  expect(screen.queryByRole('region')).toBeNull();
});

it.each([[{ userId: null }], [{ guest: true }]])('says nothing for %o', (who) => {
  show(undefined, who);
  expect(found).not.toHaveBeenCalled();
});
