// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { UseNotesResult } from '@/src/modules/notes/client/notes/hooks/useNotes';
import { NotesMobile } from '../NotesMobile';

vi.mock('@/src/modules/notes/client/notes/components/CanvasEditorWrapper', () => ({ default: () => null }));
vi.mock('@/src/modules/notes/client/notes/components/KanbanEditorWrapper', () => ({ default: () => null }));

const now = new Date().toISOString();
const notebook = { id: 'nb', title: 'Research', color: '#4f46e5', order: 0, createdAt: now, updatedAt: now };
const note = {
  id: 'n1',
  notebookId: 'nb',
  title: 'Paper plan',
  contentType: 'kanban',
  kanbanColumns: [],
  kanbanCards: [],
  tags: [],
  order: 0,
  createdAt: now,
  updatedAt: now,
};

function model(notes: object[] = [note]) {
  const actions = { selectNote: vi.fn(), selectNotebook: vi.fn(), patchNote: vi.fn() };
  const value = {
    userId: null,
    sessionReady: true,
    state: { notebooks: [notebook], notes, selectedNotebookId: null, selectedNoteId: null },
    data: { notebooks: [{ ...notebook, visibleNotes: notes, noteCount: notes.length }], notes },
    toast: '',
    undo: vi.fn(),
    syncStatus: 'saved',
    actions,
  } as unknown as UseNotesResult;
  return { value, actions };
}

describe('NotesMobile', () => {
  beforeEach(() => window.history.replaceState(null, ''));
  afterEach(cleanup);

  it('walks notebooks, notes, editor and back with browser history', async () => {
    render(<NotesMobile model={model().value} />);
    fireEvent.click(screen.getByRole('button', { name: /Research/ }));
    expect(screen.getByRole('heading', { name: 'Research' })).toBeDefined();

    const rows = screen.getAllByRole('button', { name: /^Paper plan/ });
    fireEvent.click(rows[rows.length - 1]);
    expect(screen.getByRole('button', { name: 'Rename Paper plan' })).toBeDefined();
    expect(document.body.dataset.mobileNav).toBe('hidden');

    act(() => window.history.back());
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Rename Paper plan' })).toBeNull());
    expect(document.body.dataset.mobileNav).toBeUndefined();
    expect(screen.getByRole('heading', { name: 'Research' })).toBeDefined();
  });

  it('opens tasks as a screen of its own, and back leads home', async () => {
    document.title = 'Notes';
    render(<NotesMobile model={model().value} />);
    fireEvent.click(screen.getByRole('button', { name: 'Tasks' }));
    const field = screen.getByRole('textbox', { name: 'New task' });
    fireEvent.change(field, { target: { value: 'Read chapter 7 tomorrow 4pm 50m' } });
    fireEvent.submit(field);
    fireEvent.click(screen.getByRole('tab', { name: /^Next/ }));
    expect(screen.getByText('4pm, 50m')).toBeDefined();
    fireEvent.click(screen.getByRole('button', { name: 'Start a timer for “Read chapter 7”' }));
    expect(screen.getByRole('timer').textContent).toBe('50:00');

    act(() => window.history.back());
    await waitFor(() => expect(screen.queryByRole('textbox', { name: 'New task' })).toBeNull());

    // The timer goes along into a note, and leads to the tasks and back again.
    fireEvent.click(screen.getByRole('button', { name: /Paper plan/ }));
    fireEvent.click(screen.getByRole('button', { name: /left for “Read chapter 7”/ }));
    expect(screen.getByRole('textbox', { name: 'New task' })).toBeDefined();
    act(() => window.history.back());
    await waitFor(() => expect(screen.getByRole('button', { name: 'Rename Paper plan' })).toBeDefined());

    expect(document.title).toContain('Read chapter 7');
    act(() => window.history.back());
    fireEvent.click(await screen.findByRole('button', { name: 'Stop the timer' }));
    expect(document.title).toBe('Notes');
  });

  it('leaves out Continue writing when there is no note', () => {
    render(<NotesMobile model={model([]).value} />);
    expect(screen.queryByText('Continue writing')).toBeNull();
    expect(screen.getByRole('button', { name: 'Trash' })).toBeDefined();
  });

  it('moves the open note to trash, steps back and can undo it', async () => {
    const { value, actions } = model();
    render(<NotesMobile model={value} />);
    fireEvent.click(screen.getByRole('button', { name: /Paper plan/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Note options' }));
    fireEvent.click(screen.getByRole('button', { name: 'Move to trash' }));
    expect(actions.patchNote).toHaveBeenLastCalledWith('n1', { archived: true });
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Rename Paper plan' })).toBeNull());

    fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
    expect(actions.patchNote).toHaveBeenLastCalledWith('n1', { archived: false });
  });
});
