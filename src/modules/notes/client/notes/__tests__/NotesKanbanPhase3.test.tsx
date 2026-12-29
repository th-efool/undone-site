// @vitest-environment jsdom
import React, { useState } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import KanbanEditorWrapper from '../components/KanbanEditorWrapper';
import { tasksStorageAdapter } from '@/src/client/repositories/tasksStorageAdapter';
import { focusTimer } from '../tasks/focusTimer';
import { toIsoDay, type BoardMeta, type Card, type Column } from '@/packages/notes-board/src/NotesKanban/board';

const COLS: Column[] = [
  { id: 'todo', label: 'To do', hue: 'blue' },
  { id: 'doing', label: 'Doing', hue: 'amber' },
  { id: 'done', label: 'Done', hue: 'teal', finishes: true },
];

let latestNote: any;

function WrapperHarness({
  initialCards,
  initialBoard = {},
}: {
  initialCards: Card[];
  initialBoard?: BoardMeta;
}) {
  const [note, setNote] = useState<any>({
    id: 'board-p3',
    title: 'Fluid Mechanics',
    kanbanColumns: COLS,
    kanbanCards: initialCards,
    kanbanBoard: initialBoard,
  });
  latestNote = note;
  const patchNote = (_id: string, patch: object) => {
    setNote((cur: any) => {
      const next = { ...cur, ...patch };
      latestNote = next;
      return next;
    });
  };
  return (
    <KanbanEditorWrapper
      noteId="board-p3"
      notes={{ userId: 'test-p3-user', state: { notes: [note] }, actions: { patchNote } }}
    />
  );
}

beforeEach(() => {
  localStorage.clear();
  focusTimer.stop();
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
  focusTimer.stop();
  cleanup();
  vi.unstubAllGlobals();
});

describe('Phase 3: Week planner, focus timer on cards, and bidirectional Tasks & Calendar sync', () => {
  it('syncs dated and planned cards into unified Tasks and reflects TasksPanel completion back onto the board', async () => {
    const today = toIsoDay(new Date());
    render(
      <WrapperHarness
        initialCards={[
          {
            id: 'c1',
            column: 'todo',
            label: 'Boundary layer sheet',
            dueDate: today,
            minutes: 45,
          },
          {
            id: 'c2',
            column: 'todo',
            label: 'Undated idea',
          },
        ]}
      />,
    );

    const synced = tasksStorageAdapter.getTasks('test-p3-user');
    expect(synced).toHaveLength(1);
    expect(synced[0]).toMatchObject({
      id: 'page:board-p3:card:c1',
      title: 'Boundary layer sheet',
      minutes: 45,
      status: 'pending',
    });

    // Simulate user ticking the task as completed inside TasksPanel
    tasksStorageAdapter.toggleTask('page:board-p3:card:c1', 'test-p3-user');
    window.dispatchEvent(new Event('tasks-updated'));

    await waitFor(() => {
      expect(latestNote.kanbanCards.find((c: Card) => c.id === 'c1')?.column).toBe('done');
    });
  });

  it('plans an unplanned card onto a day in Week view, shows daily hours, and flags overloaded days (> limit)', () => {
    const today = toIsoDay(new Date());
    render(
      <WrapperHarness
        initialCards={[
          {
            id: 'c1',
            column: 'todo',
            label: 'Heavy lab report',
            minutes: 180,
            plannedAt: `${today}T10:00`,
          },
          {
            id: 'c2',
            column: 'todo',
            label: 'Extra derivations',
            minutes: 90,
          },
        ]}
        initialBoard={{ dayLimitMinutes: 240 }}
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Week' }));
    expect(screen.getByText('Not planned yet')).toBeDefined();

    // Pick unplanned card in tray and click today's schedule column to place it
    fireEvent.click(screen.getByRole('button', { name: /Extra derivations/ }));
    const dayCol = document.querySelector(`[data-plan-day="${today}"]`) as HTMLElement;
    expect(dayCol).not.toBeNull();
    fireEvent.click(dayCol, { clientY: 120 });

    const plannedCard = latestNote.kanbanCards.find((c: Card) => c.id === 'c2');
    expect(plannedCard?.plannedAt).toMatch(new RegExp(`^${today}T`));

    // Total planned on today is now 180 + 90 = 270m > 240m (4h) -> data-over="true"
    expect(screen.getByText('4h 30m')).toBeDefined();
    const overloadedHead = document.querySelector('[data-over="true"]');
    expect(overloadedHead).not.toBeNull();
  });

  it('starts the focus timer from a card, moves it to Doing, and exposes Google/Outlook/.ics calendar links', () => {
    const today = toIsoDay(new Date());
    render(
      <WrapperHarness
        initialCards={[
          {
            id: 'c1',
            column: 'todo',
            label: 'Vortex shedding',
            dueDate: today,
            minutes: 50,
          },
        ]}
      />,
    );

    // Open card side panel
    fireEvent.click(screen.getByRole('button', { name: /Vortex shedding/ }));

    // Calendar links are rendered for dated cards
    const googleAnchor = screen.getByRole('link', { name: /Google/ });
    expect(googleAnchor.getAttribute('href')).toContain('calendar.google.com');
    const outlookAnchor = screen.getByRole('link', { name: /Outlook/ });
    expect(outlookAnchor.getAttribute('href')).toContain('outlook.live.com');

    // Start focus timer
    fireEvent.click(screen.getByRole('button', { name: /Work on this now/ }));
    expect(latestNote.kanbanCards[0]?.column).toBe('doing');
    expect(screen.getByRole('button', { name: /Stop the timer/ })).toBeDefined();
  });
});
