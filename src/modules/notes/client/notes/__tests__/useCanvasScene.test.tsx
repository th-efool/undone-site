// @vitest-environment jsdom
import { act, renderHook, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { useCanvasScene } from '../hooks/useCanvasScene';
import { canvasRepository } from '../repositories/canvas.repository';
import { canvasAdapter, CANVAS_SCHEMA_VERSION } from '../adapters/canvas.adapter';

vi.mock('../../personal-workspace/local/facade', () => ({
  LocalWorkspace: { getLocalWorkspace: () => ({ onExternalChange: () => () => {} }) },
}));

const scene = (id: string) => ({
  elements: [{ id, type: 'rectangle', version: 1, x: 0, y: 0, width: 10, height: 10, isDeleted: false }],
  appState: {},
  files: {},
});
const stored = (id: string) => ({ noteId: id, scene: canvasAdapter.serialize(scene(id) as never), schemaVersion: CANVAS_SCHEMA_VERSION, savedAt: '2026-01-01T00:00:00.000Z' });

/** Opens a note and keeps what every single render would have put on screen. */
function open(first: string) {
  const shown: { note: string; scene: string }[] = [];
  const hook = renderHook(({ id }) => {
    const canvas = useCanvasScene(id, 'someone');
    if (!canvas.loading && canvas.initialScene) shown.push({ note: id, scene: (canvas.initialScene.elements[0] as { id: string }).id });
    return canvas;
  }, { initialProps: { id: first } });
  return { ...hook, shown };
}

describe('useCanvasScene', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    vi.spyOn(canvasRepository, 'load').mockImplementation(async (id: string) => stored(id) as never);
    vi.spyOn(canvasRepository, 'saveImmediate').mockImplementation((() => undefined) as never);
  });

  it('never shows one note under the name of another', async () => {
    const { result, rerender, shown } = open('saturn');
    await waitFor(() => expect(result.current.loading).toBe(false));
    for (const id of ['kyoto', 'saturn']) {
      rerender({ id });
      await waitFor(() => expect(result.current.loading).toBe(false));
    }
    expect(shown.at(-1)).toEqual({ note: 'saturn', scene: 'saturn' });
    expect(shown.some(({ note }) => note === 'kyoto')).toBe(true);
    expect(shown.filter(({ note, scene: on }) => note !== on)).toEqual([]);
  });

  it('keeps unsaved work with its own note when the page closes before the next one is in', async () => {
    const { result, rerender } = open('saturn');
    await waitFor(() => expect(result.current.loading).toBe(false));
    act(() => result.current.handleSceneChange({ ...scene('saturn-edited') } as never));
    vi.mocked(canvasRepository.load).mockReturnValue(new Promise(() => {}) as never);
    rerender({ id: 'kyoto' });
    window.dispatchEvent(new Event('pagehide'));
    const saves = vi.mocked(canvasRepository.saveImmediate).mock.calls.map(([id]) => id);
    expect(saves).toContain('saturn');
    expect(saves).not.toContain('kyoto');
  });

  it('says so when the next note cannot be opened', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const { result, rerender } = open('saturn');
    await waitFor(() => expect(result.current.loading).toBe(false));
    vi.mocked(canvasRepository.load).mockRejectedValueOnce(new Error('no'));
    rerender({ id: 'kyoto' });
    await waitFor(() => expect(result.current.loadFailed).toBe(true));
    act(() => result.current.retryLoad());
    await waitFor(() => expect(result.current.initialScene?.elements[0]).toMatchObject({ id: 'kyoto' }));
    expect(result.current.loadFailed).toBe(false);
  });
});
