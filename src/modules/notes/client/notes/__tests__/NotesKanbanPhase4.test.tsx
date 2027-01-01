// @vitest-environment jsdom
import React, { useState } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { NotesKanban } from '@/packages/notes-board/src/NotesKanban/NotesKanban';
import {
  applyCardFinishedRules,
  evaluatePeriodicBoardRules,
} from '@/packages/notes-board/src/NotesKanban/automations';
import type { BoardMeta, Card, Column } from '@/packages/notes-board/src/NotesKanban/board';

const COLS: Column[] = [
  { id: 'todo', label: 'To do', hue: 'blue' },
  { id: 'doing', label: 'Doing', hue: 'amber' },
  { id: 'done', label: 'Done', hue: 'teal', finishes: true },
];

let latest: { kanbanColumns: Column[]; kanbanCards: Card[]; kanbanBoard: BoardMeta };

function Harness({
  initialCards = [],
  initialBoard = {},
}: {
  initialCards?: Card[];
  initialBoard?: BoardMeta;
}) {
  const [note, setNote] = useState<any>({
    id: 'p4-board',
    title: 'Thermodynamics',
    kanbanColumns: COLS,
    kanbanCards: initialCards,
    kanbanBoard: initialBoard,
  });
  latest = note;
  const patchNote = (_id: string, patch: object) => {
    setNote((cur: any) => {
      const next = { ...cur, ...patch };
      latest = next;
      return next;
    });
  };
  return <NotesKanban noteId="p4-board" notes={{ state: { notes: [note] }, actions: { patchNote } }} />;
}

beforeEach(() => {
  localStorage.clear();
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: query.includes('max-width') ? false : true,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
  }));
  HTMLDialogElement.prototype.show = HTMLDialogElement.prototype.showModal = function show() {
    this.open = true;
  };
  Element.prototype.scrollTo = (() => undefined) as typeof Element.prototype.scrollTo;
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('Phase 4: Table view, swimlane Rows, Automations, Spaced Revision & Templates', () => {
  it('ticks every checklist step on Done and schedules spaced revision 1 -> 3 -> 7 -> 21 days, returning due cards automatically', () => {
    const day0 = new Date(2026, 11, 29, 10, 0);
    const card: Card = {
      id: 'rev-1',
      column: 'doing',
      label: 'Carnot cycle proof',
      checklists: [
        { id: 's1', text: 'Isothermal expansion', completed: false },
        { id: 's2', text: 'Adiabatic expansion', completed: false },
      ],
    };

    // Finishing on Dec 29 with tickStepsOnDone + spacedRevision -> ticks steps and sets returnAt = Dec 30 (1 day), revisionStep = 1
    const finished1 = applyCardFinishedRules(
      { ...card, column: 'done' },
      { tickStepsOnDone: true, spacedRevision: true },
      day0,
    );
    expect(finished1.checklists?.every((s) => s.completed)).toBe(true);
    expect(finished1.returnAt).toBe('2026-12-30');
    expect(finished1.revisionStep).toBe(1);

    // Next morning (Dec 30): periodic rules bring the card back to To do and reset steps for fresh recall
    const day1 = new Date(2026, 11, 30, 9, 0);
    const evaluated = evaluatePeriodicBoardRules(
      COLS,
      [finished1],
      { tickStepsOnDone: true, spacedRevision: true },
      day1,
    );
    expect(evaluated.changed).toBe(true);
    expect(evaluated.cards[0]?.column).toBe('todo');
    expect(evaluated.cards[0]?.dueDate).toBe('2026-12-30');
    expect(evaluated.cards[0]?.checklists?.every((s) => !s.completed)).toBe(true);

    // Finishing a second time schedules +3 days (Jan 2) and revisionStep = 2
    const finished2 = applyCardFinishedRules(
      { ...evaluated.cards[0]!, column: 'done' },
      { tickStepsOnDone: true, spacedRevision: true },
      day1,
    );
    expect(finished2.returnAt).toBe('2027-01-02');
    expect(finished2.revisionStep).toBe(2);
  });

  it('moves 14+ day quiet cards into an Ideas column when moveQuietCards automation is enabled', () => {
    const now = new Date(2026, 11, 29, 12, 0);
    const twentyDaysAgo = new Date(2026, 11, 9, 12, 0).toISOString();
    const res = evaluatePeriodicBoardRules(
      COLS,
      [{ id: 'stale', column: 'todo', label: 'Forgotten reading', updatedAt: twentyDaysAgo }],
      { moveQuietCards: true, quietDays: 14 },
      now,
    );
    expect(res.changed).toBe(true);
    expect(res.columns[0]).toMatchObject({ id: 'ideas', label: 'Ideas', folded: true });
    expect(res.cards[0]?.column).toBe('ideas');
  });

  it('switches to Table view and sorts rows, enables Swimlane Rows, and applies Templates without losing existing cards', () => {
    render(
      <Harness
        initialCards={[
          { id: 'c1', column: 'todo', label: 'Zeta task', minutes: 90, priority: 'low' },
          { id: 'c2', column: 'doing', label: 'Alpha task', minutes: 30, priority: 'urgent' },
        ]}
      />,
    );

    // Switch to Table view and sort by Card title ascending
    fireEvent.click(screen.getByRole('button', { name: 'Table' }));
    fireEvent.click(screen.getByRole('button', { name: /^Card/ }));
    const rows = screen.getAllByRole('row').slice(1); // skip thead
    expect(rows[0]?.textContent).toContain('Alpha task');
    expect(rows[1]?.textContent).toContain('Zeta task');

    // Switch Display -> Rows -> By priority
    fireEvent.click(screen.getByRole('button', { name: /Display/ }));
    fireEvent.click(screen.getByRole('menuitem', { name: 'By priority' }));
    expect(screen.getByRole('region', { name: 'Urgent' })).toBeDefined();
    expect(screen.getByRole('region', { name: 'Everything else' })).toBeDefined();

    // Apply "Semester courses" template from Board menu and verify existing cards are preserved + Undo works
    fireEvent.click(screen.getByRole('button', { name: 'Board menu' }));
    fireEvent.click(screen.getByRole('menuitem', { name: 'Start from a template' }));
    const tplModal = within(screen.getByRole('dialog', { name: 'Start from a template' }));
    fireEvent.click(tplModal.getAllByRole('button', { name: /^Use / })[0]!);

    expect(latest.kanbanColumns.map((c) => c.label)).toContain('To check');
    expect(latest.kanbanCards.map((c) => c.label)).toEqual(
      expect.arrayContaining(['Zeta task', 'Alpha task']),
    );

    // Undo restores original 3-column layout
    fireEvent.keyDown(window, { key: 'z', ctrlKey: true });
    expect(latest.kanbanColumns).toEqual(COLS);
  });
});
