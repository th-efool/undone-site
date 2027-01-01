import { pictureIn, shownTitle, type SharedNoteView } from '@/src/modules/notes/shared/sharing';
import type { KanbanNoteRecord } from '@/src/modules/notes/shared/personal-workspace/contracts';
import { LocalWorkspace } from '@/src/modules/notes/client/personal-workspace/local/facade';
import { notesRepository } from '../notes/repositories/notes.repository';
import { pictureUrl } from './api';

type Element = Record<string, unknown>;

/** The note with its pictures where `address` says they are: on the server for reading, in the note itself for a copy. */
export function withPictures({ body, pictures }: SharedNoteView, address: (hash: string) => string) {
  const link = (value: unknown) => { const hash = pictureIn(value); return hash ? address(hash) : value; };
  if (body.kind === 'kanban') {
    const { kind: _kind, columns, cards, ...boardMeta } = body;
    return { ...boardMeta, columns, cards: cards.map((card) => ({ ...card, cover: link(card.cover) as string | undefined })) };
  }
  return {
    elements: body.elements.map((element): Element => ({ ...element, link: link(element.link) })),
    files: Object.fromEntries(Object.entries(body.files).map(([id, hash]) => [id, { id, mimeType: pictures[hash] ?? 'image/webp', dataURL: address(hash), created: 0 }])),
    appState: { viewBackgroundColor: body.background },
  };
}

const newId = (kind: string) => `${kind}-${Date.now()}-${Math.random().toString(16).slice(2)}`;
export const toDataUrl = async (url: string): Promise<string> => {
  const response = await fetch(url, { credentials: 'include' });
  if (!response.ok) throw new Error(`Picture: ${response.status}`);
  const blob = await response.blob();
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as string);
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
};

/** Puts a copy among this person's own notes, which nobody else ever changes. Returns its id. */
export async function saveCopy(note: SharedNoteView, userId: string | null): Promise<string> {
  const owner = userId ?? 'local-user';
  const here = new Map(await Promise.all(Object.keys(note.pictures).map(async (hash) => [hash, await toDataUrl(pictureUrl(note.id, hash))] as const)));
  const drawn = withPictures(note, (hash) => here.get(hash) ?? '');
  const state = await notesRepository.load(userId);
  const workspace = LocalWorkspace.getLocalWorkspace(owner);
  const now = new Date().toISOString();
  const must = (receipt: { ok: boolean; error?: string }) => { if (!receipt.ok) throw new Error(receipt.error); };

  let notebookId = state.notebooks.find((notebook) => notebook.title === 'Saved notes' && !notebook.archived)?.id;
  if (!notebookId) {
    notebookId = newId('nb');
    must(await workspace.saveNotebook({ id: notebookId, title: 'Saved notes', description: '', color: '#10b981', icon: '📝', favorite: false, archived: false, collapsed: false, order: state.notebooks.length, createdAt: now, updatedAt: now }));
  }
  const id = newId('note');
  const title = shownTitle(note).slice(0, 200);
  if ('cards' in drawn) {
    const { columns, cards, ...boardMeta } = drawn;
    const record: KanbanNoteRecord = { id, notebookId, title, order: 0, createdAt: now, updatedAt: now, contentType: 'kanban', kanbanData: { ...boardMeta, columns: columns!, cards: cards! } };
    must(await workspace.apply({ type: 'save_kanban_note', note: record }));
  } else must(await workspace.saveCanvasScene(id, drawn as { elements: Element[]; files: Record<string, unknown>; appState: unknown }, { title, notebookId }));
  return id;
}
