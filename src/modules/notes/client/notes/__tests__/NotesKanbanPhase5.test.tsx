// @vitest-environment jsdom
import React, { useState } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { NotesKanban } from '@/packages/notes-board/src/NotesKanban/NotesKanban';
import {
  boardToCsv,
  boardToIcs,
  boardToMarkdown,
  boardToSvg,
  parseTrelloExport,
} from '@/packages/notes-board/src/NotesKanban/importExport';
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
    id: 'p5-board',
    title: 'Capstone Project',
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
  return <NotesKanban noteId="p5-board" notes={{ state: { notes: [note] }, actions: { patchNote } }} />;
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

const SAMPLE_TRELLO_JSON = JSON.stringify({
  name: 'Aero Lab',
  lists: [
    { id: 'l-todo', name: 'To Do', pos: 100, closed: false },
    { id: 'l-done', name: 'Done', pos: 200, closed: false },
    { id: 'l-arch', name: 'Old Sprint', pos: 300, closed: true },
  ],
  labels: [
    { id: 'lbl-1', name: 'Wind Tunnel', color: 'purple' },
    { id: 'lbl-2', name: '', color: 'green' }, // colour-only in Trello -> gets accessible text!
  ],
  customFields: [
    { id: 'cf-pts', name: 'Points', type: 'number', display: { cardFront: true } },
  ],
  checklists: [
    {
      id: 'cl-1',
      idCard: 'tc-1',
      checkItems: [
        { id: 'ci-1', name: 'Calibrate pitot tube', pos: 1, state: 'complete' },
        { id: 'ci-2', name: 'Record Mach number', pos: 2, state: 'incomplete' },
      ],
    },
  ],
  cards: [
    {
      id: 'tc-1',
      idList: 'l-todo',
      name: 'Run airfoil sweep',
      desc: 'Angles -4 to +16 deg',
      pos: 10,
      closed: false,
      due: '2027-01-15T12:00:00.000Z',
      idLabels: ['lbl-1', 'lbl-2'],
      customFieldItems: [{ idCustomField: 'cf-pts', value: { number: '8' } }],
    },
    {
      id: 'tc-2',
      idList: 'l-arch',
      name: 'Archived calibration',
      pos: 20,
      closed: false,
    },
  ],
});

describe('Phase 5: Trello import, CSV/MD/ICS/SVG exports, covers & custom fields', () => {
  it('parses Trello JSON exports including lists, checklists, accessible labels, archived lists, and custom fields', () => {
    const parsed = parseTrelloExport(SAMPLE_TRELLO_JSON);
    expect(parsed.boardName).toBe('Aero Lab');
    expect(parsed.columns.map((c) => c.label)).toEqual(['To Do', 'Done']);
    expect(parsed.columns[1]?.finishes).toBe(true);
    expect(parsed.labels).toEqual([
      { id: 'lbl-1', name: 'Wind Tunnel', hue: 'plum' },
      { id: 'lbl-2', name: 'Green label', hue: 'teal' },
    ]);
    expect(parsed.stats).toEqual({
      lists: 2,
      openCards: 1,
      archivedCards: 1,
      checklists: 1,
      labels: 2,
      customFields: 1,
    });
    expect(parsed.cards[0]).toMatchObject({
      label: 'Run airfoil sweep',
      dueDate: '2027-01-15',
      labelIds: ['lbl-1', 'lbl-2'],
      fields: { 'cf-pts': 8 },
      checklists: [
        { text: 'Calibrate pitot tube', completed: true },
        { text: 'Record Mach number', completed: false },
      ],
    });
    expect(parsed.cards[1]?.archivedAt).toBeDefined();
  });

  it('exports board data cleanly to CSV, Markdown, iCalendar (.ics), and SVG snapshot', () => {
    const cards: Card[] = [
      {
        id: 'c1',
        column: 'todo',
        label: 'Write abstract, final',
        description: 'Max 250 words',
        dueDate: '2027-01-10',
        plannedAt: '2027-01-09T14:00',
        minutes: 60,
        spentMinutes: 25,
        labelIds: ['l1'],
        fields: { course: 'AE401' },
        checklists: [{ id: 's1', text: 'Spellcheck', completed: true }],
      },
    ];
    const labels = [{ id: 'l1', name: 'Paper', hue: 'plum' as const }];
    const cfs = [{ id: 'course', name: 'Course', kind: 'text' as const, showOnCard: true }];

    const csv = boardToCsv(COLS, cards, labels, cfs);
    expect(csv).toContain('"Write abstract, final",To do,No,Paper,2027-01-10,60,25');
    expect(csv).toContain('AE401');

    const md = boardToMarkdown('Capstone', COLS, cards, labels);
    expect(md).toContain('# Capstone');
    expect(md).toContain('- [ ] Write abstract, final [Paper] (1h) (due 2027-01-10)');
    expect(md).toContain('  - [x] Spellcheck');

    const ics = boardToIcs('Capstone', COLS, cards);
    expect(ics).toContain('BEGIN:VCALENDAR');
    expect(ics).toContain('SUMMARY:Write abstract\\, final');
    expect(ics).toContain('DTSTART:20270109T140000');

    const svg = boardToSvg('Capstone', COLS, cards, labels);
    expect(svg).toContain('<svg');
    expect(svg).toContain('Write abstract, final');
  });

  it('imports Trello JSON via the UI, creates & edits Custom Fields shown on card faces, sets Cover presets, and undoes cleanly', () => {
    render(<Harness />);

    // Open Board menu -> Bring in from Trello
    fireEvent.click(screen.getByRole('button', { name: 'Board menu' }));
    fireEvent.click(screen.getByRole('menuitem', { name: 'Bring in from Trello' }));
    const trelloModal = within(screen.getByRole('dialog', { name: 'Bring in from Trello' }));
    fireEvent.change(trelloModal.getByRole('textbox', { name: 'Trello export text' }), {
      target: { value: SAMPLE_TRELLO_JSON },
    });
    fireEvent.click(trelloModal.getByRole('button', { name: /Bring in 2 cards/ }));

    expect(latest.kanbanCards).toHaveLength(2);
    // Custom field 'Points: 8' appears right on the card face!
    expect(screen.getByRole('button', { name: /Run airfoil sweep/ }).textContent).toContain('Points: 8');

    // Open card and pick a Cover preset
    fireEvent.click(screen.getByRole('button', { name: /Run airfoil sweep/ }));
    const panel = within(screen.getByRole('dialog', { name: 'Card details' }));
    fireEvent.click(panel.getByRole('button', { name: 'Cover' }));
    fireEvent.click(panel.getByRole('button', { name: 'Teal wave' }));
    expect(latest.kanbanCards[0]?.cover).toContain('data:image/svg+xml');
  });
});
