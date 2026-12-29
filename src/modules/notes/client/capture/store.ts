/** Everything that keeps, moves and arranges things from lessons. Each call is one step for every tab together. */
import type { AssetRecord, CanvasNoteRecord, NotebookRecord, NoteRecord } from '../../shared/personal-workspace/contracts';
import { capturesIn, insert, lift, recaption, remove, tidy, type Block, type El } from '../../shared/capture/arrange';
import { buildBlock, lessonLink } from '../../shared/capture/blocks';
import {
  DEFAULT_SETTINGS, lessonName, localDay,
  type CaptureInput, type CaptureMeta, type CaptureSettings, type LessonPlace, type NoteCapture,
} from '../../shared/capture/contracts';
import { noteKey, resolveNote, resolveNotebook } from '../../shared/capture/resolvePlace';
import { canvasRepository } from '../notes/repositories/canvas.repository';
import { LocalWorkspace } from '../personal-workspace/local/facade';

export interface KeptPlace { id: string; noteId: string; noteTitle: string; notebookTitle: string; /** The note was made for it. */ made?: boolean }
export interface KeptItem extends KeptPlace { meta: CaptureMeta; picture?: string; sound?: string }
export type Undo = () => Promise<void>;
type Drawing = { elements: El[]; appState: Record<string, unknown>; files: Record<string, unknown> };
type Cohort = { id: string; title: string };

const NOTHING: Drawing = { elements: [], appState: { viewBackgroundColor: '#000000', theme: 'dark', gridSize: 20 }, files: {} };
const isDrawing = (note: NoteRecord | null | undefined): note is CanvasNoteRecord => note?.contentType === 'canvas';
const elementsOf = (note: CanvasNoteRecord) => note.canvasData.elements as El[];
const settingsOf = (note: NoteRecord, books: NotebookRecord[]) =>
  note.capture?.settings ?? books.find(({ id }) => id === note.notebookId)?.capture?.settings ?? DEFAULT_SETTINGS;
const must = (receipt: { ok: boolean; error?: string }) => {
  if (!receipt.ok) throw new Error(receipt.error || 'This could not be saved on this device.');
};

async function work<T>(userId: string, run: (workspace: LocalWorkspace) => Promise<T>): Promise<T> {
  const workspace = LocalWorkspace.getLocalWorkspace(userId);
  if (!workspace.isReady()) await workspace.open({ userId });
  await canvasRepository.saveOpenEditors();
  const result = await workspace.exclusively(() => run(workspace));
  await workspace.announce();
  return result;
}

const records = async (workspace: LocalWorkspace) => {
  const repository = workspace.getRepository();
  const [books, notes] = await Promise.all([repository.getAllNotebooks<NotebookRecord>(), repository.getAllNotes<NoteRecord>()]);
  return { books, notes };
};

/** The drawing as it stands, with what a closed tab had not saved yet. */
async function drawingOf(workspace: LocalWorkspace, note: CanvasNoteRecord): Promise<Drawing> {
  const stored: Drawing = { elements: elementsOf(note), appState: note.canvasData.appState, files: {} };
  const buffer = await workspace.getRepository().getPersistedEditorBuffer(note.id).catch(() => null);
  const unsaved = buffer?.bufferPayload as Partial<Drawing> | undefined;
  if (!buffer?.isDirty || !Array.isArray(unsaved?.elements) || buffer.lastKeystrokeAt <= note.updatedAt) return stored;
  return { elements: unsaved.elements.filter((el) => !el.isDeleted), appState: unsaved.appState ?? stored.appState, files: unsaved.files ?? {} };
}

const write = async (workspace: LocalWorkspace, note: NoteRecord, drawing: Drawing, capture?: NoteCapture) =>
  must(await workspace.writeCanvasScene(note.id, drawing, {
    title: note.title, notebookId: note.notebookId, order: note.order, archived: note.archived ?? false, capture: capture ?? note.capture,
  }));

export async function keep(userId: string, input: CaptureInput): Promise<KeptPlace> {
  const now = new Date();
  const text = input.text?.trim();
  const meta: CaptureMeta = {
    ...input.place, id: crypto.randomUUID(), kind: input.kind, at: now.toISOString(), day: localDay(now),
    ...(input.file?.seconds && { length: input.file.seconds }),
    ...(text && { words: text.length > 280 ? `${text.slice(0, 279)}…` : text }),
  };
  return work(userId, async (workspace) => {
    const { books, notes } = await records(workspace);
    const book = resolveNotebook({ id: meta.cohortId, title: meta.cohortTitle }, books, meta.at);
    const note = resolveNote(meta, book, notes, meta.at);
    if (!isDrawing(note)) throw new Error('This note is not a drawing.');
    if (!books.includes(book)) must(await workspace.saveNotebook(book));
    const settings = settingsOf(note, [book]);
    const block = buildBlock(input, meta, settings, lessonLink(meta));
    const drawing = notes.some(({ id }) => id === note.id) ? await drawingOf(workspace, note) : NOTHING;
    const files = Object.fromEntries(Object.entries(block.files).map(([id, file]) => [id, { id, mimeType: file.mimeType, dataURL: file.dataUrl }]));
    await write(workspace, note, { ...drawing, elements: insert(drawing.elements, block, settings), files: { ...drawing.files, ...files } });
    return {
      id: meta.id, noteId: note.id, noteTitle: note.title, made: !notes.some(({ id }) => id === note.id),
      notebookTitle: books.find(({ id }) => id === note.notebookId)?.title ?? book.title,
    };
  });
}

/** Takes one thing out. The way back puts it where it now belongs. A note it made and that is empty again goes too. */
export async function takeOut(userId: string, noteId: string, id: string, newNote = false): Promise<Undo> {
  const taken = await work(userId, async (workspace) => {
    const note = await workspace.getRepository().getNote<NoteRecord>(noteId);
    if (!isDrawing(note)) return null;
    const drawing = await drawingOf(workspace, note);
    const block = lift(drawing.elements, id);
    if (!block) return null;
    const settings = note.capture?.settings ?? DEFAULT_SETTINGS;
    const elements = remove(drawing.elements, new Set([id]), settings);
    if (newNote && !elements.length) must(await workspace.deleteEntity('note', noteId));
    else await write(workspace, note, { ...drawing, elements });
    return { note, block, settings };
  });
  return async () => {
    if (!taken) return;
    await work(userId, async (workspace) => {
      const stored = await workspace.getRepository().getNote<NoteRecord>(noteId);
      const note = isDrawing(stored) ? stored : taken.note;
      const drawing = isDrawing(stored) ? await drawingOf(workspace, stored) : NOTHING;
      await write(workspace, note, { ...drawing, elements: insert(drawing.elements, taken.block, taken.settings) });
    });
  };
}

/** Moves one thing, or everything from its lesson and whatever follows, to another note. `null` makes a new one. */
export async function moveTo(userId: string, from: KeptPlace, targetId: string | null, whole: boolean): Promise<KeptPlace> {
  return work(userId, async (workspace) => {
    const { books, notes } = await records(workspace);
    const source = notes.find(({ id }) => id === from.noteId);
    if (!isDrawing(source)) throw new Error('That note is gone.');
    const sourceDrawing = await drawingOf(workspace, source);
    const meta = capturesIn(sourceDrawing.elements).find(({ id }) => id === from.id);
    if (!meta) throw new Error('That is no longer in this note.');

    const now = new Date().toISOString();
    const home = books.find(({ id }) => id === source.notebookId)!;
    const settings = settingsOf(source, books);
    const found = notes.find(({ id }) => id === targetId);
    if (targetId && !isDrawing(found)) throw new Error('That note is gone.');
    const target: CanvasNoteRecord = isDrawing(found) ? found : {
      ...source, id: `kept-${crypto.randomUUID()}`, title: lessonName(meta).slice(0, 200), createdAt: now, updatedAt: now,
      favorite: false, tags: [], order: source.order, canvasData: { elements: [], appState: NOTHING.appState }, capture: { keys: [], settings },
    };
    if (target.id === source.id) return from;
    const rules = settingsOf(target, books);
    const targetDrawing = found ? await drawingOf(workspace, target) : NOTHING;

    const ids = capturesIn(sourceDrawing.elements).filter((one) => (whole ? one.lessonId === meta.lessonId : one.id === meta.id)).map(({ id }) => id);
    let into = targetDrawing.elements;
    const drawnIds = new Set<string>();
    for (const id of ids) {
      const block = lift(sourceDrawing.elements, id)!;
      block.drawn.forEach((el) => drawnIds.add(el.id));
      into = insertWithDrawings(into, block, rules);
    }
    // A page of tiles shows it as one. In a drawing it is a box with words.
    if (!targetDrawing.elements.some((el) => el.tile && !el.isDeleted)) into = into.map(({ tile: _tile, tileOf: _tileOf, ...el }) => el as El);
    const left = remove(sourceDrawing.elements, new Set(ids), settings).filter((el) => !drawnIds.has(el.id));

    if (whole) {
      for (const note of notes) {
        if (!note.capture?.lessons?.includes(meta.lessonId) || note.id === target.id || note.id === source.id || !isDrawing(note)) continue;
        await write(workspace, note, await drawingOf(workspace, note), without(note.capture, meta.lessonId));
      }
    }
    const targetCapture = target.capture ?? { keys: [], settings: rules };
    // First the new place: a crash in between leaves it twice, never not at all.
    await write(workspace, target, { ...targetDrawing, elements: into, files: { ...sourceDrawing.files, ...targetDrawing.files } },
      whole ? { ...targetCapture, lessons: [...new Set([...(targetCapture.lessons ?? []), meta.lessonId])] } : targetCapture);
    await write(workspace, left.length ? source : { ...source, archived: true }, { ...sourceDrawing, elements: left },
      source.capture && (whole ? without(source.capture, meta.lessonId) : source.capture));
    return { id: from.id, noteId: target.id, noteTitle: target.title, notebookTitle: books.find(({ id }) => id === target.notebookId)?.title ?? home.title };
  });
}

const without = ({ lessons, ...capture }: NoteCapture, lessonId: string): NoteCapture => {
  const left = lessons?.filter((id) => id !== lessonId) ?? [];
  return { ...capture, ...(left.length && { lessons: left }) };
};

/** Inserts a lifted block with what was drawn on it, each where it was on the block. */
function insertWithDrawings(elements: El[], block: Block & { drawn: El[] }, settings: CaptureSettings): El[] {
  const [first] = block.elements;
  const placed = insert(elements, { meta: block.meta, elements: block.elements.map((el) => recaption(el, block.meta, settings)) }, settings);
  const now = placed.find((el) => el.id === first.id)!;
  return [...placed, ...block.drawn.map((el) => ({ ...el, x: el.x + now.x - first.x, y: el.y + now.y - first.y }))];
}

/** Everything kept from one lesson, in the order of the lesson. */
export async function listLesson(userId: string, lessonId: string): Promise<KeptItem[]> {
  const workspace = LocalWorkspace.getLocalWorkspace(userId);
  if (!workspace.isReady()) await workspace.open({ userId });
  const { books, notes } = await records(workspace);
  const repository = workspace.getRepository();
  const items = new Map<string, KeptItem>();
  // A duplicated note holds the same things; the one that collects them goes first.
  for (const note of [...notes].sort((a, b) => Number(Boolean(b.capture)) - Number(Boolean(a.capture)))) {
    if (!isDrawing(note) || note.archived) continue;
    for (const meta of capturesIn(elementsOf(note))) {
      if (meta.lessonId !== lessonId || items.has(meta.id)) continue;
      const asset = meta.kind === 'text' || meta.kind === 'quote' ? null : await repository.getAsset<AssetRecord>(`${meta.id}-file`);
      const url = asset && `data:${asset.mimeType};base64,${asset.base64Data}`;
      items.set(meta.id, {
        id: meta.id, meta, noteId: note.id, noteTitle: note.title,
        notebookTitle: books.find(({ id }) => id === note.notebookId)?.title ?? '',
        ...(url && (asset!.mimeType.startsWith('audio/') ? { sound: url } : { picture: url })),
      });
    }
  }
  return [...items.values()].sort(({ meta: a }, { meta: b }) => a.chunkOrder - b.chunkOrder || (a.second ?? 0) - (b.second ?? 0) || (a.at < b.at ? -1 : 1));
}

/** The notes something can be moved to, the last used first. */
export async function targets(userId: string): Promise<{ id: string; title: string; notebook: string }[]> {
  const { books, notes } = await records(LocalWorkspace.getLocalWorkspace(userId));
  return notes
    .filter((note) => !note.archived && isDrawing(note))
    .sort((a, b) => (a.updatedAt < b.updatedAt ? 1 : -1))
    .map((note) => ({ id: note.id, title: note.title, notebook: books.find(({ id }) => id === note.notebookId)?.title ?? '' }));
}

export async function notebookOf(userId: string, cohort: Cohort): Promise<NotebookRecord> {
  const workspace = LocalWorkspace.getLocalWorkspace(userId);
  if (!workspace.isReady()) await workspace.open({ userId });
  return resolveNotebook(cohort, (await records(workspace)).books, new Date().toISOString());
}

export async function listNotebooks(userId: string): Promise<NotebookRecord[]> {
  const workspace = LocalWorkspace.getLocalWorkspace(userId);
  if (!workspace.isReady()) await workspace.open({ userId });
  return (await records(workspace)).books.filter((book) => !book.archived);
}

export interface SettingsChange {
  settings: CaptureSettings;
  /** Sort what is already there the new way too. */
  rearrange: boolean;
  forNew: boolean;
  /** Cohorts that are to be kept in another notebook from now on, and their notes with them. */
  keepIn?: Record<string, string>;
}

/** Saves how a notebook keeps things. The way back restores every note it touched. */
export async function saveSettings(userId: string, book: NotebookRecord, change: SettingsChange): Promise<Undo> {
  const before = await work(userId, async (workspace) => {
    const { books, notes } = await records(workspace);
    const now = new Date().toISOString();
    const current = books.find(({ id }) => id === book.id) ?? book;
    const moving = Object.entries(change.keepIn ?? {}).filter(([, to]) => to !== current.id && books.some(({ id }) => id === to));
    const leaves = (cohortId: string) => moving.some(([id]) => id === cohortId);
    const cohorts = current.capture?.cohorts ?? [];
    const next = new Map<string, NotebookRecord>([[current.id, {
      ...current, updatedAt: now,
      capture: { cohorts: cohorts.filter(({ id }) => !leaves(id)), settings: change.settings, ...(change.forNew && { forNew: true }) },
    }]]);
    if (change.forNew) {
      for (const other of books) {
        if (other.id === current.id || !other.capture?.forNew) continue;
        next.set(other.id, { ...other, updatedAt: now, capture: { cohorts: other.capture.cohorts, settings: other.capture.settings } });
      }
    }
    for (const [cohortId, to] of moving) {
      const target = next.get(to) ?? books.find(({ id }) => id === to)!;
      const cohort = cohorts.find(({ id }) => id === cohortId)!;
      next.set(to, { ...target, updatedAt: now, capture: { settings: change.settings, ...target.capture, cohorts: [...(target.capture?.cohorts ?? []), cohort] } });
    }

    const old = { books: books.filter(({ id }) => next.has(id)), notes: [] as NoteRecord[], made: [] as string[] };
    for (const one of next.values()) must(await workspace.saveNotebook(one));

    const changed = new Map<string, NoteRecord>();
    const own = notes.filter((note) => !note.archived && isDrawing(note) && note.capture && note.notebookId === current.id);
    for (const note of own) {
      const from = new Set(capturesIn(elementsOf(note as CanvasNoteRecord)).map(({ cohortId }) => cohortId));
      const to = from.size === 1 ? moving.find(([id]) => from.has(id))?.[1] : undefined;
      if (to) changed.set(note.id, { ...note, notebookId: to });
    }
    if (change.rearrange) {
      const staying = own.filter((note) => !changed.has(note.id)) as CanvasNoteRecord[];
      for (const note of await regroup(workspace, staying, next.get(current.id)!, notes, now)) changed.set(note.id, note);
    }
    for (const note of changed.values()) {
      const stored = notes.find(({ id }) => id === note.id);
      if (stored) old.notes.push(stored);
      else old.made.push(note.id);
      if (isDrawing(note)) await write(workspace, note, { elements: elementsOf(note), appState: note.canvasData.appState, files: {} });
    }
    return old;
  });
  return () => work(userId, async (workspace) => {
    for (const one of before.books) must(await workspace.saveNotebook(one));
    for (const note of before.notes) {
      if (isDrawing(note)) await write(workspace, note, { elements: elementsOf(note), appState: note.canvasData.appState, files: {} });
    }
    for (const id of before.made) must(await workspace.deleteEntity('note', id));
  });
}

/** Puts everything in the notes it belongs in under the new settings, and lays each one out again. */
async function regroup(workspace: LocalWorkspace, own: CanvasNoteRecord[], book: NotebookRecord, notes: NoteRecord[], now: string): Promise<NoteRecord[]> {
  const settings = book.capture!.settings;
  const state = new Map<string, CanvasNoteRecord>();
  for (const note of own) {
    const { elements, appState } = await drawingOf(workspace, note);
    state.set(note.id, { ...note, canvasData: { ...note.canvasData, elements, appState }, capture: { ...note.capture!, settings } });
  }
  const all = () => [...notes.filter(({ id }) => !state.has(id)), ...state.values()];
  const keys = (note: CanvasNoteRecord, noteFor: CaptureSettings['noteFor']) =>
    [...new Set(capturesIn(elementsOf(note)).map((meta) => noteKey(meta, noteFor)))];
  // Only notes that still say the same under the new settings go on collecting; the rest give up what they had.
  for (const note of state.values()) {
    const old = own.find(({ id }) => id === note.id)!.capture!;
    if (old.settings.noteFor !== settings.noteFor && note.capture!.keys.length) state.set(note.id, { ...note, capture: { ...note.capture!, keys: [] } });
  }
  for (const { id: noteId } of own) {
    const note = state.get(noteId)!;
    const old = own.find(({ id }) => id === noteId)!.capture!;
    if (old.settings.noteFor === settings.noteFor || !old.keys.length) continue;
    for (const meta of capturesIn(elementsOf(note))) {
      if (old.lessons?.includes(meta.lessonId)) continue;
      const source = state.get(noteId)!;
      const target = resolveNote(meta, book, all(), now) as CanvasNoteRecord;
      if (target.id === noteId) continue;
      const block = lift(elementsOf(source), meta.id)!;
      const drawn = new Set(block.drawn.map(({ id }) => id));
      state.set(noteId, { ...source, canvasData: { ...source.canvasData, elements: remove(elementsOf(source), new Set([meta.id]), old.settings).filter(({ id }) => !drawn.has(id)) } });
      state.set(target.id, { ...target, canvasData: { ...target.canvasData, elements: insertWithDrawings(elementsOf(target), block, settings) } });
    }
    const left = state.get(noteId)!;
    if (!elementsOf(left).length) state.set(noteId, { ...left, archived: true });
    else if (keys(left, settings.noteFor).length === 0) state.set(noteId, { ...left, capture: { ...left.capture!, keys: [] } });
  }
  return [...state.values()].map((note) => ({ ...note, canvasData: { ...note.canvasData, elements: tidy(headless(elementsOf(note)), settings) } }));
}

/** Headings of the old layout go; `tidy` makes the ones the new layout needs. */
const headless = (elements: El[]) => (capturesIn(elements).length ? elements.filter((el) => !el.customData?.captureHead) : elements);

/** Lays one note out again after somebody moved things about. */
export async function tidyNote(userId: string, noteId: string): Promise<Undo> {
  const before = await work(userId, async (workspace) => {
    const { books, notes } = await records(workspace);
    const note = notes.find(({ id }) => id === noteId);
    if (!isDrawing(note)) return null;
    const drawing = await drawingOf(workspace, note);
    await write(workspace, note, { ...drawing, elements: tidy(drawing.elements, settingsOf(note, books)) });
    return { note, drawing };
  });
  return async () => {
    if (before) await work(userId, (workspace) => write(workspace, before.note, before.drawing));
  };
}

export type { LessonPlace };
