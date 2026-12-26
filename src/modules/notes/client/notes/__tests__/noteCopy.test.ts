// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { NoteDocument } from '../models/notes.models';
import { copyNoteText, noteToMarkdown, sendNoteCopy } from '../noteCopy';
import { canvasRepository } from '../repositories/canvas.repository';

const board = {
  id: 'n1',
  title: 'Trip: plan/ideas',
  contentType: 'kanban',
  kanbanColumns: [{ id: 'todo', label: 'To Do' }, { id: 'done', label: 'Done' }],
  kanbanCards: [
    { id: 1, column: 'todo', label: 'Book train', description: 'Window seat', dueDate: '2026-05-01T00:00:00.000Z', checklists: [{ id: 'c', text: 'Check times', completed: true }] },
    { id: 2, column: 'done', label: 'Pick dates' },
  ],
} as unknown as NoteDocument;
const drawing = { id: 'n2', title: 'Sketch', contentType: 'canvas' } as unknown as NoteDocument;

const setNavigator = (key: string, value: unknown) =>
  Object.defineProperty(navigator, key, { value, configurable: true });

describe('note copies', () => {
  const click = vi.fn();
  beforeEach(() => {
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(click);
    URL.createObjectURL = vi.fn(() => 'blob:copy');
    URL.revokeObjectURL = vi.fn();
  });
  afterEach(() => {
    click.mockReset();
    vi.restoreAllMocks();
    setNavigator('canShare', undefined);
    setNavigator('share', undefined);
  });

  it('writes a board as headed task lists', async () => {
    expect(await noteToMarkdown(board, null)).toBe(
      '# Trip: plan/ideas\n\n## To Do\n\n- [ ] Book train (due 2026-05-01)\n  Window seat\n  - [x] Check times\n\n## Done\n\n- [x] Pick dates\n',
    );
  });

  it('writes the words of a drawing in reading order and says when shapes are left out', async () => {
    const elements = [
      { type: 'text', text: 'second', x: 0, y: 50 },
      { type: 'text', text: 'first', x: 0, y: 10 },
      { type: 'text', text: 'gone', x: 0, y: 0, isDeleted: true },
    ];
    const load = vi.spyOn(canvasRepository, 'load');
    load.mockResolvedValue({ noteId: 'n2', scene: JSON.stringify({ elements }), schemaVersion: 1, savedAt: '' });
    expect(await noteToMarkdown(drawing, 'u1')).toBe('# Sketch\n\nfirst\n\nsecond\n');

    load.mockResolvedValue({ noteId: 'n2', scene: JSON.stringify({ elements: [...elements, { type: 'arrow', x: 0, y: 0 }] }), schemaVersion: 1, savedAt: '' });
    expect(await noteToMarkdown(drawing, 'u1')).toContain('not in this copy');
  });

  it('shares a .md file where the browser can', async () => {
    const share = vi.fn().mockResolvedValue(undefined);
    setNavigator('canShare', () => true);
    setNavigator('share', share);
    expect(await sendNoteCopy(board, null)).toBe('');
    expect(share.mock.calls[0][0].files[0].name).toBe('Trip plan ideas.md');
    expect(click).not.toHaveBeenCalled();
  });

  it('stays quiet when the share sheet is closed, and downloads when sharing is refused or missing', async () => {
    setNavigator('canShare', () => true);
    setNavigator('share', vi.fn().mockRejectedValue(new DOMException('', 'AbortError')));
    expect(await sendNoteCopy(board, null)).toBe('');
    expect(click).not.toHaveBeenCalled();

    setNavigator('share', vi.fn().mockRejectedValue(new DOMException('', 'NotAllowedError')));
    expect(await sendNoteCopy(board, null)).toBe('Copy downloaded.');
    setNavigator('canShare', undefined);
    expect(await sendNoteCopy(board, null)).toBe('Copy downloaded.');
    expect(click).toHaveBeenCalledTimes(2);
  });

  it('copies the text, and says so when the clipboard refuses', async () => {
    vi.stubGlobal('ClipboardItem', class { constructor(readonly items: Record<string, Promise<Blob>>) {} });
    const write = vi.fn().mockResolvedValue(undefined);
    setNavigator('clipboard', { write });
    expect(await copyNoteText(board, null)).toBe('Copied as text.');
    expect((await write.mock.calls[0][0][0].items['text/plain']).type).toBe('text/plain');
    write.mockRejectedValue(new Error('no'));
    expect(await copyNoteText(board, null)).toMatch(/Couldn’t copy/);
    vi.unstubAllGlobals();
  });
});
