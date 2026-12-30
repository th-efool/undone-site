// @vitest-environment jsdom
import React, { useState } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { NotesKanban } from '@/packages/notes-board/src/NotesKanban/NotesKanban';
import { examIn, isAway, lookBack, nextExam, toIsoDay, usualPace, type BoardMeta, type Card, type Column } from '@/packages/notes-board/src/NotesKanban/board';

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

import { applyCardFinishedRules, evaluatePeriodicBoardRules } from '@/packages/notes-board/src/NotesKanban/automations';
import { draftTokens, keepPlain, parseQuickCard } from '@/packages/notes-board/src/NotesKanban/parseQuickCard';
import { planAgain } from '@/packages/notes-board/src/NotesKanban/WeekView';

const day = (add: number) => {
  const d = new Date();
  return toIsoDay(new Date(d.getFullYear(), d.getMonth(), d.getDate() + add));
};
const shownIn = (id: string) => [...column(id).querySelectorAll<HTMLElement>('[data-card]')].map((el) => el.dataset.card);
const menu = (id: string, name: RegExp | string) => {
  fireEvent.contextMenu(item(id));
  fireEvent.click(screen.getByRole('menuitem', { name }));
};

describe('not now', () => {
  it('hides a card until a day, says so, and shows it again on that day', () => {
    render(<Board cards={[c('a'), c('b')]} />);
    menu('a', /^Not now/);
    fireEvent.click(screen.getByRole('menuitem', { name: /Tomorrow/ }));
    expect(get('a').hiddenUntil).toBe(day(1));
    expect(shownIn('todo')).toEqual(['b']);
    expect(screen.getByRole('status').textContent).toMatch(/away until tomorrow/i);
    fireEvent.click(within(column('todo')).getByRole('button', { name: /1 away/ }));
    expect(shownIn('todo')).toEqual(['b', 'a']);
    menu('a', /Bring back now/);
    expect(get('a').hiddenUntil).toBeUndefined();
    expect(isAway(c('x', 'todo', { hiddenUntil: day(1) }), day(0))).toBe(true);
    expect(isAway(c('x', 'todo', { hiddenUntil: day(0) }), day(0))).toBe(false);
  });

  it('finds an away card by its words, and does not call it quiet', () => {
    render(<Board cards={[c('a', 'todo', { hiddenUntil: day(3), updatedAt: '2020-01-01T00:00:00Z' }), c('b')]} board={{ automations: { moveQuietCards: true } }} />);
    expect(get('a').column).toBe('todo');
    fireEvent.keyDown(window, { key: 'f' });
    fireEvent.change(screen.getByPlaceholderText('Find words in cards'), { target: { value: 'card a' } });
    expect(shownIn('todo')).toEqual(['a']);
  });

  it('lets go of a planned time before that day and keeps a later one', () => {
    render(<Board cards={[c('a', 'todo', { plannedAt: `${day(0)}T10:00` }), c('b', 'todo', { plannedAt: `${day(9)}T10:00` })]} />);
    for (const id of ['a', 'b']) {
      menu(id, /^Not now/);
      fireEvent.click(screen.getByRole('menuitem', { name: /Tomorrow/ }));
    }
    expect(get('a').plannedAt).toBeUndefined();
    expect(get('b').plannedAt).toBe(`${day(9)}T10:00`);
  });
});

describe('finished columns stay short', () => {
  const done = Array.from({ length: 26 }, (_, i) => c(`d${i}`, 'done', { doneAt: new Date(2026, 0, i + 1).toISOString() }));
  it('shows the latest 20, newest first, and the rest on request', () => {
    render(<Board cards={done} />);
    expect(shownIn('done')).toHaveLength(20);
    expect(shownIn('done')[0]).toBe('d25');
    fireEvent.click(within(column('done')).getByRole('button', { name: 'Show 6 older' }));
    expect(shownIn('done')).toHaveLength(26);
  });

  it('archives old finished cards only once that is switched on', () => {
    const now = new Date(2026, 5, 1);
    const old = [c('a', 'done', { doneAt: '2026-03-01T10:00:00Z' }), c('b', 'done', { doneAt: now.toISOString() }), c('n', 'done'), c('t'), c('r', 'done', { doneAt: '2026-03-01T10:00:00Z', returnAt: '2026-08-01' })];
    expect(evaluatePeriodicBoardRules(COLS, old, {}, now).changed).toBe(false);
    const out = evaluatePeriodicBoardRules(COLS, old, { archiveFinished: true }, now);
    expect(out.cards.filter((x) => x.archivedAt).map((x) => x.id)).toEqual(['a']);
    expect(out.summary).toMatch(/1 finished card archived/);
  });
});

describe('words the add field understood', () => {
  it('can be kept as plain words', () => {
    const now = new Date(2026, 5, 1);
    const line = 'Read Friday essay #lab next monday 90m !';
    expect(draftTokens(line, LABELS, now).map((t) => t.text)).toContain('1h 30m');
    let draft = line;
    for (let i = 0; i < 9; i += 1) {
      const token = draftTokens(draft, LABELS, now)[0];
      if (!token?.at) break;
      draft = keepPlain(draft, token.at);
    }
    const plain = parseQuickCard(draft, LABELS, now)!;
    expect(plain).toMatchObject({ title: line, labelIds: [], priority: 'medium' });
    expect(plain.dueDate).toBeUndefined();
    expect(plain.minutes).toBeUndefined();
  });

  it('by pressing the chip below the field', () => {
    render(<Board cards={[c('a')]} />);
    fireEvent.click(screen.getByRole('button', { name: 'Add card to To do' }));
    const field = screen.getByRole('textbox', { name: 'New card in To do' });
    fireEvent.change(field, { target: { value: 'Friday prayers 30m' } });
    fireEvent.click(screen.getByRole('button', { name: /Keep “Friday” as words/ }));
    fireEvent.keyDown(field, { key: 'Enter' });
    expect(saved.kanbanCards[1]).toMatchObject({ label: 'Friday prayers', minutes: 30 });
    expect(saved.kanbanCards[1]!.dueDate).toBeUndefined();
  });
});

describe('moving and picking', () => {
  it('moves a card to the top or bottom of its column', () => {
    render(<Board cards={[c('a'), c('b'), c('d')]} />);
    menu('d', /^Move to/);
    fireEvent.click(screen.getByRole('menuitem', { name: 'To the top' }));
    expect(shownIn('todo')).toEqual(['d', 'a', 'b']);
    menu('d', /^Move to/);
    fireEvent.click(screen.getByRole('menuitem', { name: 'To the bottom' }));
    expect(shownIn('todo')).toEqual(['a', 'b', 'd']);
  });

  it('picks everything between two cards with shift', () => {
    render(<Board cards={['a', 'b', 'd', 'e'].map((x) => c(x))} />);
    const card = (id: string) => item(id).querySelector('button')!;
    fireEvent.click(card('a'), { ctrlKey: true });
    fireEvent.click(card('d'), { shiftKey: true });
    expect(screen.getByText('3 picked')).toBeDefined();
  });

  it('takes an undo back again', () => {
    render(<Board cards={[c('a')]} />);
    fireEvent.click(screen.getByRole('checkbox', { name: 'Finish Card a' }));
    fireEvent.keyDown(window, { key: 'z', ctrlKey: true });
    expect(get('a').column).toBe('todo');
    fireEvent.keyDown(window, { key: 'z', ctrlKey: true, shiftKey: true });
    expect(get('a').column).toBe('done');
    fireEvent.keyDown(window, { key: 'z', ctrlKey: true });
    fireEvent.click(screen.getByRole('button', { name: 'Redo' }));
    expect(get('a').column).toBe('done');
  });
});

describe('honest time', () => {
  const real = (n: number, more: Partial<Card> = {}) => Array.from({ length: n }, (_, i) => c(`f${i}`, 'done', { minutes: 60, spentMinutes: 90, doneAt: new Date(2026, 0, i + 1).toISOString(), ...more }));
  it('knows the usual pace after five finished cards, from the first guess', () => {
    expect(usualPace(real(4), COLS)).toBeNull();
    expect(usualPace(real(5), COLS)).toBeCloseTo(1.5);
    expect(usualPace(real(5, { minutes: 90, guessMinutes: 60 }), COLS)).toBeCloseTo(1.5);
  });

  it('offers a better guess in the panel, once', () => {
    render(<Board cards={[c('a', 'todo', { minutes: 60 }), ...real(5)]} />);
    fireEvent.click(item('a').querySelector('button')!);
    fireEvent.click(screen.getByRole('button', { name: 'Use 1h 30m' }));
    expect(get('a')).toMatchObject({ minutes: 90, guessMinutes: 60 });
    expect(screen.queryByRole('button', { name: /^Use / })).toBeNull();
  });

  it('plans missed cards again within the day limit', () => {
    const now = new Date(2026, 5, 1, 12, 0);
    const missed = [c('a', 'todo', { minutes: 60, plannedAt: '2026-05-30T09:00' }), c('b', 'todo', { minutes: 90, plannedAt: '2026-05-30T11:00' })];
    const busy = c('x', 'todo', { minutes: 60, plannedAt: '2026-06-01T13:00' });
    expect([...planAgain(missed, [...missed, busy], 120, now)]).toEqual([['a', '2026-06-01T14:00'], ['b', '2026-06-02T09:00']]);
  });

  it('lists missed cards in Week and plans them with one press', () => {
    localStorage.setItem('undone_kanban_prefs_v1:h', JSON.stringify({ view: 'week' }));
    render(<Board cards={[c('a', 'todo', { plannedAt: `${day(-2)}T09:00` }), c('b')]} />);
    expect(screen.getByText('Missed')).toBeDefined();
    fireEvent.click(screen.getByRole('button', { name: 'Plan again' }));
    expect(get('a').plannedAt! >= day(0)).toBe(true);
    expect(screen.queryByText('Missed')).toBeNull();
  });

  it('writes a card at a double-clicked time and changes a length by keyboard', () => {
    localStorage.setItem('undone_kanban_prefs_v1:h', JSON.stringify({ view: 'week' }));
    render(<Board cards={[c('a', 'todo', { minutes: 30, plannedAt: `${day(1)}T10:00` })]} />);
    fireEvent.doubleClick(document.querySelector(`[data-plan-day="${day(2)}"]`)!, { clientY: 92 });
    type(screen.getByRole('textbox', { name: /New card at/ }), 'Swim');
    expect(saved.kanbanCards[1]).toMatchObject({ label: 'Swim', column: 'todo', plannedAt: `${day(2)}T10:00` });
    fireEvent.keyDown(screen.getByRole('button', { name: 'Length of Card a' }), { key: 'ArrowDown' });
    expect(get('a').minutes).toBe(45);
  });

  it('looks back at what was finished', () => {
    const now = new Date(2026, 0, 6);
    const back = lookBack([...real(5, { labelIds: ['lab'] }), c('z', 'todo', { archivedAt: 'x', doneAt: new Date(2026, 0, 5).toISOString(), spentMinutes: 30 }), c('old', 'done', { doneAt: '2020-01-01T00:00:00Z' })], COLS, 7, now);
    expect(back.finished).toHaveLength(6);
    expect(back.minutes).toBe(480);
    expect(back.byLabel).toEqual([['lab', 450], ['', 30]]);
    expect(back).toMatchObject({ guessed: 300, took: 450 });
    render(<Board cards={real(1, { doneAt: new Date().toISOString() })} />);
    fireEvent.click(screen.getByRole('button', { name: 'Board menu' }));
    fireEvent.click(screen.getByRole('menuitem', { name: 'Look back' }));
    expect(within(screen.getByRole('dialog', { name: 'Look back' })).getByText('Card f0')).toBeDefined();
  });
});

describe('filters', () => {
  const press = (name: string) => {
    fireEvent.keyDown(window, { key: 'f' });
    fireEvent.click(screen.getByRole('menuitem', { name }));
    fireEvent.keyDown(window, { key: 'Escape' });
  };
  it('shows today, what matters and what is short, and searches steps and fields', () => {
    render(<Board cards={[c('a', 'todo', { dueDate: day(-1), priority: 'high' }), c('b', 'todo', { plannedAt: `${day(0)}T10:00`, minutes: 20 }), c('d', 'todo', { dueDate: day(2), checklists: [{ id: 's', text: 'Buy cobalt', completed: false }], fields: { t: 'Zeta' } })]} />);
    press('Today');
    expect(shownIn('todo')).toEqual(['a', 'b']);
    press('High and urgent');
    expect(shownIn('todo')).toEqual(['a']);
    fireEvent.click(screen.getByRole('button', { name: 'Clear all' }));
    press('30 minutes or less');
    expect(shownIn('todo')).toEqual(['b']);
    fireEvent.click(screen.getByRole('button', { name: 'Clear all' }));
    for (const word of ['cobalt', 'zeta']) {
      fireEvent.keyDown(window, { key: 'f' });
      fireEvent.change(screen.getByPlaceholderText('Find words in cards'), { target: { value: word } });
      expect(shownIn('todo')).toEqual(['d']);
      fireEvent.keyDown(window, { key: 'Escape' });
    }
  });
});

describe('on a phone', () => {
  beforeEach(() => setPhone(true));
  it('puts a card away from its options and to the top', () => {
    render(<Board cards={[c('a'), c('b')]} />);
    fireEvent.click(within(item('b')).getByRole('button', { name: 'Card menu' }));
    fireEvent.click(screen.getByRole('button', { name: 'To the top' }));
    expect(shownIn('todo')).toEqual(['b', 'a']);
    fireEvent.click(within(item('a')).getByRole('button', { name: 'Card menu' }));
    fireEvent.click(within(screen.getByRole('group', { name: 'Not now, back on' })).getByRole('button', { name: 'Tomorrow' }));
    expect(get('a').hiddenUntil).toBe(day(1));
    expect(screen.getByRole('button', { name: /1 away/ })).toBeDefined();
  });
});

describe('studying', () => {
  const now = new Date(2026, 5, 1, 15);
  it('counts down to the exam and fits revision in before it', () => {
    const lab = { ...LABELS[0]!, examDay: '2026-06-05' };
    expect(examIn(lab, now)).toBe('4 days');
    expect(examIn({ ...lab, examDay: '2026-05-31' }, now)).toBe('');
    const card = c('a', 'done', { repeat: 'revision', revisionStep: 2, labelIds: ['lab'] });
    const back = (exam?: string, at = now) => applyCardFinishedRules(card, {}, at, exam).returnAt;
    expect(nextExam(card, [lab], now)).toBe('2026-06-05');
    expect(back()).toBe('2026-06-08');
    expect(back('2026-06-05')).toBe('2026-06-04');
    expect(back('2026-06-05', new Date(2026, 5, 4, 9))).toBeUndefined();
    expect(back('2026-06-30')).toBe('2026-06-08');
  });

  it('turns open steps into cards below, and takes it back', () => {
    render(<Board cards={[c('a', 'todo', { labelIds: ['lab'], checklists: [{ id: '1', text: 'One', completed: true }, { id: '2', text: 'Two', completed: false }, { id: '3', text: 'Three', completed: false }] }), c('b')]} />);
    fireEvent.click(item('a').querySelector('button')!);
    fireEvent.click(screen.getByRole('button', { name: 'Turn into cards' }));
    expect(inCol('todo')).toEqual(['Card a', 'Two', 'Three', 'Card b']);
    expect(saved.kanbanCards[1]!.labelIds).toEqual(['lab']);
    expect(get('a').checklists).toHaveLength(1);
    fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
    expect(inCol('todo')).toEqual(['Card a', 'Card b']);
    expect(get('a').checklists).toHaveLength(3);
  });

  it('lets the time worked be corrected by typing', () => {
    render(<Board cards={[c('a', 'todo', { minutes: 60, spentMinutes: 200 })]} />);
    fireEvent.click(item('a').querySelector('button')!);
    const field = () => screen.getByRole('textbox', { name: 'Time worked' });
    fireEvent.change(field(), { target: { value: '1h 20m' } });
    fireEvent.blur(field());
    expect(get('a').spentMinutes).toBe(80);
    fireEvent.change(field(), { target: { value: 'soon' } });
    fireEvent.blur(field());
    expect(get('a').spentMinutes).toBe(80);
  });
});
