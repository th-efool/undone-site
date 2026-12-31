/**
 * Shared Authoritative Contracts for Personal Workspace Persistence
 *
 * Implements frozen contracts from:
 * - Evidence Artifact E4: `plans/local-first-github-sync-validation/contracts.md`
 * - Authoritative JSON Schemas: `plans/local-first-github-sync-validation/schemas/`
 *   (notebook.json, note.json, asset.json, manifest.json, bundle.json)
 * - Domain compatibility with: `src/modules/notes/client/notes/models/notes.models.ts`
 */

import { z } from 'zod';
import { noteCaptureSchema, notebookCaptureSchema, type NoteCapture, type NotebookCapture } from '../capture/contracts';
import type { NotebookStyleRules } from '@undone/notes-board/surfaces';

export type { NotebookStyleRules };

export const notebookStyleRulesSchema = z.looseObject({
  pageMode: z.enum(['variety', 'fixed']).optional(),
  fixedSurface: z.string().max(40).optional(),
  surfacePool: z.enum(['light', 'dark', 'all']).optional(),
  surfacePoolHexes: z.array(z.string().max(40)).optional(),
  defaultGrid: z.enum(['none', 'dots', 'graph', 'engineering', 'ruled', 'isometric', 'cross']).optional(),
  defaultGridSize: z.number().int().min(8).max(96).optional(),
  itemColorMode: z.enum(['smart', 'single', 'by-kind', 'palette']).optional(),
  toneMood: z.enum(['mixed', 'pastel', 'vivid', 'deep']).optional(),
  singleHue: z.number().int().min(0).max(4).optional(),
  singleTone: z.number().int().min(0).max(2).optional(),
  singleCardHue: z.enum(['teal', 'amber', 'plum', 'blue', 'red', 'grey', 'paper']).optional(),
  paletteHues: z.array(z.number().int().min(0).max(4)).optional(),
  paletteCardHues: z.array(z.enum(['teal', 'amber', 'plum', 'blue', 'red', 'grey'])).optional(),
});

// ============================================================================
// 1. Workspace Identity & Scope
// ============================================================================

export interface WorkspaceScope {
  userId: string;
  workspaceId?: string;
  bindingEpoch?: number;
}

export const workspaceScopeSchema = z.object({
  userId: z.string().min(1, 'userId is required'),
  workspaceId: z.string().min(1).optional(),
  bindingEpoch: z.number().int().nonnegative().optional(),
});

/**
 * Returns the scoped IndexedDB database name according to E4 account isolation rules.
 * Throws an error if userId is missing or empty.
 */
export function getWorkspaceDatabaseName(scope: WorkspaceScope): string {
  if (!scope.userId || typeof scope.userId !== 'string' || scope.userId.trim() === '') {
    throw new Error('WorkspaceScope userId must be a non-empty string');
  }
  return `workspace_${scope.userId.trim()}`;
}

// ============================================================================
// 2. Notebook Records
// ============================================================================

export interface NotebookRecord {
  id: string;
  title: string;
  description?: string;
  color: string;
  icon?: string;
  favorite: boolean;
  shared?: boolean;
  archived: boolean;
  collapsed?: boolean;
  order: number;
  createdAt?: string;
  updatedAt?: string;
  /** Set on a notebook that keeps things from lessons. */
  capture?: NotebookCapture;
  /** The day these notes are studied for, as `YYYY-MM-DD`. */
  examOn?: string;
  /** Finished with and put in the Archive. `archived` is the Trash. */
  away?: boolean;
  /** The notebook it is inside of. One level. */
  parentId?: string;
  /** Per-notebook background, grid, and item color / randomness rules. */
  noteStyle?: NotebookStyleRules;
}

export const notebookRecordSchema = z.object({
  id: z.string().min(1, 'Notebook id is required'),
  title: z.string().min(1, 'Notebook title must be at least 1 character').max(200, 'Notebook title cannot exceed 200 characters'),
  description: z.string().max(1000, 'Notebook description cannot exceed 1000 characters').optional(),
  color: z.string().min(1, 'Notebook color is required'),
  icon: z.string().optional(),
  favorite: z.boolean(),
  shared: z.boolean().optional(),
  archived: z.boolean(),
  collapsed: z.boolean().optional(),
  order: z.number().int().min(0, 'Notebook order must be a non-negative integer'),
  createdAt: z.string().optional(),
  updatedAt: z.string().optional(),
  capture: notebookCaptureSchema.optional(),
  examOn: z.string().optional(),
  away: z.boolean().optional(),
  parentId: z.string().optional(),
  noteStyle: notebookStyleRulesSchema.optional(),
});

// ============================================================================
// 3. Note Content Payloads & Records (Discriminated Union)
// ============================================================================

export type NoteContentType = 'canvas' | 'kanban' | 'markdown';
export type NotePermission = 'viewer' | 'editor' | 'owner';

export interface CanvasNoteData {
  doc?: Record<string, unknown>;
  elements: Array<Record<string, unknown>>;
  appState: Record<string, unknown>;
  assetFileIds?: string[];
  schemaVersion?: number;
  assetHashes?: Record<string, string>;
}

export const canvasNoteDataSchema = z.object({
  doc: z.record(z.string(), z.unknown()).optional(),
  elements: z.array(z.record(z.string(), z.unknown())),
  appState: z.record(z.string(), z.unknown()),
  assetFileIds: z.array(z.string()).optional(),
  schemaVersion: z.number().int().optional(),
  assetHashes: z.record(z.string(), z.string()).optional(),
});

export type KanbanHue = 'teal' | 'amber' | 'plum' | 'blue' | 'red' | 'grey';

export const kanbanHueSchema = z.enum(['teal', 'amber', 'plum', 'blue', 'red', 'grey']);

export interface KanbanLabel {
  id: string;
  name: string;
  hue: KanbanHue;
  /** The day of the exam, as `YYYY-MM-DD`. */
  examDay?: string;
}

export const kanbanLabelSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1).max(60),
  hue: kanbanHueSchema,
  examDay: z.string().optional(),
});

export type KanbanRepeat = 'daily' | 'weekly' | 'monthly' | 'revision';

export const kanbanRepeatSchema = z.enum(['daily', 'weekly', 'monthly', 'revision']);

export interface KanbanHistoryItem {
  text: string;
  at: string;
}

export const kanbanHistoryItemSchema = z.object({
  text: z.string(),
  at: z.string(),
});

export type KanbanCustomFieldKind = 'text' | 'number' | 'select' | 'checkbox' | 'date';

export const kanbanCustomFieldKindSchema = z.enum(['text', 'number', 'select', 'checkbox', 'date']);

export interface KanbanCustomField {
  id: string;
  name: string;
  kind: KanbanCustomFieldKind;
  options?: string[];
  showOnCard?: boolean;
}

export const kanbanCustomFieldSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1).max(80),
  kind: kanbanCustomFieldKindSchema,
  options: z.array(z.string().max(80)).optional(),
  showOnCard: z.boolean().optional(),
});

export interface KanbanAutomations {
  tickStepsOnDone?: boolean;
  moveOnTimer?: boolean;
  doingColumnId?: string;
  moveQuietCards?: boolean;
  quietDays?: number;
  quietColumnId?: string;
  spacedRevision?: boolean;
  archiveFinished?: boolean;
  archiveDays?: number;
}

export const kanbanAutomationsSchema = z.looseObject({
  tickStepsOnDone: z.boolean().optional(),
  moveOnTimer: z.boolean().optional(),
  doingColumnId: z.string().optional(),
  moveQuietCards: z.boolean().optional(),
  quietDays: z.number().int().min(1).max(365).optional(),
  quietColumnId: z.string().optional(),
  spacedRevision: z.boolean().optional(),
  archiveFinished: z.boolean().optional(),
  archiveDays: z.number().int().min(1).max(365).optional(),
});

export interface KanbanColumn {
  id: string;
  title: string;
  order: number;
  hue?: KanbanHue;
  limit?: number;
  folded?: boolean;
  finishes?: boolean;
}

export const kanbanColumnSchema = z.looseObject({
  id: z.string().min(1, 'Column id is required'),
  title: z.string(),
  order: z.number().int(),
  hue: kanbanHueSchema.optional(),
  limit: z.number().int().nonnegative().optional(),
  folded: z.boolean().optional(),
  finishes: z.boolean().optional(),
});

export type KanbanPriority = 'low' | 'medium' | 'high' | 'urgent';

export interface KanbanChecklistItem {
  id: string;
  text: string;
  completed: boolean;
}

export const kanbanChecklistItemSchema = z.object({
  id: z.string().min(1),
  text: z.string(),
  completed: z.boolean(),
});

export interface KanbanAttachment {
  id: string;
  name: string;
  size: number;
  hash: string;
  mimeType: string;
  dataUrl?: string;
}

export const kanbanAttachmentSchema = z.object({
  id: z.string().min(1),
  name: z.string(),
  size: z.number().nonnegative(),
  hash: z.string(),
  mimeType: z.string(),
});

export type KanbanCustomFieldValue = string | number | boolean;

export const kanbanCustomFieldValueSchema = z.union([z.string(), z.number(), z.boolean()]);

export interface KanbanCard {
  id: string;
  columnId: string;
  title: string;
  description?: string;
  order: number;
  cover?: string;
  priority?: KanbanPriority;
  type?: string;
  deadline?: string;
  dueDate?: string;
  assetFileIds?: string[];
  checklists?: KanbanChecklistItem[];
  attachments?: KanbanAttachment[];
  createdAt?: string;
  updatedAt?: string;
  tags?: string[];
  labelIds?: string[];
  minutes?: number;
  spentMinutes?: number;
  plannedAt?: string;
  doneAt?: string;
  /** The column a finished card came from. */
  cameFrom?: string;
  /** Not shown on the board before this day. */
  hiddenUntil?: string;
  /** The first guess, once `minutes` was corrected to the usual pace. */
  guessMinutes?: number;
  repeat?: KanbanRepeat;
  revisionStep?: number;
  returnAt?: string;
  archivedAt?: string;
  history?: KanbanHistoryItem[];
  noteIds?: string[];
  fields?: Record<string, KanbanCustomFieldValue>;
  /** Optional contrasting card tint hue. */
  hue?: KanbanHue;
}

export const kanbanCardSchema = z.looseObject({
  id: z.string().min(1, 'Card id is required'),
  columnId: z.string().min(1, 'Card columnId is required'),
  title: z.string(),
  description: z.string().optional(),
  order: z.number().int(),
  cover: z.string().optional(),
  priority: z.enum(['low', 'medium', 'high', 'urgent']).optional(),
  type: z.string().optional(),
  deadline: z.string().optional(),
  dueDate: z.string().optional(),
  assetFileIds: z.array(z.string()).optional(),
  checklists: z.array(kanbanChecklistItemSchema).optional(),
  attachments: z.array(kanbanAttachmentSchema).optional(),
  createdAt: z.string().optional(),
  updatedAt: z.string().optional(),
  tags: z.array(z.string()).optional(),
  labelIds: z.array(z.string()).optional(),
  minutes: z.number().nonnegative().optional(),
  spentMinutes: z.number().nonnegative().optional(),
  plannedAt: z.string().optional(),
  doneAt: z.string().optional(),
  cameFrom: z.string().optional(),
  hiddenUntil: z.string().optional(),
  guessMinutes: z.number().nonnegative().optional(),
  repeat: kanbanRepeatSchema.optional(),
  revisionStep: z.number().int().min(0).max(10).optional(),
  returnAt: z.string().optional(),
  archivedAt: z.string().optional(),
  history: z.array(kanbanHistoryItemSchema).optional(),
  noteIds: z.array(z.string()).optional(),
  fields: z.record(z.string(), kanbanCustomFieldValueSchema).optional(),
  hue: kanbanHueSchema.optional(),
});

export interface KanbanNoteData {
  columns: KanbanColumn[];
  cards: KanbanCard[];
  labels?: KanbanLabel[];
  background?: string;
  grid?: string;
  cardColorMode?: string;
  automations?: KanbanAutomations;
  dayLimitMinutes?: number;
  customFields?: KanbanCustomField[];
}

export const kanbanNoteDataSchema = z.looseObject({
  columns: z.array(kanbanColumnSchema),
  cards: z.array(kanbanCardSchema),
  labels: z.array(kanbanLabelSchema).optional(),
  background: z.string().max(40).optional(),
  grid: z.string().max(40).optional(),
  cardColorMode: z.string().max(40).optional(),
  automations: kanbanAutomationsSchema.optional(),
  dayLimitMinutes: z.number().int().min(15).max(1440).optional(),
  customFields: z.array(kanbanCustomFieldSchema).optional(),
});

export interface MarkdownNoteData {
  markdown: string;
}

export const markdownNoteDataSchema = z.object({
  markdown: z.string(),
});

export interface BaseNoteRecord {
  id: string;
  notebookId: string;
  title: string;
  order: number;
  createdAt: string;
  updatedAt: string;
  ownerId?: string | null;
  permission?: NotePermission;
  tags?: string[];
  favorite?: boolean;
  shared?: boolean;
  archived?: boolean;
  /** Finished with and put in the Archive. `archived` is the Trash. */
  away?: boolean;
  /** Set on a note that collects things kept from lessons. */
  capture?: NoteCapture;
}

const baseNoteRecordSchemaFields = {
  id: z.string().min(1, 'Note id is required'),
  notebookId: z.string().min(1, 'notebookId is required'),
  title: z.string().min(1, 'Note title must be at least 1 character').max(200, 'Note title cannot exceed 200 characters'),
  order: z.number().int().min(0, 'Note order must be a non-negative integer'),
  createdAt: z.string(),
  updatedAt: z.string(),
  ownerId: z.string().nullable().optional(),
  permission: z.enum(['viewer', 'editor', 'owner']).optional(),
  tags: z.array(z.string()).optional(),
  favorite: z.boolean().optional(),
  shared: z.boolean().optional(),
  archived: z.boolean().optional(),
  away: z.boolean().optional(),
  capture: noteCaptureSchema.optional(),
};

export interface CanvasNoteRecord extends BaseNoteRecord {
  contentType: 'canvas';
  canvasData: CanvasNoteData;
}

export const canvasNoteRecordSchema = z.object({
  ...baseNoteRecordSchemaFields,
  contentType: z.literal('canvas'),
  canvasData: canvasNoteDataSchema,
});

export interface KanbanNoteRecord extends BaseNoteRecord {
  contentType: 'kanban';
  kanbanData: KanbanNoteData;
}

export const kanbanNoteRecordSchema = z.object({
  ...baseNoteRecordSchemaFields,
  contentType: z.literal('kanban'),
  kanbanData: kanbanNoteDataSchema,
});

export interface MarkdownNoteRecord extends BaseNoteRecord {
  contentType: 'markdown';
  markdownData: MarkdownNoteData;
}

export const markdownNoteRecordSchema = z.object({
  ...baseNoteRecordSchemaFields,
  contentType: z.literal('markdown'),
  markdownData: markdownNoteDataSchema,
});

export type NoteRecord = CanvasNoteRecord | KanbanNoteRecord | MarkdownNoteRecord;

export const noteRecordSchema = z.discriminatedUnion('contentType', [
  canvasNoteRecordSchema,
  kanbanNoteRecordSchema,
  markdownNoteRecordSchema,
]);

// ============================================================================
// 3.5 Schedules & Reminders (Tasks)
// ============================================================================

export type ScheduleTaskStatus = 'completed' | 'pending';

export interface ScheduleTaskRecord {
  id: string;
  title: string;
  date: string;
  status: ScheduleTaskStatus;
  noteId?: string;
  notebookId?: string;
  category?: string;
  color?: string;
  priority?: KanbanPriority;
  reminderAt?: string;
  /** As the task list shows them: `3:00 PM`. */
  startTime?: string;
  endTime?: string;
  minutes?: number;
  /** Focus rounds finished on it. */
  rounds?: number;
  /** For a task written in a note: what that note last said. */
  pageDone?: boolean;
  pageDay?: string;
  repeat?: string;
  repeatOf?: string;
  steps?: { text: string; done: boolean }[];
  remind?: number;
  doneAt?: number;
  order?: number;
  createdAt: string;
  updatedAt: string;
}

export const scheduleTaskRecordSchema = z.object({
  id: z.string().min(1, 'Task id is required'),
  title: z.string().min(1, 'Task title is required'),
  date: z.string().min(1, 'Task date is required'),
  status: z.enum(['completed', 'pending']),
  noteId: z.string().optional(),
  notebookId: z.string().optional(),
  category: z.string().optional(),
  color: z.string().optional(),
  priority: z.enum(['low', 'medium', 'high', 'urgent']).optional(),
  reminderAt: z.string().optional(),
  startTime: z.string().optional(),
  endTime: z.string().optional(),
  minutes: z.number().optional(),
  rounds: z.number().optional(),
  pageDone: z.boolean().optional(),
  pageDay: z.string().optional(),
  repeat: z.string().optional(),
  repeatOf: z.string().optional(),
  steps: z.array(z.object({ text: z.string(), done: z.boolean() })).optional(),
  remind: z.number().optional(),
  doneAt: z.number().optional(),
  order: z.number().int().optional(),
  createdAt: z.string(),
  updatedAt: z.string(),
});

// ============================================================================
// 4. Asset Records & Constraints
// ============================================================================

export type AssetMimeType =
  | 'image/png'
  | 'image/jpeg'
  | 'image/svg+xml'
  | 'image/webp'
  | 'image/gif'
  | 'image/apng'
  | 'audio/mpeg'
  | 'audio/ogg'
  | 'audio/wav'
  | 'audio/webm'
  | 'audio/mp4'
  | 'video/mp4'
  | 'video/webm'
  | 'application/pdf'
  | 'application/octet-stream'
  | (string & {});

export interface AssetRecord {
  id: string;
  hash: string; // Cryptographic SHA-256 of decoded raw binary payload
  mimeType: AssetMimeType;
  byteLength: number;
  base64Data: string;
}

export const assetRecordSchema = z.object({
  id: z.string().min(1, 'Asset id is required'),
  hash: z.string().regex(/^[0-9a-f]{64}$/, 'hash must be a 64-character lowercase hexadecimal SHA-256 string'),
  mimeType: z.string().min(1, 'mimeType is required'),
  byteLength: z.number().int().min(1, 'byteLength must be at least 1 byte').max(5 * 1024 * 1024, 'byteLength cannot exceed 5 MiB ceiling'),
  base64Data: z.string().min(1, 'base64Data is required'),
});

// ============================================================================
// 5. Outbox Mutations & Atomic Generations
// ============================================================================

export type OutboxMutationType = 'create' | 'update' | 'delete';
export type OutboxEntityType = 'notebook' | 'note' | 'asset' | 'schedule';
export type OutboxMutationStatus = 'pending' | 'in_flight' | 'acknowledged' | 'failed';

export interface OutboxMutation {
  id: string;
  clientTimestamp: string;
  mutationType: OutboxMutationType;
  entityType: OutboxEntityType;
  entityId: string;
  payload: unknown;
  baseVersion?: number | string | null;
  status: OutboxMutationStatus;
  retryCount: number;
  generation: number;
  error?: string;
}

export const outboxMutationSchema = z.object({
  id: z.string().min(1, 'Outbox mutation id is required'),
  clientTimestamp: z.string().min(1, 'clientTimestamp is required'),
  mutationType: z.enum(['create', 'update', 'delete']),
  entityType: z.enum(['notebook', 'note', 'asset', 'schedule']),
  entityId: z.string().min(1, 'entityId is required'),
  payload: z.unknown(),
  baseVersion: z.union([z.number(), z.string()]).nullable().optional(),
  status: z.enum(['pending', 'in_flight', 'acknowledged', 'failed']),
  retryCount: z.number().int().min(0),
  generation: z.number().int().min(0),
  error: z.string().optional(),
});

// Alias for backwards compatibility with validation harness
export type OutboxEntry = OutboxMutation;

// ============================================================================
// 6. Remote Git Repository Layout & Manifest
// ============================================================================

export interface ManifestNotebookEntry {
  id: string;
  path: string; // e.g. "undone/notebooks/nb-synthetic-01.json"
  hash: string; // SHA-256 of canonical JSON payload
}

export const manifestNotebookEntrySchema = z.object({
  id: z.string().min(1),
  path: z.string().min(1),
  hash: z.string().regex(/^[0-9a-f]{64}$/),
});

export interface ManifestNoteEntry {
  id: string;
  path: string; // e.g. "undone/notes/note-canvas-01.json"
  hash: string; // SHA-256 of canonical JSON payload
  contentType: NoteContentType;
}

export const manifestNoteEntrySchema = z.object({
  id: z.string().min(1),
  path: z.string().min(1),
  hash: z.string().regex(/^[0-9a-f]{64}$/),
  contentType: z.enum(['canvas', 'kanban', 'markdown']),
});

export interface ManifestCanvasEntry {
  noteId: string;
  path: string;
  hash: string;
}

export const manifestCanvasEntrySchema = z.object({
  noteId: z.string().min(1),
  path: z.string().min(1),
  hash: z.string().regex(/^[0-9a-f]{64}$/),
});

export interface ManifestAssetEntry {
  id: string;
  path: string; // e.g. "undone/assets/<sha256>.png"
  sha256: string; // SHA-256 of raw decoded binary bytes
  gitSha: string; // Git object SHA-1 ("blob <len>\0<bytes>")
  mimeType?: string;
}

export const manifestAssetEntrySchema = z.object({
  id: z.string().min(1),
  path: z.string().min(1),
  sha256: z.string().regex(/^[0-9a-f]{64}$/),
  gitSha: z.string().regex(/^[0-9a-f]{40}$/),
  mimeType: z.string().optional(),
});

export interface ManifestScheduleEntry {
  id: string;
  path: string;
  hash: string;
}

export const manifestScheduleEntrySchema = z.object({
  id: z.string().min(1),
  path: z.string().min(1),
  hash: z.string().regex(/^[0-9a-f]{64}$/),
});

export interface WorkspaceManifest {
  manifestVersion: 1;
  workspaceId: string;
  notebooks: ManifestNotebookEntry[];
  notes: ManifestNoteEntry[];
  canvases?: ManifestCanvasEntry[];
  assets: ManifestAssetEntry[];
  schedules?: ManifestScheduleEntry[];
}

export const workspaceManifestSchema = z.object({
  manifestVersion: z.literal(1),
  workspaceId: z.string().min(1),
  notebooks: z.array(manifestNotebookEntrySchema),
  notes: z.array(manifestNoteEntrySchema),
  canvases: z.array(manifestCanvasEntrySchema).optional(),
  assets: z.array(manifestAssetEntrySchema),
  schedules: z.array(manifestScheduleEntrySchema).optional(),
});

// ============================================================================
// 7. Receipts, Summaries & Local State Bundles
// ============================================================================

export interface LocalReceipt {
  ok: boolean;
  committedAt: string | null;
  outboxEntryId: string | null;
  error?: string;
}

export const localReceiptSchema = z.object({
  ok: z.boolean(),
  committedAt: z.string().nullable(),
  outboxEntryId: z.string().nullable(),
  error: z.string().optional(),
});

export type LocalSaveResult = LocalReceipt;

export type SyncStatus =
  | 'idle'
  | 'saving_locally'
  | 'saved_locally'
  | 'queued'
  | 'syncing'
  | 'synced'
  | 'offline'
  | 'conflict'
  | 'reconnect_required'
  | 'reconnecting'
  | 'error';

export interface SyncSummary {
  status: SyncStatus;
  pendingMutations: number;
  lastSyncedAt: string | null;
  conflictCount: number;
  errorMessage?: string;
}

export const syncSummarySchema = z.object({
  status: z.enum([
    'idle',
    'saving_locally',
    'saved_locally',
    'queued',
    'syncing',
    'synced',
    'offline',
    'conflict',
    'reconnect_required',
    'reconnecting',
    'error',
  ]),
  pendingMutations: z.number().int().min(0),
  lastSyncedAt: z.string().nullable(),
  conflictCount: z.number().int().min(0),
  errorMessage: z.string().optional(),
});

export interface UnsavedEditorBuffer {
  noteId: string;
  contentType: NoteContentType;
  bufferPayload: unknown;
  lastKeystrokeAt: string;
  isDirty: boolean;
  schemaVersion: number;
  recoveredFromBuffer?: boolean;
}

export const unsavedEditorBufferSchema = z.object({
  noteId: z.string().min(1, 'noteId is required'),
  contentType: z.enum(['canvas', 'kanban', 'markdown']),
  bufferPayload: z.unknown(),
  lastKeystrokeAt: z.string().min(1, 'lastKeystrokeAt is required'),
  isDirty: z.boolean(),
  schemaVersion: z.number().int(),
  recoveredFromBuffer: z.boolean().optional(),
});

export interface CommittedWorkspaceState {
  notebooks: NotebookRecord[];
  notes: NoteRecord[];
  assets: AssetRecord[];
  outbox: OutboxMutation[];
  schedules?: ScheduleTaskRecord[];
  conflicts?: unknown[];
  metadata?: unknown[];
}

export const committedWorkspaceStateSchema = z.object({
  notebooks: z.array(notebookRecordSchema),
  notes: z.array(noteRecordSchema),
  assets: z.array(assetRecordSchema),
  outbox: z.array(outboxMutationSchema),
  schedules: z.array(scheduleTaskRecordSchema).optional(),
  conflicts: z.array(z.unknown()).optional(),
  metadata: z.array(z.unknown()).optional(),
});

export interface LocalStateExportBundle {
  formatVersion: '1.0.0';
  exportedAt: string;
  sourceUserId: string;
  storageName: string;
  committedState: CommittedWorkspaceState;
  unsavedBuffers?: UnsavedEditorBuffer[];
  checksum: string; // SHA-256 of canonical bundle payload without checksum field
}

export const localStateExportBundleSchema = z.object({
  formatVersion: z.literal('1.0.0'),
  exportedAt: z.string().min(1, 'exportedAt is required'),
  sourceUserId: z.string().min(1, 'sourceUserId is required'),
  storageName: z.string().min(1, 'storageName is required'),
  committedState: committedWorkspaceStateSchema,
  unsavedBuffers: z.array(unsavedEditorBufferSchema).optional(),
  checksum: z.string().regex(/^[0-9a-f]{64}$/, 'checksum must be a 64-character lowercase hexadecimal SHA-256 string'),
});

