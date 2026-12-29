import { createHash } from 'node:crypto';

/**
 * What the Undone app keeps in a workspace, as `src/modules/notes/shared/personal-workspace/contracts.ts` defines it. Records may
 * carry fields this version doesn't know: they are passed on untouched, and new ones are only written if that contract has them.
 */
export interface NotebookRecord {
  id: string;
  title: string;
  description?: string;
  color: string;
  icon?: string;
  favorite: boolean;
  /** In the Trash. */
  archived: boolean;
  /** In the Archive. */
  away?: boolean;
  parentId?: string;
  examOn?: string;
  capture?: unknown;
  order: number;
  createdAt?: string;
  updatedAt?: string;
}

export type Priority = 'low' | 'medium' | 'high' | 'urgent';

export interface BoardLabel { id: string; name: string; hue: string }
export interface BoardColumn { id: string; title: string; order: number; hue?: string; limit?: number; finishes?: boolean; [more: string]: unknown }
export interface BoardCard {
  id: string;
  columnId: string;
  title: string;
  description?: string;
  order: number;
  priority?: Priority;
  dueDate?: string;
  deadline?: string;
  checklists?: { id: string; text: string; completed: boolean }[];
  labelIds?: string[];
  /** On the board's own archive, out of its lists. */
  archivedAt?: string;
  updatedAt?: string;
  [more: string]: unknown;
}

export interface CanvasData {
  doc?: Record<string, unknown>;
  elements: Record<string, unknown>[];
  appState: Record<string, unknown>;
  schemaVersion?: number;
  assetFileIds?: string[];
  assetHashes?: Record<string, string>;
}

export interface NoteRecord {
  id: string;
  notebookId: string;
  title: string;
  order: number;
  createdAt: string;
  updatedAt: string;
  ownerId?: string | null;
  permission?: string;
  tags?: string[];
  favorite?: boolean;
  /** In the Trash. */
  archived?: boolean;
  /** In the Archive. */
  away?: boolean;
  capture?: unknown;
  contentType: 'canvas' | 'kanban' | 'markdown';
  canvasData?: CanvasData;
  kanbanData?: { columns: BoardColumn[]; cards: BoardCard[]; labels?: BoardLabel[]; [more: string]: unknown };
  markdownData?: { markdown: string };
}

export interface TaskRecord {
  id: string;
  title: string;
  /** `2027-01-04` */
  date: string;
  status: 'completed' | 'pending';
  noteId?: string;
  notebookId?: string;
  category?: string;
  color?: string;
  priority?: Priority;
  /** As the app shows it: `3:00 PM`. */
  startTime?: string;
  endTime?: string;
  minutes?: number;
  pageDone?: boolean;
  pageDay?: string;
  repeat?: string;
  repeatOf?: string;
  steps?: { text: string; done: boolean }[];
  remind?: number;
  doneAt?: number;
  createdAt: string;
  updatedAt: string;
}

export interface Entry { id: string; path: string; hash: string }
export interface NoteEntry extends Entry { contentType: NoteRecord['contentType'] }

export interface Manifest {
  manifestVersion: 1;
  workspaceId: string;
  notebooks: Entry[];
  notes: NoteEntry[];
  canvases?: { noteId: string; path: string; hash: string }[];
  assets: { id: string; path: string; sha256: string; gitSha: string; mimeType?: string }[];
  /** One entry at most, for all tasks together. */
  schedules?: Entry[];
}

/** The files at one moment. */
export interface Version {
  /** Null in an empty workspace. */
  id: string | null;
  has(path: string): boolean | Promise<boolean>;
  /** Several at once, in order. Null for what isn't there. */
  read(paths: readonly string[]): Promise<(string | null)[]>;
}

export interface RepoFiles {
  /** Whose notes are expected here. */
  owner(): Promise<string>;
  open(): Promise<Version>;
  /** Writes (or, with null, removes) files on top of `version`. False when somebody else wrote in between. */
  commit(version: Version, files: ReadonlyMap<string, string | null>, message: string): Promise<boolean>;
}

/** Something the person or Claude can act on, as opposed to a fault in here. */
export class NotesError extends Error {
  override name = 'NotesError';
}

/** The same text the app hashes: sorted keys, nothing undefined. */
export function canonical(value: unknown): string {
  if (typeof value === 'number' && !Number.isFinite(value)) return 'null';
  if (value === null || typeof value !== 'object') return JSON.stringify(value) ?? 'null';
  if (Array.isArray(value)) return `[${value.map(canonical).join(',')}]`;
  const record = value as Record<string, unknown>;
  return `{${Object.keys(record).filter((key) => record[key] !== undefined).sort().map((key) => `${JSON.stringify(key)}:${canonical(record[key])}`).join(',')}}`;
}

export const sha256 = (text: string): string => createHash('sha256').update(text, 'utf8').digest('hex');
export const hashOf = (value: unknown): string => sha256(canonical(value));
