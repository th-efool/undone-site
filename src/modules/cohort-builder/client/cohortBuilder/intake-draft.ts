import {
  cohortIntakeSchema,
  describeIntakeError,
  intakeCodeForStatus,
  type CohortIntake,
  type CohortIntakeInput,
} from '@/src/modules/cohort-builder/shared/cohort-builder/intake';
import type { CohortSource } from '@/src/modules/cohort-builder/shared/cohort-builder/contracts';

/**
 * The ONE browser storage key for a learner's cohort intent (prompt, mode, sources).
 * sessionStorage only: prompts can be personal and must not outlive the tab.
 */
export const INTAKE_DRAFT_KEY = 'undone:cohort-intake';
/** Retired keys: read once for migration, then removed. */
const LEGACY_KEYS = [
  'undone:landing-query',
  'sidequest_prompt_query_draft',
  'sidequest_prompt_source_draft',
  'sidequest_prompt_source_visible',
];
const MAX_AGE_MS = 3_600_000;
/** Client wait must outlast the server intake transaction (15s) plus network slack. */
export const INTAKE_CLIENT_TIMEOUT_MS = 25_000;

interface StoredDraft {
  body: CohortIntake;
  ownerId: string | null;
  createdAt: number;
  /** True once the learner pressed Begin; /quest/start only auto-submits submitted drafts. */
  submitted?: boolean;
  /** Labels of text-only attachments dropped because storage was full. */
  dropped?: string[];
}

/** In-memory fallback so retries keep one identity even when storage is unavailable. */
let memoryDraft: StoredDraft | null = null;

function storage(): Storage | null {
  try {
    return typeof window === 'undefined' ? null : window.sessionStorage;
  } catch {
    return null;
  }
}

function readRaw(): StoredDraft | null {
  const store = storage();
  if (!store) return memoryDraft;
  try {
    const raw = store.getItem(INTAKE_DRAFT_KEY);
    const stored = raw ? (JSON.parse(raw) as StoredDraft) : null;
    if (!stored) return null;
    // After a storage-full fallback the in-memory copy still holds the full sources.
    if (memoryDraft && memoryDraft.createdAt === stored.createdAt && memoryDraft.body?.requestId === stored.body?.requestId) {
      return { ...memoryDraft, dropped: stored.dropped };
    }
    return stored;
  } catch {
    return memoryDraft;
  }
}

function writeRaw(record: StoredDraft): boolean {
  memoryDraft = record;
  const store = storage();
  if (!store) return false;
  try {
    store.setItem(INTAKE_DRAFT_KEY, JSON.stringify(record));
    return true;
  } catch {
    return false;
  }
}

/** A source we can re-fetch from its URL survives without its text; pasted/uploaded text cannot. */
function hasRefetchableInput(source: CohortSource): boolean {
  const kind = source.input?.kind;
  return kind === 'web' || kind === 'youtube' || kind === 'github';
}

/**
 * Persists a validated draft. If storage is full, keeps the prompt and any
 * link sources (which can be re-read from their URL) and records which
 * file/text sources were dropped so the UI can ask to re-attach them.
 */
export function saveIntakeDraft(
  body: CohortIntakeInput,
  ownerId: string | null,
  options: { submitted?: boolean } = {},
): { dropped: string[] } {
  const validated = cohortIntakeSchema.parse(body);
  const record: StoredDraft = { body: validated, ownerId, createdAt: Date.now(), submitted: options.submitted ?? false };
  if (writeRaw(record) || !storage()) return { dropped: [] };

  const kept = (validated.sources ?? []).filter(hasRefetchableInput);
  const dropped = [
    ...(validated.sources ?? []).filter(s => !hasRefetchableInput(s)).map(s => s.label),
    ...(validated.source ? [validated.source.label] : []),
  ];
  // Link sources keep their URL (`input`); their text is re-read when the cohort is built.
  const lightweight: CohortIntake = {
    ...validated,
    source: undefined,
    sources: kept.length
      ? kept.map(({ locations: _locations, ...s }) => ({ ...s, text: '', checksum: null, state: 'queued' as const }))
      : undefined,
  };
  const fallback: StoredDraft = { ...record, body: lightweight, dropped };
  if (!writeRaw(fallback)) {
    writeRaw({ ...record, body: { ...validated, source: undefined, sources: undefined }, dropped });
  }
  memoryDraft = record; // the full draft stays usable for this page's retries
  return { dropped };
}

/** Never deletes on owner mismatch: another account's draft simply isn't shown. */
export function readIntakeDraftRecord(ownerId?: string | null): { draft: CohortIntake; submitted: boolean; dropped: string[] } | null {
  const saved = readRaw();
  if (!saved || typeof saved !== 'object') return null;
  if (!saved.createdAt || Date.now() - saved.createdAt > MAX_AGE_MS) {
    clearIntakeDraft();
    return null;
  }
  if (saved.ownerId && ownerId && saved.ownerId !== ownerId) return null;
  const parsed = cohortIntakeSchema.safeParse(saved.body);
  if (!parsed.success) return null;
  return { draft: parsed.data, submitted: Boolean(saved.submitted), dropped: saved.dropped ?? [] };
}

export function readIntakeDraft(ownerId?: string | null): CohortIntake | null {
  return readIntakeDraftRecord(ownerId)?.draft ?? null;
}

export function clearIntakeDraft() {
  memoryDraft = null;
  const store = storage();
  if (!store) return;
  try {
    store.removeItem(INTAKE_DRAFT_KEY);
    for (const key of LEGACY_KEYS) store.removeItem(key);
    window.localStorage?.removeItem('sidequest_prompt_query_draft');
    window.localStorage?.removeItem('sidequest_prompt_source_draft');
    window.localStorage?.removeItem('sidequest_prompt_source_visible');
  } catch {}
}

/** One-time read of the retired prompt keys (landing query, old prompt drafts). */
export function readLegacyPrompt(): string {
  try {
    const store = storage();
    const value =
      store?.getItem('sidequest_prompt_query_draft') ||
      store?.getItem('undone:landing-query') ||
      window.localStorage?.getItem('sidequest_prompt_query_draft') ||
      '';
    for (const key of LEGACY_KEYS) store?.removeItem(key);
    window.localStorage?.removeItem('sidequest_prompt_query_draft');
    window.localStorage?.removeItem('sidequest_prompt_source_draft');
    window.localStorage?.removeItem('sidequest_prompt_source_visible');
    return value;
  } catch {
    return '';
  }
}

export type IntakeContent = Omit<CohortIntakeInput, 'requestId'>;

function contentKey(content: IntakeContent | CohortIntake): string {
  return JSON.stringify({
    prompt: content.prompt.trim(),
    mode: content.mode ?? 'search',
    sources: content.sources?.length ? content.sources.map(s => [s.id, s.checksum ?? s.text.length]) : [],
    source: content.source ? [content.source.label, content.source.text] : null,
  });
}

/**
 * Request identity is a function of content: the same content keeps the same
 * requestId (safe retry); any change gets a new one (no idempotency mismatch).
 */
export function draftForContent(content: IntakeContent, ownerId: string | null): CohortIntake {
  const saved = readRaw();
  const sameContent = saved?.body && (!saved.ownerId || !ownerId || saved.ownerId === ownerId) && contentKey(saved.body) === contentKey(content);
  const requestId = sameContent ? saved!.body.requestId : crypto.randomUUID();
  return cohortIntakeSchema.parse({ ...content, prompt: content.prompt.trim(), requestId });
}

/** Debounced "keep my typing" save. Never marks the draft as submitted. */
export function persistTypingDraft(content: IntakeContent, ownerId: string | null) {
  if (!content.prompt.trim()) {
    if (!content.sources?.length && !content.source) {
      const saved = readRaw();
      if (saved && !saved.submitted) clearIntakeDraft();
    }
    return;
  }
  // Unchanged content: keep the stored record as-is (including a submitted flag).
  const saved = readRaw();
  if (saved?.body && contentKey(saved.body) === contentKey(content)) return;
  try {
    saveIntakeDraft(draftForContent(content, ownerId), ownerId);
  } catch {}
}

export type SubmitIntakeResult =
  | { ok: true; workspaceId: string }
  | { ok: false; code: string; message: string; retryable: boolean };

/** Reads a JSON body without throwing on HTML error pages (502/504 from the edge). */
async function safeJson(response: Response): Promise<Record<string, unknown> | null> {
  try {
    if (typeof response.text !== 'function') {
      // Minimal Response-likes (tests, polyfills) may only implement json().
      return ((await response.json()) as Record<string, unknown>) ?? null;
    }
    const text = await response.text();
    return text ? (JSON.parse(text) as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

/**
 * The single intake submit path (landing bar, /quest/start, mobile home).
 * Saves the draft as submitted, POSTs it with the server-confirmed owner id,
 * and clears every stored copy of the intent once the cohort exists.
 */
export async function submitIntake(
  draft: CohortIntake,
  ownerId: string,
  options: { timeoutMs?: number; signal?: AbortSignal } = {},
): Promise<SubmitIntakeResult> {
  try {
    saveIntakeDraft(draft, ownerId, { submitted: true });
  } catch {}
  let response: Response;
  try {
    const timeout = AbortSignal.timeout(options.timeoutMs ?? INTAKE_CLIENT_TIMEOUT_MS);
    response = await fetch('/api/cohort-builder/intake', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...draft, expectedOwnerId: ownerId }),
      signal: options.signal && 'any' in AbortSignal ? AbortSignal.any([timeout, options.signal]) : timeout,
    });
  } catch (error) {
    const name = error instanceof Error || error instanceof DOMException ? (error as Error).name : '';
    return { ok: false, ...describeIntakeError(name === 'TimeoutError' || name === 'AbortError' ? 'TIMEOUT' : 'NETWORK') };
  }
  const body = await safeJson(response);
  if (response.ok && typeof body?.workspaceId === 'string') {
    clearIntakeDraft();
    return { ok: true, workspaceId: body.workspaceId };
  }
  const code = typeof body?.code === 'string' ? body.code : intakeCodeForStatus(response.status);
  return { ok: false, ...describeIntakeError(code) };
}

export interface IntakeStatus {
  ownerId: string | null;
  enabled: boolean;
}

/** Server view of who would own a new cohort (same rules the POST route enforces). */
export async function fetchIntakeStatus(signal?: AbortSignal): Promise<IntakeStatus | null> {
  try {
    const response = await fetch('/api/cohort-builder/intake', { cache: 'no-store', signal });
    if (!response.ok) return null;
    const body = await safeJson(response);
    if (!body || typeof body.enabled !== 'boolean') return null;
    return { ownerId: typeof body.ownerId === 'string' ? body.ownerId : null, enabled: body.enabled };
  } catch {
    return null;
  }
}
