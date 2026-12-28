// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { LocalWorkspace } from '@/src/modules/notes/client/personal-workspace/local/facade';
import { canvasRepository } from '@/src/modules/notes/client/notes/repositories/canvas.repository';
import { notesRepository } from '@/src/modules/notes/client/notes/repositories/notes.repository';
import type { SharedNoteView } from '@/src/modules/notes/shared/sharing';
import { saveCopy } from '../copy';

const [A, B] = ['a'.repeat(64), 'b'.repeat(64)];
const base = { id: 'abc', title: 'Plan', mine: false, owner: { id: 'sam', name: 'Sam', username: 'sam', image: null }, version: 2 };
beforeEach(() => {
  LocalWorkspace.resetAllInstances();
  localStorage.clear();
  vi.stubGlobal('fetch', vi.fn(async (url: string) => (url.includes('/pictures/') ? { ok: true, blob: async () => new Blob([url.at(-1)!], { type: 'image/webp' }) } : new Response('{}', { status: 404 }))));
});
afterEach(() => vi.unstubAllGlobals());

it.each([['signed out', null], ['signed in', 'maya']])('saves a drawing with its pictures among my own notes (%s)', async (_who, me) => {
  const box = { x: 0, y: 0, width: 9, height: 9 };
  const note = { ...base, kind: 'canvas', pictures: { [A]: 'image/webp', [B]: 'image/webp' }, body: { kind: 'canvas', background: '', files: { f: A }, elements: [{ ...box, id: '1', type: 'image', fileId: 'f' }, { ...box, id: '2', type: 'embeddable', link: `asset://${B}` }] } } as unknown as SharedNoteView;
  const id = await saveCopy(note, me);
  canvasRepository.setActiveUserId(me ?? 'local-user');
  const scene = JSON.parse((await canvasRepository.load(id))!.scene);
  expect(scene.files.f.dataURL).toMatch(/^data:image\/webp;base64,/);
  expect(scene.elements[1]).toMatchObject({ type: 'image', link: null });
  expect(scene.files[scene.elements[1].fileId].dataURL).toMatch(/^data:image\/webp;base64,/);
  await saveCopy(note, me);
  const { notes, notebooks } = await notesRepository.load(me);
  expect(notes.find((one) => one.id === id)?.title).toBe('Plan');
  expect(notebooks.filter(({ title }) => title === 'Saved notes')).toHaveLength(1);
});

it('saves a board', async () => {
  const note = { ...base, kind: 'kanban', pictures: {}, body: { kind: 'kanban', columns: [{ id: 'todo', title: 'To do', order: 0 }], cards: [{ id: 'c', columnId: 'todo', title: 'Read', order: 0 }] } } as unknown as SharedNoteView;
  const id = await saveCopy(note, 'maya');
  const saved = await LocalWorkspace.getLocalWorkspace('maya').getRepository().getNote(id);
  expect(saved).toMatchObject({ contentType: 'kanban', kanbanData: { cards: [{ title: 'Read' }] } });
});
