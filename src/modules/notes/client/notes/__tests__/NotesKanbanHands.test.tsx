// @vitest-environment jsdom
import React, { useState } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, createEvent, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { NotesKanban } from '@/packages/notes-board/src/NotesKanban/NotesKanban';
import { plainText, toIsoDay, type BoardMeta, type Card, type Column } from '@/packages/notes-board/src/NotesKanban/board';

const COLS: Column[] = [
  { id: 'todo', label: 'To do' },
  { id: 'doing', label: 'Doing' },
  { id: 'done', label: 'Done', finishes: true },
];
const LABELS = [{ id: 'lab', name: 'Lab', hue: 'plum' as const }, { id: 'read', name: 'Reading', hue: 'blue' as const }];

let saved: { kanbanColumns: Column[]; kanbanCards: Card[]; kanbanBoard: BoardMeta };
function Board({ cards, board = {} }: { cards: Card[]; board?: BoardMeta }) {
  const [note, setNote] = useState<any>({ id: 'h', title: 'B', kanbanColumns: COLS, kanbanCards: cards, kanbanBoard: { labels: LABELS, ...board } });
  saved = note;
  return (
    <NotesKanban
      noteId="h"
      notes={{ state: { notes: [note] }, actions: { patchNote: (_: string, p: object) => setNote((n: object) => ({ ...n, ...p })) } }}
    />
  );
}
const setPhone = (phone: boolean) =>
  vi.stubGlobal('matchMedia', (q: string) => ({
    matches: q.includes('max-width') ? phone : true,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
  }));
const c = (id: string, column = 'todo', more: Partial<Card> = {}): Card => ({ id, column, label: `Card ${id}`, ...more });
const inCol = (id: string) => saved.kanbanCards.filter((x) => x.column === id && !x.archivedAt).map((x) => x.label);
const get = (id: string) => saved.kanbanCards.find((x) => x.id === id)!;
const item = (id: string) => document.querySelector<HTMLElement>(`[data-card="${id}"]`)!;
const column = (id: string) => document.querySelector<HTMLElement>(`[data-column="${id}"]`)!;
const type = (field: HTMLElement, value: string) => {
  fireEvent.change(field, { target: { value } });
  fireEvent.keyDown(field, { key: 'Enter' });
};

beforeEach(() => {
  localStorage.clear();
  setPhone(false);
  HTMLDialogElement.prototype.show = HTMLDialogElement.prototype.showModal = function show() {
    this.open = true;
  };
  Element.prototype.scrollTo = (() => undefined) as typeof Element.prototype.scrollTo;
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('nothing on the board changes without saying so', () => {
  it('archives the cards of a deleted column and keeps the ones archived before', () => {
    render(<Board cards={[c('a', 'doing'), c('old', 'doing', { archivedAt: '2026-01-01T00:00:00Z' }), c('b')]} />);
    fireEvent.click(within(column('doing')).getByText('Delete'));
    expect(saved.kanbanColumns.map((x) => x.id)).toEqual(['todo', 'done']);
    expect(saved.kanbanCards).toHaveLength(3);
    expect(get('a').archivedAt).toBeTruthy();
    expect(get('old').archivedAt).toBe('2026-01-01T00:00:00Z');
    expect(['todo', 'done']).toContain(get('a').column);
    expect(screen.getByRole('status').textContent).toMatch(/Deleted Doing.*1 card.*archive/);
    fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
    expect(inCol('doing')).toEqual(['Card a']);
  });

  it('says a card is finished, can take that back, and reopens it where it came from', () => {
    render(<Board cards={[c('a', 'doing'), c('b')]} />);
    fireEvent.click(screen.getByRole('checkbox', { name: 'Finish Card a' }));
    expect(screen.getByRole('status').textContent).toContain('Finished');
    fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
    expect(get('a').column).toBe('doing');
    fireEvent.click(screen.getByRole('checkbox', { name: 'Finish Card a' }));
    fireEvent.click(screen.getByRole('checkbox', { name: 'Mark Card a not done' }));
    expect(get('a').column).toBe('doing');
    expect(get('a').doneAt).toBeUndefined();
  });

  it('tells when a filter hides a new card, counts what is shown, and clears all at once', () => {
    localStorage.setItem('undone_kanban_prefs_v1:h', JSON.stringify({ query: 'card a' }));
    render(<Board cards={[c('a'), c('b')]} />);
    expect(screen.getByText('1 of 2 cards')).toBeTruthy();
    expect(within(column('doing')).getByText('No cards match')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Add card to To do' }));
    type(screen.getByRole('textbox', { name: 'New card in To do' }), 'Buy pens');
    expect(screen.getByRole('status').textContent).toContain('your filter hides it');
    fireEvent.click(screen.getByRole('button', { name: 'Show' }));
    expect(screen.getByText('Buy pens')).toBeTruthy();
    expect(screen.queryByText(/of 3 cards/)).toBeNull();
  });

  it('asks once more before it deletes an archived card for good', () => {
    render(<Board cards={[c('a', 'todo', { archivedAt: '2026-01-01T00:00:00Z' })]} />);
    fireEvent.click(screen.getByRole('button', { name: 'Board menu' }));
    fireEvent.click(screen.getByRole('menuitem', { name: /Archive/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Delete Card a forever' }));
    expect(saved.kanbanCards).toHaveLength(1);
    fireEvent.click(screen.getByRole('button', { name: 'Delete for good' }));
    expect(saved.kanbanCards).toHaveLength(0);
  });
});

describe('adding and menus right where you point', () => {
  it('writes cards in order below the one you point at', () => {
    render(<Board cards={[c('a'), c('b')]} />);
    fireEvent.contextMenu(item('a'), { clientX: 20, clientY: 20 });
    fireEvent.click(screen.getByRole('menuitem', { name: /Add a card below/ }));
    const field = screen.getByRole('textbox', { name: 'New card in To do' });
    type(field, 'One');
    type(screen.getByRole('textbox', { name: 'New card in To do' }), 'Two');
    expect(inCol('todo')).toEqual(['Card a', 'One', 'Two', 'Card b']);
  });

  it('opens the same with Shift N, also under the last card', () => {
    render(<Board cards={[c('a'), c('b')]} />);
    fireEvent.pointerEnter(item('b'));
    fireEvent.keyDown(window, { key: 'N', shiftKey: true });
    type(screen.getByRole('textbox', { name: 'New card in To do' }), 'Last');
    expect(inCol('todo')).toEqual(['Card a', 'Card b', 'Last']);
  });

  it('starts a card on a double-click in the empty part of a column, not on a card', () => {
    render(<Board cards={[c('a')]} />);
    fireEvent.doubleClick(item('a').querySelector('button')!);
    expect(screen.queryByRole('textbox', { name: /New card/ })).toBeNull();
    fireEvent.doubleClick(column('doing').querySelector('[data-list]')!);
    expect(screen.getByRole('textbox', { name: 'New card in Doing' })).toBeTruthy();
  });

  it('offers adding and pasting on a right-click in a column, and the board menu beside the columns', async () => {
    vi.stubGlobal('navigator', Object.assign(Object.create(navigator), { clipboard: { readText: async () => '- One\n- Two' } }));
    render(<Board cards={[]} />);
    fireEvent.contextMenu(column('doing').querySelector('[data-list]')!, { clientX: 5, clientY: 5 });
    fireEvent.click(screen.getByRole('menuitem', { name: /Paste as cards/ }));
    await waitFor(() => expect(inCol('doing')).toEqual(['One', 'Two']));
    fireEvent.contextMenu(column('doing').parentElement!, { clientX: 5000, clientY: 5 });
    expect(screen.getByRole('menuitem', { name: /Automations/ })).toBeTruthy();
  });

  it('keeps the browser menu inside a text field', () => {
    render(<Board cards={[c('a')]} />);
    fireEvent.click(screen.getByRole('button', { name: 'Add card to To do' }));
    const field = screen.getByRole('textbox', { name: 'New card in To do' });
    const event = createEvent.contextMenu(field);
    fireEvent(field, event);
    expect(event.defaultPrevented).toBe(false);
  });

  it('shows the words of a note on the card, without Markdown signs', () => {
    expect(plainText('Some **bold** and `code`\n- one\n- [ ] two\n## Head\n[site](https://a.b) 2 * 3 = 6 snake_case')).toBe(
      'Some bold and code one two Head site 2 * 3 = 6 snake_case',
    );
  });

  it('chooses the quiet days from a list', () => {
    render(<Board cards={[]} />);
    fireEvent.click(screen.getByRole('button', { name: 'Board menu' }));
    fireEvent.click(screen.getByRole('menuitem', { name: /Automations/ }));
    fireEvent.change(screen.getByRole('combobox', { name: 'Quiet days' }), { target: { value: '30' } });
    expect(saved.kanbanBoard.automations?.quietDays).toBe(30);
  });
});

describe('on a phone', () => {
  beforeEach(() => setPhone(true));

  it('says a card is finished, with Undo in reach', () => {
    render(<Board cards={[c('a')]} />);
    fireEvent.click(screen.getByRole('checkbox', { name: 'Finish Card a' }));
    fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
    expect(get('a').column).toBe('todo');
  });

  it('adds for the shown day in Week, and stays there', async () => {
    render(<Board cards={[]} />);
    fireEvent.click(screen.getByRole('button', { name: 'Week' }));
    fireEvent.click(screen.getAllByRole('tab')[2]!);
    fireEvent.click(screen.getByRole('button', { name: /Quick add/ }));
    type(await screen.findByRole('textbox', { name: /New card/ }), 'Swim');
    const day = new Date();
    day.setDate(day.getDate() + 2);
    expect(saved.kanbanCards[0]).toMatchObject({ label: 'Swim', column: 'todo', plannedAt: `${toIsoDay(day)}T09:00` });
    expect(screen.getByRole('button', { name: 'Week' }).getAttribute('aria-pressed')).toBe('true');
  });

  it('picks several cards by tapping and changes them together', () => {
    render(<Board cards={[c('a'), c('b'), c('d')]} />);
    fireEvent.click(screen.getAllByRole('button', { name: 'Card menu' })[0]!);
    fireEvent.click(screen.getByRole('button', { name: /Pick cards/ }));
    fireEvent.click(item('b').querySelector('button')!);
    expect(screen.queryByRole('dialog', { name: 'Card details' })).toBeNull();
    expect(screen.getByText('2 picked')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Change' }));
    const sheet = within(screen.getByRole('dialog', { name: /2 cards/ }));
    fireEvent.click(sheet.getByRole('button', { name: 'Doing' }));
    expect(inCol('doing')).toEqual(['Card a', 'Card b']);
    expect(inCol('todo')).toEqual(['Card d']);
  });

  it('sets a length from the options of a card', () => {
    render(<Board cards={[c('a')]} />);
    fireEvent.click(screen.getByRole('button', { name: 'Card menu' }));
    fireEvent.click(screen.getByRole('button', { name: '45m' }));
    expect(get('a').minutes).toBe(45);
  });
});
