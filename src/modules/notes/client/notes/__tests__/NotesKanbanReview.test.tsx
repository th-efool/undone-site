// @vitest-environment jsdom
import React, { useState } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { NotesKanban } from '@/packages/notes-board/src/NotesKanban/NotesKanban';
import { placeSideBySide } from '@/packages/notes-board/src/NotesKanban/WeekView';
import type { Card } from '@/packages/notes-board/src/NotesKanban/board';
import { focusTimer, takeSpent } from '../tasks/focusTimer';

const columns = [
  { id: 'todo', label: 'To do' },
  { id: 'done', label: 'Done' },
];
const card = (id: string, more: Partial<Card> = {}): Card => ({ id, column: 'todo', label: `Card ${id}`, ...more });

let saved: { kanbanCards: Card[] };
function Board({ cards }: { cards: Card[] }) {
  const [note, setNote] = useState<any>({ id: 'n1', title: 'Plan', kanbanColumns: columns, kanbanCards: cards });
  saved = note;
  const patchNote = (_id: string, patch: object) => setNote((now: object) => ({ ...now, ...patch }));
  return <NotesKanban noteId="n1" notes={{ state: { notes: [note] }, actions: { patchNote } }} />;
}

const setPhone = (phone: boolean) => {
  window.matchMedia = vi.fn().mockImplementation((query: string) => ({
    matches: query.includes('max-width: 768px') ? phone : query.includes('reduce'),
    media: query,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  }));
};

beforeEach(() => {
  localStorage.clear();
  HTMLDialogElement.prototype.show = function show() { this.open = true; };
  HTMLDialogElement.prototype.showModal = function showModal() { this.open = true; };
  Element.prototype.scrollTo = vi.fn() as never;
  Element.prototype.scrollIntoView = vi.fn();
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe('undo', () => {
  it('takes back typing in one go and leaves a later edit of another card alone', () => {
    setPhone(false);
    render(<Board cards={[card('a'), card('b')]} />);
    fireEvent.click(screen.getByText('Card a'));
    const title = screen.getByLabelText('Title');
    fireEvent.change(title, { target: { value: 'Card aa' } });
    fireEvent.change(title, { target: { value: 'Card aaa' } });
    expect(saved.kanbanCards[0]!.label).toBe('Card aaa');
    fireEvent.click(screen.getByLabelText('Undo last change'));
    expect(saved.kanbanCards.map((c) => c.label)).toEqual(['Card a', 'Card b']);
  });
});

describe('back button on a phone', () => {
  it('adds one step for an open card however much is typed', async () => {
    setPhone(true);
    window.history.pushState({ notesView: { noteId: 'n1' } }, '');
    const steps = window.history.length;
    render(<Board cards={[card('a')]} />);
    fireEvent.click(screen.getByText('Card a'));
    const title = screen.getByLabelText('Title');
    for (const value of ['x', 'xy', 'xyz']) fireEvent.change(title, { target: { value } });
    expect(window.history.length).toBe(steps + 1);

    await act(async () => {
      window.history.back();
      await new Promise((done) => setTimeout(done, 60));
    });
    expect(screen.queryByLabelText('Title')).toBeNull();
    expect(window.history.state).toEqual({ notesView: { noteId: 'n1' } });
  });
});

describe('time worked', () => {
  it('waits for the board when the timer stops elsewhere, and is counted once', () => {
    vi.useFakeTimers();
    focusTimer.start({ id: 'page:n1:card:a', title: 'A', durationMinutes: 25 } as never);
    vi.advanceTimersByTime(10 * 60_000);
    focusTimer.toggle();
    vi.advanceTimersByTime(60 * 60_000);
    focusTimer.stop();
    expect(takeSpent('other').size).toBe(0);
    expect([...takeSpent('n1')]).toEqual([['a', 10]]);
    expect(takeSpent('n1').size).toBe(0);
  });
});

describe('the week', () => {
  it('puts cards at the same time next to each other', () => {
    const at = (id: string, hourFloat: number, minutes: number) => ({ card: card(id, { minutes }), hourFloat });
    const placed = placeSideBySide([at('a', 9, 120), at('b', 10, 60), at('c', 11, 60)]);
    expect(placed.map(({ card: { id }, left, width }) => [id, left, width])).toEqual([
      ['a', 0, 0.5],
      ['b', 0.5, 0.5],
      ['c', 0, 1],
    ]);
  });
});
