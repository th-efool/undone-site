import { createHash } from 'node:crypto';
import type { CanvasDoc } from '@undone/canvas/core';

export interface McpNotebookRecord {
  id: string;
  title: string;
  description?: string;
  color: string;
  icon?: string;
  favorite: boolean;
  archived: boolean;
  order: number;
  createdAt: string;
  updatedAt: string;
}

export interface McpKanbanColumn {
  id: string;
  title: string;
  order: number;
  color?: string;
  hue?: 'teal' | 'amber' | 'plum' | 'blue' | 'red' | 'grey';
  limit?: number;
  folded?: boolean;
  finishes?: boolean;
  [key: string]: unknown;
}

export interface McpKanbanCard {
  id: string;
  columnId: string;
  title: string;
  description?: string;
  order: number;
  priority?: 'low' | 'medium' | 'high' | 'urgent';
  dueDate?: string;
  deadline?: string;
  tags?: string[];
  labelIds?: string[];
  minutes?: number;
  spentMinutes?: number;
  plannedAt?: string;
  doneAt?: string;
  archivedAt?: string;
  createdAt?: string;
  updatedAt?: string;
  [key: string]: unknown;
}

export interface McpKanbanNoteData {
  columns: McpKanbanColumn[];
  cards: McpKanbanCard[];
  labels?: Array<{ id: string; name: string; hue: string }>;
  background?: string;
  automations?: Record<string, unknown>;
  dayLimitMinutes?: number;
  customFields?: Array<Record<string, unknown>>;
  [key: string]: unknown;
}

export interface McpCanvasNoteData {
  elements?: unknown[];
  appState?: Record<string, unknown>;
  files?: Record<string, unknown>;
  doc?: CanvasDoc | Record<string, unknown>;
  schemaVersion?: 1 | 2;
  assetFileIds?: string[];
  assetHashes?: Record<string, string>;
}

export interface McpNoteRecord {
  id: string;
  notebookId: string;
  title: string;
  order: number;
  createdAt: string;
  updatedAt: string;
  tags?: string[];
  favorite?: boolean;
  archived?: boolean;
  contentType: 'canvas' | 'kanban' | 'markdown';
  canvasData?: McpCanvasNoteData;
  kanbanData?: McpKanbanNoteData;
  markdownData?: { markdown: string };
}

export interface McpScheduleTask {
  id: string;
  title: string;
  date: string;
  status: 'completed' | 'pending';
  noteId?: string;
  notebookId?: string;
  category?: string;
  priority?: 'low' | 'medium' | 'high' | 'urgent';
  reminderAt?: string;
  order?: number;
  createdAt: string;
  updatedAt: string;
}

export interface McpManifest {
  manifestVersion: 1;
  workspaceId: string;
  notebooks: Array<{ id: string; path: string; hash: string }>;
  notes: Array<{ id: string; path: string; hash: string; contentType: 'canvas' | 'kanban' | 'markdown' }>;
  assets: Array<{ id: string; path: string; sha256: string; gitSha: string; mimeType?: string }>;
  schedules?: Array<{ id: string; path: string; hash: string }>;
}

export interface WorkspaceSnapshot {
  workspaceId: string;
  commitSha?: string | null;
  manifest: McpManifest;
  notebooks: McpNotebookRecord[];
  notes: McpNoteRecord[];
  schedules: McpScheduleTask[];
}

export interface WorkspaceMutationBatch {
  commitMessage: string;
  upsertNotebooks?: McpNotebookRecord[];
  deleteNotebookIds?: string[];
  upsertNotes?: McpNoteRecord[];
  deleteNoteIds?: string[];
  upsertSchedules?: McpScheduleTask[];
  deleteScheduleIds?: string[];
}

export interface NotesStorageAdapter {
  loadSnapshot(): Promise<WorkspaceSnapshot>;
  commitBatch(batch: WorkspaceMutationBatch): Promise<{ commitSha: string; snapshot: WorkspaceSnapshot }>;
}

export function canonicalStringify(value: unknown): string {
  if (value === null || typeof value !== 'object') return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map(canonicalStringify).join(',')}]`;
  const obj = value as Record<string, unknown>;
  const keys = Object.keys(obj)
    .filter((k) => obj[k] !== undefined)
    .sort();
  return `{${keys.map((k) => `${JSON.stringify(k)}:${canonicalStringify(obj[k])}`).join(',')}}`;
}

export function sha256Hex(value: string): string {
  return createHash('sha256').update(value, 'utf8').digest('hex');
}
