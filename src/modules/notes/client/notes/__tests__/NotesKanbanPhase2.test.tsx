// @vitest-environment jsdom
import React, { useState } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { NotesKanban } from '@/packages/notes-board/src/NotesKanban/NotesKanban';
import { parseQuickCard, parseQuickCardLines } from '@/packages/notes-board/src/NotesKanban/parseQuickCard';
import type { BoardMeta, Card, Column } from '@/packages/notes-board/src/NotesKanban/board';

const INITIAL_COLS: Column[] = [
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
    id: 'p2-board',
    title: 'Semester 5',
    kanbanColumns: INITIAL_COLS,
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
  return <NotesKanban noteId="p2-board" notes={{ state: { notes: [note] }, actions: { patchNote } }} />;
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

describe('Phase 2: Typed adding, steps, point-and-press shortcuts, multi-pick, archive & undo', () => {
  it('parses "Lab report #lab friday 90m !" into label, due day, length and high priority', () => {
    // Tuesday 2026-12-29 -> upcoming Friday is 2027-01-01
    const now = new Date(2026, 11, 29, 10, 0);
    const parsed = parseQuickCard('Lab report #lab friday 90m !', [{ id: 'lab', name: 'Lab', hue: 'plum' }], now);
    expect(parsed).toMatchObject({
      title: 'Lab report',
      labelIds: ['lab'],
      dueDate: '2027-01-01',
      minutes: 90,
      priority: 'high',
    });

    // Multi-line paste with brand-new #tags auto-creates deduplicated board labels
    const multi = parseQuickCardLines(
      '- [ ] Problem set 6 #thermo tomorrow 60m !!\n- Read ch 7 #thermo 45m',
      [],
      now,
    );
    expect(multi.cards).toHaveLength(2);
    expect(multi.newLabels).toHaveLength(1);
    expect(multi.newLabels[0]?.name).toBe('Thermo');
    expect(multi.cards[0]).toMatchObject({
      title: 'Problem set 6',
      dueDate: '2026-12-30',
      minutes: 60,
      priority: 'urgent',
    });
    expect(multi.cards[1]).toMatchObject({
      title: 'Read ch 7',
      minutes: 45,
      priority: 'medium',
    });
  });

  it('creates multiple cards with auto-created labels when pasting multiple lines into Add a card', () => {
    render(<Harness />);
    fireEvent.click(screen.getByRole('button', { name: 'Add card to To do' }));
    const field = screen.getByRole('textbox', { name: 'New card in To do' });
    fireEvent.change(field, {
      target: { value: 'Lab report #lab tomorrow 90m !\nBook train #life 15m' },
    });
    fireEvent.keyDown(field, { key: 'Enter' });

    expect(latest.kanbanCards).toHaveLength(2);
    expect(latest.kanbanBoard.labels?.map((l) => l.name)).toEqual(['Lab', 'Life']);
    expect(latest.kanbanCards[0]).toMatchObject({
      label: 'Lab report',
      minutes: 90,
      priority: 'high',
    });
    expect(latest.kanbanCards[1]).toMatchObject({
      label: 'Book train',
      minutes: 15,
    });

    // Ctrl+Z undoes the multi-card add AND the newly created labels in one step
    fireEvent.keyDown(window, { key: 'z', ctrlKey: true });
    expect(latest.kanbanCards).toHaveLength(0);
    expect(latest.kanbanBoard.labels ?? []).toHaveLength(0);
  });

  it('supports point-and-press shortcuts (>, X multi-pick, C archive), Archive restore, and checklist steps', () => {
    render(
      <Harness
        initialCards={[
          { id: 'c1', column: 'todo', label: 'Entropy problems', priority: 'medium' },
          { id: 'c2', column: 'todo', label: 'Boundary layers', priority: 'medium' },
        ]}
        initialBoard={{ labels: [{ id: 'thermo', name: 'Thermo', hue: 'red' }] }}
      />,
    );

    const card1 = screen.getByRole('button', { name: /Entropy problems/ });
    card1.focus();

    // Press '1' to toggle first label
    fireEvent.keyDown(card1, { key: '1' });
    expect(latest.kanbanCards[0]?.labelIds).toEqual(['thermo']);

    // Press '>' to move to next column (Doing)
    fireEvent.keyDown(card1, { key: '>' });
    expect(latest.kanbanCards.find((c) => c.id === 'c1')?.column).toBe('doing');

    // Multi-pick both cards with Shift+Click and archive via 'C'
    fireEvent.click(screen.getByRole('button', { name: /Entropy problems/ }), { shiftKey: true });
    fireEvent.click(screen.getByRole('button', { name: /Boundary layers/ }), { shiftKey: true });
    expect(screen.getByText('2 picked')).toBeDefined();

    fireEvent.keyDown(window, { key: 'c' });
    expect(latest.kanbanCards.every((c) => Boolean(c.archivedAt))).toBe(true);
    expect(screen.queryByRole('button', { name: /Entropy problems/ })).toBeNull();

    // Open Board menu -> Archive and bring back 'Entropy problems'
    fireEvent.click(screen.getByRole('button', { name: 'Board menu' }));
    fireEvent.click(screen.getByRole('menuitem', { name: /Archive/ }));
    const archiveDialog = within(screen.getByRole('dialog', { name: 'Archive' }));
    fireEvent.click(archiveDialog.getAllByRole('button', { name: /Bring back/ })[0]!);
    fireEvent.click(archiveDialog.getByRole('button', { name: 'Close' }));

    expect(latest.kanbanCards.some((c) => !c.archivedAt)).toBe(true);

    // Open restored card and add checklist steps
    const restoredTitle = latest.kanbanCards.find((c) => !c.archivedAt)!.label!;
    fireEvent.click(screen.getByRole('button', { name: new RegExp(restoredTitle) }));
    const editor = within(screen.getByRole('dialog', { name: 'Card details' }));
    const stepInput = editor.getByRole('textbox', { name: 'Add a step' });
    fireEvent.change(stepInput, { target: { value: 'Check units' } });
    fireEvent.keyDown(stepInput, { key: 'Enter' });
    expect(latest.kanbanCards.find((c) => !c.archivedAt)?.checklists).toMatchObject([
      { text: 'Check units', completed: false },
    ]);
    fireEvent.click(editor.getByRole('checkbox', { name: 'Tick Check units' }));
    expect(latest.kanbanCards.find((c) => !c.archivedAt)?.checklists?.[0]?.completed).toBe(true);
  });
});
