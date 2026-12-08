import { describe, expect, it } from 'vitest';
import type { NotesStateEntity } from '../../models/notes.models';
import { mergeLegacySnapshot } from '../notes.repository';

const base: NotesStateEntity = {
  notebooks: [],
  notes: [],
  selectedNotebookId: null,
  selectedNoteId: null,
  notebookSort: 'manual',
  noteSort: 'manual',
  filter: 'all',
};

const note = (id: string, title: string, updatedAt: string) =>
  ({ id, title, updatedAt, notebookId: 'nb' }) as unknown as NotesStateEntity['notes'][number];

describe('mergeLegacySnapshot', () => {
  it('keeps newer local edits over a stale legacy snapshot', () => {
    const local = { ...base, notes: [note('a', 'local-new', '2026-12-02T00:00:00.000Z')] };
    const remote = { ...base, notes: [note('a', 'remote-old', '2026-12-01T00:00:00.000Z')] };
    expect(mergeLegacySnapshot(local, remote).notes[0].title).toBe('local-new');
  });

  it('takes strictly newer remote records and fills in missing ones', () => {
    const local = {
      ...base,
      notes: [note('a', 'local-old', '2026-12-01T00:00:00.000Z'), note('local-only', 'x', '2026-12-01T00:00:00.000Z')],
    };
    const remote = {
      ...base,
      notes: [note('a', 'remote-new', '2026-12-03T00:00:00.000Z'), note('b', 'remote-only', '2026-12-01T00:00:00.000Z')],
    };
    const merged = mergeLegacySnapshot(local, remote).notes;
    expect(merged.map((n) => [n.id, n.title])).toEqual([
      ['a', 'remote-new'],
      ['local-only', 'x'],
      ['b', 'remote-only'],
    ]);
  });
});
