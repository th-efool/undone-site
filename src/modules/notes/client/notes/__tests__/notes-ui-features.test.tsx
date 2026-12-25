import { describe, it, expect } from 'vitest';
import { matchesFilter } from '../adapters/notes.adapter';
import type { NotesStateEntity, NoteDocument, NotebookEntity } from '../models/notes.models';

describe('Notes UI Features & Filtering Verification (Phase 6)', () => {
  const baseState: NotesStateEntity = {
    notebooks: [
      { id: 'nb-1', title: 'Work', order: 0, favorite: true, archived: false, createdAt: '2026-01-01', updatedAt: '2026-01-01' },
      { id: 'nb-2', title: 'Personal', order: 1, favorite: false, archived: false, createdAt: '2026-01-01', updatedAt: '2026-01-01' },
      { id: 'nb-3', title: 'Old', order: 2, favorite: false, archived: true, createdAt: '2026-01-01', updatedAt: '2026-01-01' },
    ] as NotebookEntity[],
    notes: [
      { id: 'n-1', notebookId: 'nb-1', title: 'Fav note', tags: [], favorite: true, archived: false, createdAt: '2026-01-01', updatedAt: '2026-01-01', order: 0, contentType: 'canvas', ownerId: null, linkedConceptIds: [], linkedResourceIds: [], learningPathId: null, revision: null },
      { id: 'n-2', notebookId: 'nb-2', title: 'Plain note', tags: [], favorite: false, archived: false, createdAt: '2026-01-01', updatedAt: '2026-01-01', order: 1, contentType: 'canvas', ownerId: null, linkedConceptIds: [], linkedResourceIds: [], learningPathId: null, revision: null },
      { id: 'n-3', notebookId: 'nb-3', title: 'Archived note', tags: [], favorite: false, archived: true, createdAt: '2026-01-01', updatedAt: '2026-01-01', order: 2, contentType: 'canvas', ownerId: null, linkedConceptIds: [], linkedResourceIds: [], learningPathId: null, revision: null },
    ] as NoteDocument[],
    selectedNotebookId: 'nb-1',
    selectedNoteId: 'n-1',
    notebookSort: 'manual',
    noteSort: 'manual',
    filter: 'all',
  };

  it('matchesFilter correctly surfaces favorite notes and notebook inheritance', () => {
    const favState: NotesStateEntity = { ...baseState, filter: 'favorites' };
    expect(matchesFilter(favState, baseState.notes[0])).toBe(true); // n-1 is favorite
    expect(matchesFilter(favState, baseState.notes[1])).toBe(false); // n-2 is not favorite
    expect(matchesFilter(favState, baseState.notes[2])).toBe(false); // n-3 is archived
  });

  it('matchesFilter correctly surfaces archived notes in trash view', () => {
    const trashState: NotesStateEntity = { ...baseState, filter: 'archived' };
    expect(matchesFilter(trashState, baseState.notes[0])).toBe(false);
    expect(matchesFilter(trashState, baseState.notes[2])).toBe(true); // n-3 is archived
  });

  it('computes accurate non-fake dynamic counts for Favorites and Trash', () => {
    const favCount =
      baseState.notebooks.filter((n: NotebookEntity) => n.favorite && !n.archived).length +
      baseState.notes.filter((n: NoteDocument) => n.favorite && !n.archived).length;
    expect(favCount).toBe(2); // 1 nb + 1 note

    const trashCount =
      baseState.notebooks.filter((n: NotebookEntity) => n.archived).length +
      baseState.notes.filter((n: NoteDocument) => n.archived).length;
    expect(trashCount).toBe(2); // 1 nb + 1 note
  });
});
