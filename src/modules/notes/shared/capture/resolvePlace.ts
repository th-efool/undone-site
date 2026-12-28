import type { NotebookRecord, NoteRecord } from '../personal-workspace/contracts';
import { DEFAULT_SETTINGS, dayTitle, lessonName, type CaptureMeta, type CaptureSettings } from './contracts';

type Books = readonly NotebookRecord[];
type Notes = readonly NoteRecord[];

const slug = (value: string) => value.replace(/[^A-Za-z0-9-]+/g, '-').slice(0, 80);

/** Worked out, not random, so two devices that have not synced yet make the same record. */
const freeId = (wanted: string, taken: readonly { id: string }[]) => {
  const ids = new Set(taken.map((one) => one.id));
  let id = wanted;
  for (let n = 2; ids.has(id); n += 1) id = `${wanted}-${n}`;
  return id;
};

export function noteKey(meta: CaptureMeta, noteFor: CaptureSettings['noteFor']): string {
  if (noteFor === 'lesson') return `lesson:${meta.lessonId}`;
  if (noteFor === 'season') return `season:${meta.cohortId}:${meta.seasonId ?? meta.seasonOrder}`;
  if (noteFor === 'day') return `day:${meta.cohortId}:${meta.day}`;
  return `cohort:${meta.cohortId}`;
}

export function noteTitle(meta: CaptureMeta, noteFor: CaptureSettings['noteFor']): string {
  const title =
    noteFor === 'lesson' ? lessonName(meta)
      : noteFor === 'season' ? meta.seasonTitle || `Season ${meta.seasonOrder}`
        : noteFor === 'day' ? dayTitle(meta.day)
          : meta.cohortTitle;
  return title.slice(0, 200) || 'Untitled Note';
}

const noteOrder = (meta: CaptureMeta, noteFor: CaptureSettings['noteFor']) =>
  noteFor === 'lesson' ? meta.seasonOrder * 1000 + meta.lessonOrder
    : noteFor === 'season' ? meta.seasonOrder * 1000
      : noteFor === 'day' ? Math.floor(Date.parse(`${meta.day}T00:00:00Z`) / 86_400_000)
        : 0;

const TONES = ['#4f46e5', '#f59e0b', '#10b981', '#ef4444', '#8b5cf6'];

/** The notebook this cohort is kept in. Found by what it is for, never by its name. */
export function resolveNotebook(cohort: { id: string; title: string }, notebooks: Books, now: string): NotebookRecord {
  const live = notebooks.filter((one) => !one.archived);
  const wanted = `cohort-${slug(cohort.id)}`;
  const found = live.find((one) => one.capture?.cohorts.some(({ id }) => id === cohort.id)) ?? live.find((one) => one.id === wanted && !one.capture);
  const model = notebooks.find((one) => one.capture?.forNew);
  if (found) {
    const settings = found.capture?.settings ?? DEFAULT_SETTINGS;
    const known = found.capture?.cohorts ?? [];
    const before = known.find(({ id }) => id === cohort.id)?.title;
    if (before === cohort.title) return found;
    // The cohort got another name: the notebook follows only while nobody named it themself.
    return {
      ...found,
      title: before !== undefined && before === found.title && cohort.title ? cohort.title.slice(0, 200) : found.title,
      capture: { ...found.capture, settings, cohorts: [...known.filter(({ id }) => id !== cohort.id), cohort] },
      updatedAt: now,
    };
  }
  return {
    id: freeId(wanted, notebooks), title: cohort.title.slice(0, 200) || 'Untitled Notebook', description: '',
    color: TONES[live.length % TONES.length], favorite: false, archived: false, collapsed: false,
    order: notebooks.length, createdAt: now, updatedAt: now,
    capture: { cohorts: [cohort], settings: model?.capture?.settings ?? DEFAULT_SETTINGS },
  };
}

/** The note a capture belongs in: where the person sent this lesson, else the one that collects it, else a new one. */
export function resolveNote(meta: CaptureMeta, notebook: NotebookRecord, notes: Notes, now: string): NoteRecord {
  const settings = notebook.capture?.settings ?? DEFAULT_SETTINGS;
  const key = noteKey(meta, settings.noteFor);
  const live = notes.filter((note) => !note.archived && note.contentType === 'canvas');
  const wanted = `kept-${slug(key)}`;
  const found = live.find((note) => note.capture?.lessons?.includes(meta.lessonId))
    ?? live.find((note) => note.capture?.keys.includes(key))
    ?? live.find((note) => note.id === wanted && !note.capture);
  if (found) return found.capture ? found : { ...found, capture: { keys: [key], settings } };
  return {
    id: freeId(wanted, notes), notebookId: notebook.id, title: noteTitle(meta, settings.noteFor),
    order: noteOrder(meta, settings.noteFor), createdAt: now, updatedAt: now, ownerId: null, permission: 'owner',
    tags: [], favorite: false, shared: false, archived: false, contentType: 'canvas',
    canvasData: { elements: [], appState: { viewBackgroundColor: '#000000', theme: 'dark', gridSize: 20 }, assetFileIds: [], assetHashes: {}, schemaVersion: 1 },
    capture: { keys: [key], settings },
  };
}
