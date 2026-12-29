// @vitest-environment jsdom
import React, { useState } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { NotesKanban } from '@/packages/notes-board/src/NotesKanban/NotesKanban';
import type { BoardMeta, Card, Column } from '@/packages/notes-board/src/NotesKanban/board';

const COLS: Column[] = [
  { id: 'todo', label: 'To do', hue: 'blue' },
  { id: 'doing', label: 'Doing', hue: 'amber' },
  { id: 'done', label: 'Done', hue: 'teal', finishes: true },
];

let latest: { kanbanColumns: Column[]; kanbanCards: Card[]; kanbanBoard: BoardMeta };

function PhoneHarness({
  initialCards = [],
  initialBoard = {},
}: {
  initialCards?: Card[];
  initialBoard?: BoardMeta;
}) {
  const [note, setNote] = useState<any>({
    id: 'phone-board',
    title: 'Phone Board',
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
  return <NotesKanban noteId="phone-board" notes={{ state: { notes: [note] }, actions: { patchNote } }} />;
}

beforeEach(() => {
  localStorage.clear();
  Object.defineProperty(window, 'innerWidth', { value: 390, configurable: true });
  Object.defineProperty(window, 'innerHeight', { value: 844, configurable: true });
  vi.stubGlobal('matchMedia', (query: string) => ({
    // Phone viewport + prefers-reduced-motion: reduce in unit test so WAAPI promises resolve immediately
    matches: query.includes('max-width') ? true : query.includes('reduce') ? true : false,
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

const dispatchPointer = (
  target: EventTarget,
  type: 'pointerdown' | 'pointermove' | 'pointerup',
  coords: { clientX: number; clientY: number; pointerId?: number; pointerType?: string },
) => {
  const ev = new MouseEvent(type, {
    bubbles: true,
    cancelable: true,
    button: 0,
    clientX: coords.clientX,
    clientY: coords.clientY,
  });
  Object.defineProperty(ev, 'pointerId', { value: coords.pointerId ?? 1 });
  Object.defineProperty(ev, 'pointerType', { value: coords.pointerType ?? 'touch' });
  fireEvent(target as Node, ev);
};

describe('Phone native touch interface: 1:1 swipe physics, cancellation, sheets & thumb dock', () => {
  it('swipes a card right past threshold to finish it, and cancels cleanly when letting go early', async () => {
    render(
      <PhoneHarness
        initialCards={[
          { id: 'c1', column: 'todo', label: 'Swipe me right' },
          { id: 'c2', column: 'todo', label: 'Short swipe cancel' },
        ]}
      />,
    );

    // 1. Short swipe right (only 35px, slow release) -> must cancel without moving card
    const card2Btn = screen.getByRole('button', { name: 'Short swipe cancel' });
    dispatchPointer(card2Btn, 'pointerdown', { pointerId: 1, clientX: 80, clientY: 200 });
    dispatchPointer(window, 'pointermove', { pointerId: 1, clientX: 115, clientY: 202 });
    await act(async () => {
      await new Promise((rest) => setTimeout(rest, 120)); // The finger rests, so this is not a flick.
      dispatchPointer(window, 'pointerup', { pointerId: 1, clientX: 115, clientY: 202 });
    });
    expect(latest.kanbanCards.find((c) => c.id === 'c2')?.column).toBe('todo');

    // 2. Full swipe right (80 -> 210 = +130px) -> finishes card into Done
    const card1Btn = screen.getByRole('button', { name: 'Swipe me right' });
    dispatchPointer(card1Btn, 'pointerdown', { pointerId: 2, clientX: 80, clientY: 140 });
    dispatchPointer(window, 'pointermove', { pointerId: 2, clientX: 105, clientY: 141 });
    dispatchPointer(window, 'pointermove', { pointerId: 2, clientX: 210, clientY: 142 });
    await act(async () => {
      dispatchPointer(window, 'pointerup', { pointerId: 2, clientX: 210, clientY: 142 });
    });
    expect(latest.kanbanCards.find((c) => c.id === 'c1')?.column).toBe('done');
  });

  it('swipes a card left to open the native Card Actions bottom sheet and moves it to Doing', async () => {
    render(
      <PhoneHarness
        initialCards={[{ id: 'c1', column: 'todo', label: 'Left swipe card' }]}
      />,
    );

    const cardBtn = screen.getByRole('button', { name: 'Left swipe card' });
    dispatchPointer(cardBtn, 'pointerdown', { pointerId: 3, clientX: 260, clientY: 180 });
    dispatchPointer(window, 'pointermove', { pointerId: 3, clientX: 230, clientY: 181 });
    dispatchPointer(window, 'pointermove', { pointerId: 3, clientX: 130, clientY: 182 });
    await act(async () => {
      dispatchPointer(window, 'pointerup', { pointerId: 3, clientX: 130, clientY: 182 });
    });

    const sheet = within(screen.getByRole('dialog', { name: /Actions for Left swipe card/ }));
    fireEvent.click(sheet.getByRole('button', { name: 'Doing' }));
    expect(latest.kanbanCards[0]?.column).toBe('doing');
  });

  it('switches Board / Week (Day planner) / List from the thumb-reach bottom dock, uses quick-add chips, and opens two-detent sheets', async () => {
    render(
      <PhoneHarness
        initialCards={[{ id: 'c1', column: 'todo', label: 'Morning lecture', minutes: 45 }]}
        initialBoard={{ labels: [{ id: 'lab', name: 'Lab', hue: 'plum' }] }}
      />,
    );

    // Quick-add input + tappable chips above keyboard
    const input = screen.getByRole('textbox', { name: 'New card in To do' });
    fireEvent.focus(input);
    fireEvent.change(input, { target: { value: 'Prep apparatus' } });
    fireEvent.click(screen.getByRole('button', { name: 'Tomorrow' }));
    fireEvent.click(screen.getByRole('button', { name: '45m' }));
    fireEvent.click(screen.getByRole('button', { name: '#Lab' }));
    fireEvent.keyDown(input, { key: 'Enter' });

    const created = latest.kanbanCards.find((c) => c.label === 'Prep apparatus');
    expect(created).toBeDefined();
    expect(created?.minutes).toBe(45);
    expect(created?.labelIds).toEqual(['lab']);

    // Switch to Week (Day planner) via bottom thumb dock and open pull-up unplanned tray
    const dock = within(screen.getByRole('navigation', { name: 'Board views' }));
    fireEvent.click(dock.getByRole('button', { name: 'Week' }));
    fireEvent.click(screen.getByRole('button', { name: /Not planned yet/ }));
    expect(screen.getByText('Morning lecture')).toBeDefined();

    // Switch to List view via bottom dock
    fireEvent.click(dock.getByRole('button', { name: 'List' }));
    expect(screen.getByRole('group', { name: 'Sort cards' })).toBeDefined();

    // Open Board tools bottom sheet and filter
    fireEvent.click(dock.getByRole('button', { name: 'Board tools' }));
    const toolsSheet = within(screen.getByRole('dialog', { name: 'Board tools and filters' }));
    expect(toolsSheet.getByRole('slider', { name: 'Resize or close sheet' })).toBeDefined();
    fireEvent.change(toolsSheet.getByRole('searchbox', { name: 'Find words in cards' }), {
      target: { value: 'Prep' },
    });
    expect(screen.queryByText('Morning lecture')).toBeNull();
    expect(screen.getByText('Prep apparatus')).toBeDefined();
  });
});
