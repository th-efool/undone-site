import { z } from 'zod';
import { cohortSourceSchema, cohortWorkspaceSchema, type CohortSource } from './contracts';

export const cohortIntakeSchema = z.strictObject({
  requestId: z.uuid(),
  prompt: z.string().trim().min(1).max(4_000),
  mode: z.enum(['plan', 'search']).default('search'),
  source: z.strictObject({
    label: cohortSourceSchema.shape.label,
    text: z.string().min(1).max(200_000).refine(value => !!value.trim()),
  }).optional(),
  sources: z.array(cohortSourceSchema).max(100).optional(),
});
export type CohortIntakeInput = z.input<typeof cohortIntakeSchema>;
export type CohortIntake = z.output<typeof cohortIntakeSchema>;

export function initialCohort(
  prompt: string,
  options?: { mode?: 'plan' | 'search'; sources?: CohortSource[] }
) {
  const mode = options?.mode ?? 'search';
  const initialSources = options?.sources ?? [];

  return cohortWorkspaceSchema.parse({
    schemaVersion: 1,
    title: 'Draft Curriculum',
    intent: prompt,
    audience: '',
    dailyMinutes: 25,
    lessons: [],
    sources: initialSources,
    processing: {
      status: 'idle',
      stage: 'done',
      generation: 0,
      sourceFingerprint: null,
      error: null,
      driver: 'durable',
    },
    journey: {
      version: 1,
      step: mode === 'plan' ? 'chat' : 'recommendations',
      branch: null,
      processingStarted: false,
      intentVersion: 0,
    },
  });
}

export function cohortIntakeEnabled(ownerId: string | null, env: Record<string, string | undefined>) {
  if (env.INTERACTION_COHORT_V2_ENABLED !== '1') return false;
  const owners = env.INTERACTION_COHORT_V2_OWNERS?.split(',').map(value => value.trim()).filter(Boolean) ?? [];
  return owners.length === 0 || (ownerId !== null && owners.includes(ownerId));
}

/**
 * Single source of truth for intake size limits (client checks + plain-language copy).
 * The server body cap (3.5 MB) stays slightly above the client text budget so a
 * client-accepted draft always fits after JSON encoding overhead.
 */
export const INTAKE_LIMITS = {
  /** Mirrors `cohortIntakeSchema.prompt.max`. */
  promptChars: 4_000,
  /** Show the character counter once the prompt is this close to the limit. */
  promptCounterThreshold: 3_500,
  /** Total extracted text across all attached sources. */
  totalTextBytes: 3 * 1024 * 1024,
  /** A plain-text file can never be bigger than the whole text budget. */
  textFileBytes: 3 * 1024 * 1024,
  /** PDFs are read on the device; only their text is sent. */
  pdfFileBytes: 25 * 1024 * 1024,
  /** Direct PDF upload into an existing cohort (server `PDF_SOURCE_BYTES`). */
  pdfUploadBytes: 2 * 1024 * 1024,
  /** Pasted text source. */
  pastedTextChars: 1_000_000,
  /** Server request body cap for POST /api/cohort-builder/intake. */
  serverBodyBytes: 3_500_000,
} as const;

/** Human size label: 3145728 -> "3 MB". */
export function formatBytes(bytes: number): string {
  if (bytes >= 1024 * 1024) return `${Math.round((bytes / (1024 * 1024)) * 10) / 10} MB`;
  if (bytes >= 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${bytes} bytes`;
}

/**
 * Plain-language copy for every error code the intake / attachment flow can see.
 * UI must never show the raw code. `retryable: false` means the same request will
 * fail again, so the UI offers "Edit" instead of "Retry".
 */
const INTAKE_ERRORS: Record<string, { message: string; retryable: boolean }> = {
  INVALID_INPUT: { message: 'Something in your request didn’t look right. Try rewording your goal or removing an attachment.', retryable: false },
  INPUT_TOO_LARGE: { message: `Your attachments are too large to send together. Remove one or two and try again (about ${formatBytes(3 * 1024 * 1024)} of text in total).`, retryable: false },
  INTAKE_DISABLED: { message: 'Creating new cohorts is paused right now. Your words are saved, and you can still browse existing cohorts.', retryable: false },
  SESSION_CHANGED: { message: 'You signed in or out in another tab. Refresh this page, then try again. Your words are saved.', retryable: false },
  IDEMPOTENCY_MISMATCH: { message: 'This request changed since it was first sent. Review it and start again.', retryable: false },
  UNAUTHORIZED: { message: 'Please sign in to create a cohort. Your words are saved.', retryable: false },
  GUEST_RESTRICTED: { message: 'Sign in with a personal account to create cohorts.', retryable: false },
  UPGRADE_REQUIRED: { message: 'Upgrade your Undone plan to create cohorts.', retryable: false },
  TIER_QUOTA_EXCEEDED: { message: 'You have reached your cohort build limit for this period. Upgrade your plan for more.', retryable: false },
  INVALID_ORIGIN: { message: 'This page is out of date. Refresh and try again.', retryable: false },
  RATE_LIMITED: { message: 'You’re creating cohorts quickly. Take a short breather and try again in a minute.', retryable: true },
  TIMEOUT: { message: 'This is taking longer than usual. Your words are saved, so try again in a moment.', retryable: true },
  NETWORK: { message: 'We couldn’t reach Undone. Check your connection and try again.', retryable: true },
  INTAKE_UNAVAILABLE: { message: 'We couldn’t start your cohort just now. Your words are saved, so try again in a moment.', retryable: true },
  SERVICE_UNAVAILABLE: { message: 'Undone is having a moment. Your words are saved, so try again shortly.', retryable: true },
  STALE_WORKSPACE: { message: 'This cohort changed in another tab. Review the latest version, then add the file again.', retryable: false },
  STALE_WORKSPACE_RESET: { message: 'Ready to try again with the latest version of this cohort.', retryable: true },
  PDF_SIZE_LIMIT: { message: `This PDF is larger than ${formatBytes(2 * 1024 * 1024)}. Try a smaller file, or paste its text instead.`, retryable: false },
  INVALID_PDF_UPLOAD: { message: 'We couldn’t read this PDF. If it’s a scan, try pasting its text instead.', retryable: false },
  UPLOAD_UNAVAILABLE: { message: 'We couldn’t add that file just now. Try again in a moment.', retryable: true },
  WORKSPACE_NOT_FOUND: { message: 'We couldn’t find this cohort. It may have been deleted.', retryable: false },
  WORKSPACE_NOT_ACTIVE: { message: 'This cohort can’t take new material right now.', retryable: false },
  SOURCE_CAPABILITY_DISABLED: { message: 'Adding this kind of material is turned off right now.', retryable: false },
};

/** Server-side infrastructure codes (schema not installed, etc.) collapse to one friendly message. */
const SERVICE_CODES = new Set([
  'DURABLE_DRIVER_REQUIRED',
  'S3_SCHEMA_NOT_INSTALLED',
  'B_SCHEMA_NOT_INSTALLED',
  'JOURNEY_STAGE_SCHEMA_NOT_INSTALLED',
  'S3_HANDLER_VERSION_UNSUPPORTED',
  'CREATION_OWNER_UNAVAILABLE',
]);

export function describeIntakeError(code: string | null | undefined): { code: string; message: string; retryable: boolean } {
  const key = code && INTAKE_ERRORS[code] ? code : code && SERVICE_CODES.has(code) ? 'SERVICE_UNAVAILABLE' : 'INTAKE_UNAVAILABLE';
  return { code: code || 'INTAKE_UNAVAILABLE', ...INTAKE_ERRORS[key] };
}

export function intakeErrorMessage(code: string | null | undefined): string {
  return describeIntakeError(code).message;
}

/** Maps an HTTP status with no usable body (e.g. an HTML 502 page) to a code. */
export function intakeCodeForStatus(status: number): string {
  if (status === 413) return 'INPUT_TOO_LARGE';
  if (status === 429) return 'RATE_LIMITED';
  if (status === 401) return 'UNAUTHORIZED';
  if (status === 400) return 'INVALID_INPUT';
  if (status === 502 || status === 503 || status === 504) return 'SERVICE_UNAVAILABLE';
  return 'INTAKE_UNAVAILABLE';
}
