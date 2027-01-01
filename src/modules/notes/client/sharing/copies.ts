import type { KanbanNoteData, KanbanNoteRecord, NoteRecord } from '@/src/modules/notes/shared/personal-workspace/contracts';
import { LocalWorkspace } from '@/src/modules/notes/client/personal-workspace/local/facade';
import { canvasRepository, type PagePatch } from '../notes/repositories/canvas.repository';
import type { CanvasSceneData } from '../notes/models/canvas.models';
import { drawPreview, prepare, shrink, type Prepared } from './content';
import { partsOf, type Change, type LiveCopy } from './live';
import { toDataUrl } from './copy';
import { pictureUrl } from './api';

type Element = Record<string, unknown> & { id: string };

/** The changes as elements of a page. `file` says where a picture is. */
export function pagePatch(changes: readonly Change[], file: (hash: string) => { dataURL: string; mimeType: string } | undefined): PagePatch {
  return (shown) => {
    const here = new Map((shown as Element[]).filter((element) => !element.tileOf).map((element) => [element.id, element]));
    const puts: unknown[] = [];
    const dels: string[] = [];
    const files: Record<string, unknown> = {};
    let background: string | undefined;
    for (const change of changes) {
      const [kind, id] = [change.key.slice(0, 2), change.key.slice(2)];
      if (kind === 'f/') {
        const found = typeof change.theirs === 'string' ? file(change.theirs) : undefined;
        if (found) files[id] = { id, ...found, assetHash: change.theirs, created: 0 };
      } else if (change.key === 'page') background = (change.theirs as { background?: string } | undefined)?.background || undefined;
      // The words of a tile are made from the tile.
      else if (kind === 'e/' && !id.endsWith(':words')) {
        const raw = here.get(id);
        const next = change.settle(raw) as Element | undefined;
        if (!next) { if (raw) dels.push(id); } else if (next !== raw) puts.push(next);
      }
    }
    return { puts, dels, background, files };
  };
}

const KINDS = { 'c/': 'columns', 'k/': 'cards', 'l/': 'labels' } as const;
/** The changes in a board. On its owner's device a card that somebody removes goes to the board's archive. */
export function patchBoard(data: KanbanNoteData, changes: readonly Change[], archive: boolean): KanbanNoteData {
  const next = { ...data } as unknown as Record<string, unknown>;
  for (const change of changes) {
    const name = KINDS[change.key.slice(0, 2) as keyof typeof KINDS];
    const id = change.key.slice(2);
    if (change.key === 'page') {
      const { columns, cards, labels, ...page } = next;
      const settled = change.settle(page) as Record<string, unknown> | undefined;
      for (const key of Object.keys(next)) if (!['columns', 'cards', 'labels'].includes(key)) delete next[key];
      Object.assign(next, settled, { columns, cards, ...(labels !== undefined && { labels }) });
    } else if (name) {
      const list = (next[name] ?? []) as { id: string; archivedAt?: string }[];
      const at = list.findIndex((one) => one.id === id);
      const raw = list[at];
      const settled = change.settle(raw?.archivedAt ? undefined : raw) as (typeof raw) | undefined;
      if (settled === undefined && !raw) continue;
      if (settled === undefined && raw.archivedAt) continue;
      const made = settled ?? (archive && name === 'cards' ? { ...raw, archivedAt: new Date().toISOString() } : null);
      next[name] = at < 0 ? [...list, made] : list.flatMap((one, n) => (n === at ? (made ? [made] : []) : [one]));
    }
  }
  const order = <T extends { order: number }>(list: T[]) => [...list].sort((a, b) => a.order - b.order);
  const board = next as unknown as KanbanNoteData;
  return { ...board, columns: order(board.columns), cards: order(board.cards) };
}

/** A note of this device that others may change. */
export function storedCopy(userId: string, noteId: string, shareId: () => string, kind: LiveCopy['kind']): LiveCopy {
  const workspace = LocalWorkspace.getLocalWorkspace(userId);
  const repository = workspace.getRepository();
  let made: Prepared | null = null;
  return {
    kind,
    read: async (skip) => {
      await canvasRepository.saveOpenEditors();
      const note = await repository.getNote<NoteRecord>(noteId);
      if (!note || note.archived) return null;
      made = await prepare(repository, note, skip);
      return { parts: partsOf(made.body), updatedAt: new Date(note.updatedAt).toISOString(), title: note.title };
    },
    preview: async () => (made ? drawPreview(made) : null),
    picture: async (hash) => {
      const asset = made?.pictures.get(hash) ?? (await repository.getAsset(hash));
      return asset ? shrink(asset) : null;
    },
    apply: async (changes) => {
      const hashes = new Set(changes.flatMap(({ key, theirs }) => {
        if (key.startsWith('f/') && typeof theirs === 'string') return [theirs];
        const cover = key.startsWith('k/') ? /^asset:\/\/([0-9a-f]{64})$/.exec(String((theirs as { cover?: string } | undefined)?.cover))?.[1] : undefined;
        return cover ? [cover] : [];
      }));
      const files = new Map<string, { dataURL: string; mimeType: string }>();
      await Promise.all([...hashes].map(async (hash) => {
        const asset = await repository.getAsset(hash);
        const dataURL = asset ? `data:${asset.mimeType};base64,${asset.base64Data}` : await toDataUrl(pictureUrl(shareId(), hash));
        files.set(hash, { dataURL, mimeType: /^data:([^;,]+)/.exec(dataURL)?.[1] ?? 'image/webp' });
      }));
      if (kind === 'canvas') {
        const patch = pagePatch(changes, (hash) => files.get(hash));
        const open = canvasRepository.openPage(noteId);
        if (open) return open(patch);
        const doc = await canvasRepository.load(noteId);
        if (!doc) throw new Error('This note isn’t on this device.');
        const { patchScene } = await import('@undone/notes-board/canvas');
        const scene = JSON.parse(doc.scene) as CanvasSceneData;
        const saved = await canvasRepository.save({ ...doc, scene: JSON.stringify(patchScene(scene, patch(scene.elements))), savedAt: new Date().toISOString() });
        if (!saved.ok) throw new Error(saved.error);
        return;
      }
      await canvasRepository.saveOpenEditors();
      await workspace.exclusively(async () => {
        const note = await repository.getNote<KanbanNoteRecord>(noteId);
        if (!note) return;
        const next = patchBoard(note.kanbanData, changes, true);
        // A picture from somebody else is kept here too, in the way the board keeps its own.
        const cards = next.cards.map((card) => {
          const found = card.cover?.startsWith('asset://') ? files.get(card.cover.slice(8)) : undefined;
          return found ? { ...card, cover: found.dataURL } : card;
        });
        const receipt = await workspace.apply({ type: 'save_kanban_note', note: { ...note, kanbanData: { ...next, cards }, updatedAt: new Date().toISOString() } });
        if (!receipt.ok) throw new Error(receipt.error);
      });
      await workspace.announce();
    },
  };
}

/** Pictures somebody puts on a note that is not theirs: made small, and named by what is in them. */
export class Pictures {
  private readonly names = new Map<string, string>();
  private readonly bytes = new Map<string, Blob>();
  constructor(private readonly address: (hash: string) => string) {}
  async nameOf(url: string): Promise<string | null> {
    const found = this.names.get(url) ?? /\/pictures\/([0-9a-f]{64})(?:$|\?)/.exec(url)?.[1] ?? /^asset:\/\/([0-9a-f]{64})$/.exec(url)?.[1];
    if (found) return found;
    const data = /^data:(image\/[\w.+-]+);base64,([^]+)$/.exec(url);
    if (!data) return null;
    const small = await shrink({ mimeType: data[1], base64Data: data[2] } as Parameters<typeof shrink>[0]);
    const hash = [...new Uint8Array(await crypto.subtle.digest('SHA-256', await small.arrayBuffer()))].map((byte) => byte.toString(16).padStart(2, '0')).join('');
    this.names.set(url, hash);
    this.bytes.set(hash, small);
    return hash;
  }
  get = (hash: string) => this.bytes.get(hash) ?? null;
  file = (hash: string) => ({ dataURL: this.address(hash), mimeType: 'image/webp' });
}

/** Somebody else's page, as it is in the open editor. */
export function pageCopy(pictures: Pictures, scene: () => CanvasSceneData, take: (patch: PagePatch) => Promise<void>): LiveCopy {
  return {
    kind: 'canvas',
    read: async (skip) => {
      const { elements, files, appState } = scene() as { elements: Element[]; files?: Record<string, { dataURL?: string }>; appState?: { viewBackgroundColor?: string } };
      const named: Record<string, string> = {};
      for (const element of elements) {
        const id = typeof element.fileId === 'string' ? element.fileId : null;
        const url = id && files?.[id]?.dataURL;
        const hash = url ? await pictures.nameOf(url).catch(() => null) : null;
        if (id && hash && !skip.has(hash)) named[id] = hash;
      }
      const shown = await Promise.all(elements.filter((element) => element.type !== 'image' || named[String(element.fileId)]).map(async (element) => {
        const hash = element.type === 'embeddable' && typeof element.link === 'string' ? await pictures.nameOf(element.link).catch(() => null) : null;
        return hash ? { ...element, link: `asset://${hash}` } : element;
      }));
      return { parts: partsOf({ kind: 'canvas', elements: shown, files: named, background: appState?.viewBackgroundColor ?? '' }), updatedAt: '' };
    },
    apply: (changes) => take(pagePatch(changes, pictures.file)),
    picture: async (hash) => pictures.get(hash),
  };
}

/** Somebody else's board, as it is on the screen. */
export function boardCopy(pictures: Pictures, board: () => KanbanNoteData, take: (change: (data: KanbanNoteData) => KanbanNoteData) => void): LiveCopy {
  return {
    kind: 'kanban',
    read: async (skip) => {
      const { columns, cards, ...page } = board();
      const named = await Promise.all(cards.filter((card) => !card.archivedAt).map(async (card) => {
        const hash = card.cover ? await pictures.nameOf(card.cover).catch(() => null) : null;
        return { ...card, cover: hash && !skip.has(hash) ? `asset://${hash}` : undefined };
      }));
      return { parts: partsOf({ ...page, kind: 'kanban', columns, cards: named }), updatedAt: '' };
    },
    apply: async (changes) => take((data) => patchBoard(data, changes, false)),
    picture: async (hash) => pictures.get(hash),
  };
}
