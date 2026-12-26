// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { NotesKanban } from '@/packages/notes-board/src/NotesKanban/NotesKanban';

afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

it.each([['desktop', false], ['phone', true]])('a board that is only read opens its cards and offers nothing else (%s)', (_where, phone) => {
  vi.stubGlobal('matchMedia', (query: string) => ({ matches: query.includes('max-width') ? phone : true, addEventListener: () => undefined, removeEventListener: () => undefined }));
  Element.prototype.scrollTo ??= () => undefined;
  HTMLDialogElement.prototype.show = HTMLDialogElement.prototype.showModal = function open(this: HTMLDialogElement) { this.open = true; };
  const note = { id: 'n1', title: 'Plan', kanbanColumns: [{ id: 'todo', label: 'To Do' }], kanbanCards: [{ id: 'c1', column: 'todo', label: 'Read', description: 'Chapter two', checklists: [{ id: 's', text: 'First page', completed: true }] }] };
  render(<NotesKanban noteId="n1" notes={{ state: { notes: [note] } }} isReadOnly />);
  expect(screen.queryByRole('button', { name: /add|options|collapse/i })).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: /Read/ }));
  expect(within(screen.getByRole('dialog')).getByText('Chapter two')).toBeDefined();
  expect(screen.getByRole<HTMLInputElement>('checkbox', { name: 'First page' }).disabled).toBe(true);
  expect(screen.queryByRole('textbox')).toBeNull();
});
