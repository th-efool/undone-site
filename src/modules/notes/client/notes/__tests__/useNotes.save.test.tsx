// @vitest-environment jsdom
import { act, renderHook, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useNotes } from '../hooks/useNotes';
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
