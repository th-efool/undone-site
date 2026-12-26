// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { LocalWorkspace } from '@/src/modules/notes/client/personal-workspace/local/facade';
import { canvasRepository } from '@/src/modules/notes/client/notes/repositories/canvas.repository';
import type { SharedState } from '@/src/modules/notes/shared/sharing';

const api = vi.hoisted(() => ({ mine: vi.fn(), start: vi.fn(), send: vi.fn(), sendPicture: vi.fn(), audience: vi.fn(), stop: vi.fn() }));
vi.mock('../api', async (original) => ({ ...(await original<object>()), shareApi: api }));
vi.mock('@excalidraw/excalidraw', () => ({ exportToCanvas: async () => null }));
import { ShareError } from '../api';
import { prepare } from '../content';
import { NoteSharing } from '../noteSharing';

const ME = 'maya';
const GIF = 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7';
const drawing = { id: 'p1', type: 'image', x: 0, y: 0, width: 20, height: 20, fileId: 'file1' };
const words = (text: string) => ({ id: 't1', type: 'text', x: 0, y: 0, width: 20, height: 20, text });
const state = (more: Partial<SharedState> = {}): SharedState => ({ id: 'abc', noteId: 'n1', open: true, cohorts: [], hidden: [], version: 2, editedAt: '2099-01-01T00:00:00.000Z', ...more });

let workspace: LocalWorkspace;
let sharing: NoteSharing;
const save = (elements: object[], files: Record<string, unknown> = {}) => workspace.saveCanvasScene('n1', { elements, files, appState: {} } as never, { title: 'Plan' });
beforeEach(async () => {
  LocalWorkspace.resetAllInstances();
  localStorage.clear();
  Object.values(api).forEach((mock) => mock.mockReset());
  workspace = LocalWorkspace.getLocalWorkspace(ME);
  await workspace.open({ userId: ME });
  expect((await save([words('Hello')])).ok).toBe(true);
  sharing = new NoteSharing(ME);
  api.mine.mockResolvedValue({ notes: [state()], cohorts: [] });
  api.send.mockResolvedValue({ version: 3 });
});
afterEach(() => { sharing.end(); vi.useRealTimers(); });

it('is there before anybody is let in', async () => {
  api.start.mockResolvedValue(state({ open: false, version: 1, editedAt: null }));
  api.audience.mockResolvedValue({ note: state() });
  await sharing.setAudience('n1', { open: true });
  expect(api.start).toHaveBeenCalledWith('n1', 'canvas');
  expect(api.send).toHaveBeenCalledWith('abc', expect.objectContaining({ version: 1, title: 'Plan', body: expect.objectContaining({ kind: 'canvas' }) }));
  expect(api.send.mock.invocationCallOrder[0]).toBeLessThan(api.audience.mock.invocationCallOrder[0]);
  expect(sharing.sharing.notes.get('n1')?.open).toBe(true);
});

it('follows a save, ten seconds later or as soon as the page goes away', async () => {
  await sharing.refresh();
  expect(api.send).not.toHaveBeenCalled();
  await save([words('Changed')]);
  await vi.waitFor(() => expect((sharing as unknown as { timers: Map<string, unknown> }).timers.size).toBe(1));
  expect(api.send).not.toHaveBeenCalled();
  window.dispatchEvent(new Event('pagehide'));
  await vi.waitFor(() => expect(sharing.sharing.notes.get('n1')?.version).toBe(3));
  expect(JSON.stringify(api.send.mock.calls[0][1].body)).toContain('Changed');
});

it('sends what changed while nobody was sending', async () => {
  api.mine.mockResolvedValue({ notes: [state({ editedAt: '2020-01-01T00:00:00.000Z' })], cohorts: [] });
  await sharing.refresh();
  await vi.waitFor(() => expect(api.send).toHaveBeenCalledTimes(1));
});

it('leaves something newer from another device alone', async () => {
  api.mine.mockResolvedValue({ notes: [state({ editedAt: '2020-01-01T00:00:00.000Z' })], cohorts: [] });
  api.send.mockResolvedValue({ stale: { version: 9, editedAt: '2099-01-01T00:00:00.000Z' } });
  await sharing.refresh();
  await vi.waitFor(() => expect(sharing.sharing.notes.get('n1')?.version).toBe(9));
  expect(api.send).toHaveBeenCalledTimes(1);
});

it('stops with a deleted note, offline too', async () => {
  await sharing.refresh();
  api.stop.mockRejectedValueOnce(new ShareError('offline', 0));
  await workspace.deleteEntity('note', 'n1');
  await vi.waitFor(() => expect(api.stop).toHaveBeenCalledTimes(1));
  expect(sharing.sharing.notes.size).toBe(0);
  api.stop.mockResolvedValue({ note: null });
  window.dispatchEvent(new Event('online'));
  await vi.waitFor(() => expect(api.stop).toHaveBeenCalledTimes(2));
  await vi.waitFor(() => expect(localStorage.getItem('undone.notes-unshare.maya')).toBeNull());
});

it('keeps pictures over a reload, and shares them', async () => {
  await save([drawing], { file1: { id: 'file1', mimeType: 'image/gif', dataURL: GIF } });
  // The editor may save again without handing over the bytes.
  await save([{ ...drawing, x: 5 }]);
  canvasRepository.setActiveUserId(ME);
  const again = await canvasRepository.load('n1');
  expect(JSON.parse(again!.scene).files.file1.dataURL).toBe(GIF);

  const note = await workspace.getRepository().getNote('n1');
  const { body, pictures } = await prepare(workspace.getRepository(), note as never, new Set());
  const [hash] = pictures.keys();
  expect(body).toMatchObject({ kind: 'canvas', files: { file1: hash } });

  await sharing.refresh();
  api.send.mockResolvedValueOnce({ missing: [hash] });
  await save([{ ...drawing, x: 9 }]);
  await vi.waitFor(() => expect((sharing as unknown as { timers: Map<string, unknown> }).timers.size).toBe(1));
  window.dispatchEvent(new Event('pagehide'));
  await vi.waitFor(() => expect(api.send).toHaveBeenCalledTimes(2));
  expect(api.sendPicture).toHaveBeenCalledWith('abc', hash, expect.any(Blob));
});
