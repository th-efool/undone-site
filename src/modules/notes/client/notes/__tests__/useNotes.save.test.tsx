// @vitest-environment jsdom
import { act, renderHook, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useNotes } from '../hooks/useNotes';
import { canvasRepository } from '../repositories/canvas.repository';
import { notesRepository } from '../repositories/notes.repository';

vi.mock('next-auth/react', () => ({
  useSession: () => ({ data: { user: { id: 'user-1' } }, status: 'authenticated' }),
}));

const loaded = {
  notebooks: [],
  notes: [{ id: 'note', title: 'Old', contentType: 'document', notebookId: 'nb' }],
  selectedNotebookId: null,
  selectedNoteId: 'note',
  notebookSort: 'manual',
  noteSort: 'manual',
  filter: 'all',
};

describe('useNotes saves the last edit', () => {
  const save = vi.fn();

  beforeEach(() => {
    save.mockReset().mockResolvedValue({ ok: true, localSaved: true });
    vi.spyOn(notesRepository, 'load').mockResolvedValue(loaded as never);
    vi.spyOn(notesRepository, 'save').mockImplementation(save);
    vi.spyOn(notesRepository, 'onExternalChange').mockReturnValue(() => undefined);
  });
  afterEach(() => vi.restoreAllMocks());

  const edited = async () => {
    const hook = renderHook(() => useNotes());
    await waitFor(() => expect(hook.result.current.syncStatus).toBe('saved'));
    act(() => hook.result.current.actions.patchNote('note', { title: 'New' }));
    expect(save).not.toHaveBeenCalled();
    return hook;
  };

  it('when Notes closes before the delay', async () => {
    const { unmount } = await edited();
    unmount();
    expect(save).toHaveBeenCalledTimes(1);
    expect(save.mock.calls[0][0].notes[0].title).toBe('New');
    expect(save.mock.calls[0][1]).toBe('user-1');
  });

  it('once when the browser goes to the background', async () => {
    const { unmount } = await edited();
    await act(async () => void window.dispatchEvent(new Event('pagehide')));
    unmount();
    expect(save).toHaveBeenCalledTimes(1);
  });
});

describe('useNotes keeps drawings', () => {
  const drawing = { noteId: 'note', scene: '{"elements":[1]}', schemaVersion: 1, savedAt: '' };
  const copyTo = vi.fn();

  beforeEach(() => {
    copyTo.mockReset().mockResolvedValue(undefined);
    const state = { ...loaded, notes: [{ ...loaded.notes[0], contentType: 'canvas' }] };
    vi.spyOn(notesRepository, 'load').mockResolvedValue(state as never);
    vi.spyOn(notesRepository, 'save').mockResolvedValue({ ok: true, localSaved: true } as never);
    vi.spyOn(notesRepository, 'onExternalChange').mockReturnValue(() => undefined);
    vi.spyOn(canvasRepository, 'load').mockResolvedValue(drawing);
    vi.spyOn(canvasRepository, 'copyTo').mockImplementation(copyTo);
  });
  afterEach(() => vi.restoreAllMocks());

  const opened = async () => {
    const hook = renderHook(() => useNotes());
    await waitFor(() => expect(hook.result.current.syncStatus).toBe('saved'));
    return hook;
  };

  it('in a duplicate', async () => {
    const { result } = await opened();
    await act(async () => result.current.actions.duplicateNote('note'));
    const copy = result.current.state!.notes[1];
    expect(copy.title).toBe('Old copy');
    await waitFor(() => expect(copyTo).toHaveBeenCalledWith(drawing, copy.id, { title: 'Old copy', notebookId: 'nb' }));
  });

  it('when a delete is undone', async () => {
    const { result } = await opened();
    await act(async () => result.current.actions.deleteNote('note', true));
    expect(result.current.state!.notes).toHaveLength(0);
    await act(async () => result.current.undo());
    expect(copyTo).toHaveBeenCalledWith(drawing, 'note', expect.objectContaining({ title: 'Old' }));
    expect(result.current.state!.notes).toHaveLength(1);
  });
});
