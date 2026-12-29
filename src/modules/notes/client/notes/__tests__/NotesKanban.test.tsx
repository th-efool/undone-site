// @vitest-environment jsdom
import React, { useState } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { NotesKanban } from '@/packages/notes-board/src/NotesKanban/NotesKanban';
import { formatDue, moveCard, revertStep, type Card } from '@/packages/notes-board/src/NotesKanban/board';

const columns = [
  { id: 'todo', label: 'To Do' },
  { id: 'done', label: 'Done' },
];
const card = (id: string | number, column = 'todo', more: Partial<Card> = {}): Card => ({
  id,
  column,
  label: `Card ${id}`,
  type: 'Task',
  priority: 'medium',
  ...more,
});

let saved: { kanbanColumns: typeof columns; kanbanCards: Card[] };

function Board({ cards }: { cards: Card[] }) {
  const [note, setNote] = useState<any>({ id: 'n1', title: 'Plan', kanbanColumns: columns, kanbanCards: cards });
  saved = note;
  const patchNote = (_id: string, patch: object) => {
    saved = { ...saved, ...patch };
    setNote((current: object) => ({ ...current, ...patch }));
  };
  return (
    <NotesKanban
      noteId="n1"
      notes={{ state: { notes: [note] }, actions: { patchNote } }}
    />
  );
}

const setPhone = (phone: boolean) =>
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: query.includes('max-width') ? phone : true,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
  }));

const openCard = (name: string) => fireEvent.click(screen.getByRole('button', { name: new RegExp(name) }));
const titles = (column: string) => saved.kanbanCards.filter((c) => c.column === column).map((c) => c.label);

beforeEach(() => {
  setPhone(false);
  // jsdom has no dialog methods.
  HTMLDialogElement.prototype.show = HTMLDialogElement.prototype.showModal = function show() {
    this.open = true;
  };
  Element.prototype.scrollTo = (() => undefined) as typeof Element.prototype.scrollTo;
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('NotesKanban', () => {
  it('adds cards one after another with Enter and gives each its own id', () => {
    render(<Board cards={[]} />);
    fireEvent.click(screen.getByRole('button', { name: 'Add card to To Do' }));
    const field = screen.getByRole('textbox', { name: 'New card in To Do' });
    for (const value of ['One', 'Two']) {
      fireEvent.change(field, { target: { value } });
      fireEvent.keyDown(field, { key: 'Enter' });
    }
    expect(titles('todo')).toEqual(['One', 'Two']);
    expect(new Set(saved.kanbanCards.map((c) => c.id)).size).toBe(2);
    expect(saved.kanbanCards[0]).toMatchObject({ column: 'todo', type: 'Task', priority: 'medium' });
  });

  it('keeps a typed title when the field loses focus', () => {
    render(<Board cards={[]} />);
    fireEvent.click(screen.getByRole('button', { name: 'Add card to Done' }));
    const field = screen.getByRole('textbox', { name: 'New card in Done' });
    fireEvent.change(field, { target: { value: 'Half typed' } });
    fireEvent.blur(field);
    expect(titles('done')).toEqual(['Half typed']);
  });

  it('keeps a typed title when a phone leaves the board', () => {
    setPhone(true);
    const { unmount } = render(<Board cards={[]} />);
    fireEvent.change(screen.getByRole('textbox', { name: 'New card in To Do' }), { target: { value: 'Half typed' } });
    unmount();
    expect(titles('todo')).toEqual(['Half typed']);
  });

  it('shows only what differs from the defaults', () => {
    render(<Board cards={[card('a'), card('b', 'todo', { priority: 'high', type: 'Bug' })]} />);
    expect(screen.getByRole('button', { name: 'Card a' }).textContent).toBe('Card a');
    expect(screen.getByRole('button', { name: /Card b/ }).textContent).toBe('Card bHighBug');
  });

  it('saves edits as they are typed and keeps fields it does not show', async () => {
    render(<Board cards={[card('a', 'todo', { assetFileIds: ['f1'] })]} />);
    openCard('Card a');
    const sheet = within(screen.getByRole('dialog'));
    fireEvent.change(sheet.getByRole('textbox', { name: 'Title' }), { target: { value: 'Renamed' } });
    fireEvent.change(sheet.getByRole('textbox', { name: 'Notes' }), { target: { value: 'Why' } });
    fireEvent.click(sheet.getByRole('radio', { name: 'Urgent' }));
    expect(saved.kanbanCards[0]).toMatchObject({
      id: 'a',
      label: 'Renamed',
      description: 'Why',
      priority: 'urgent',
      assetFileIds: ['f1'],
    });
    await act(async () => fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' }));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(titles('todo')).toEqual(['Renamed']);
  });

  it('moves a card without dragging: from its details and with Alt+arrows', () => {
    render(<Board cards={[card('a'), card('b'), card('c')]} />);
    openCard('Card a');
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('radio', { name: 'Done' }));
    expect(titles('done')).toEqual(['Card a']);

    fireEvent.keyDown(screen.getByRole('button', { name: 'Card c' }), { key: 'ArrowUp', altKey: true });
    expect(titles('todo')).toEqual(['Card c', 'Card b']);
    fireEvent.keyDown(screen.getByRole('button', { name: 'Card c' }), { key: 'ArrowRight', altKey: true });
    expect(titles('done')).toEqual(['Card a', 'Card c']);
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Card c' }));
  });

  it('brings a deleted column back with its cards, and keeps cards added since', () => {
    render(<Board cards={[card('a'), card('b', 'done'), card('c')]} />);
    fireEvent.click(screen.getAllByText('Delete')[0]);
    expect(saved.kanbanColumns.map((c) => c.id)).toEqual(['done']);
    expect(saved.kanbanCards.filter((c) => !c.archivedAt).map((c) => c.id)).toEqual(['b']);
    expect(screen.queryByText('Delete')).toBeNull(); // the last column stays

    fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
    expect(saved.kanbanColumns).toEqual(columns);
    expect(saved.kanbanCards.map((c) => c.id)).toEqual(['a', 'b', 'c']);
  });

  it('never saves a blank column name', () => {
    render(<Board cards={[]} />);
    fireEvent.doubleClick(screen.getByRole('heading', { name: /To Do/ }));
    const field = screen.getByRole('textbox', { name: 'Column name' });
    fireEvent.change(field, { target: { value: 'Next' } });
    fireEvent.change(field, { target: { value: '  ' } });
    fireEvent.blur(field);
    expect(saved.kanbanColumns[0].label).toBe('Next');
  });
});

describe('board helpers', () => {
  it('places a card before another, at the end, or leaves the list alone', () => {
    const cards = [card(1), card('x', 'done'), card(2), card(3)];
    const ids = (list: Card[]) => list.filter((c) => c.column === 'todo').map((c) => c.id);
    expect(ids(moveCard(cards, 3, 'todo', 1))).toEqual([3, 1, 2]);
    expect(ids(moveCard(cards, 1, 'todo'))).toEqual([2, 3, 1]);
    expect(moveCard(cards, 1, 'todo', 2)).toBe(cards);
    expect(
      moveCard(cards, 1, 'done', 'x')
        .filter((c) => c.column === 'done')
        .map((c) => c.id),
    ).toEqual([1, 'x']);
  });

  it('takes back one step and keeps what changed since', () => {
    const board = {};
    const cols = [...columns];
    const before = { columns: cols, cards: [card(1), card(2), card(3)], board };
    const after = { ...before, cards: [card(2), card(3)] };
    const since = { ...after, cards: [card(2, 'todo', { description: 'typed later' }), card(3), card(4)] };
    const back = revertStep(since, before, after);
    expect(back.cards.map((c) => c.id)).toEqual([1, 2, 3, 4]);
    expect(back.cards[1]!.description).toBe('typed later');
    expect(back.columns).toBe(cols);
    expect(back.board).toBe(board);
  });

  it('takes back a move and its place, not another edit of that card', () => {
    const before = { columns, cards: [card(1), card(2)], board: {} };
    const after = { ...before, cards: [card(2), card(1, 'done', { doneAt: 'x' })] };
    const since = { ...after, cards: [card(2), card(1, 'done', { doneAt: 'x', label: 'Renamed' })] };
    expect(revertStep(since, before, after).cards).toEqual([card(1, 'todo', { label: 'Renamed' }), card(2)]);
  });

  it('never leaves a card in a column that is gone', () => {
    const before = { columns, cards: [card(1, 'done')], board: {} };
    const after = { ...before, cards: [card(1)] };
    const since = { ...after, columns: [columns[0]!] };
    expect(revertStep(since, before, after).cards[0]!.column).toBe('todo');
  });

  it('reads a due day in local time', () => {
    const now = new Date(2026, 11, 22, 23, 30);
    expect(formatDue('2026-12-22', now)).toEqual({ label: 'Today', overdue: false });
    expect(formatDue('2026-12-21', now)).toEqual({ label: 'Yesterday', overdue: true });
    expect(formatDue('2027-01-09', now)?.label).toBe('Jan 9, 2027');
    expect(formatDue('')).toBeNull();
  });
});
