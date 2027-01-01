/**
 * Zero-Setup-Cost Cloud Storage Provider Registry & Error Classifier
 *
 * All providers here let users create a free account and sign in via 1-click OAuth
 * (or pick a local folder) — no API keys, buckets, or billing setup required.
 * File bytes flow straight between the browser and the user's storage provider so
 * Undone hosts 0 bytes and pays 0 egress cost.
 */

export type CloudProviderId =
  | 'google_drive'
  | 'onedrive'
  | 'dropbox'
  | 'box'
  | 'local_folder';

export type CloudErrorCode =
  | 'storage_full'
  | 'account_closed_or_suspended'
  | 'auth_revoked'
  | 'permission_denied'
  | 'folder_missing'
  | 'file_too_large'
  | 'rate_limited'
  | 'conflict'
  | 'network_offline'
  | 'cors_or_network'
  | 'provider_unavailable'
  | 'provider_not_configured'
  | 'unsupported_browser'
  | 'unknown';

export type CloudErrorSeverity = 'critical' | 'warning' | 'info';

export type CloudErrorAction =
  | 'export_backup'
  | 'reconnect'
  | 'pick_folder'
  | 'recreate_folder'
  | 'switch_provider'
  | 'manage_storage'
  | 'retry'
  | 'none';

export interface CloudSyncErrorInfo {
  code: CloudErrorCode;
  provider: CloudProviderId | 'github';
  severity: CloudErrorSeverity;
  title: string;
  message: string;
  recommendedAction: CloudErrorAction;
  actionLabel?: string;
  retryable: boolean;
  retryAfterSeconds?: number;
  httpStatus?: number;
  rawCode?: string;
}

export interface CloudStorageQuota {
  usedBytes: number;
  limitBytes: number | null; // null = unknown or unlimited (e.g. local disk)
  trashBytes?: number;
  checkedAt: string;
  percentUsed: number | null;
  status: 'ok' | 'warning' | 'critical' | 'full' | 'unknown';
}

export interface CloudProviderMeta {
  id: CloudProviderId;
  slug: string;
  name: string;
  shortName: string;
  freeSpaceLabel: string;
  isolationLabel: string;
  maxSingleFileBytes: number | null;
  maxSingleFileLabel: string;
  accentHex: string;
  manageStorageUrl: string | null;
  manageAccessUrl: string | null;
  envHint: string[];
  description: string;
  supportsBrowserDirectUpload: boolean;
  requiresOAuth: boolean;
}

export const CLOUD_PROVIDER_REGISTRY: Record<CloudProviderId, CloudProviderMeta> = {
  google_drive: {
    id: 'google_drive',
    slug: 'google-drive',
    name: 'Google Drive',
    shortName: 'Drive',
    freeSpaceLabel: '15 GB free',
    isolationLabel: 'Dedicated “Undone Notes” folder only',
    maxSingleFileBytes: 5 * 1024 * 1024 * 1024,
    maxSingleFileLabel: '5 GB / file',
    accentHex: '#34A853',
    manageStorageUrl: 'https://one.google.com/storage',
    manageAccessUrl: 'https://myaccount.google.com/permissions',
    envHint: ['GOOGLE_DRIVE_CLIENT_ID', 'GOOGLE_DRIVE_CLIENT_SECRET'],
    description: 'Uses Google’s non-sensitive drive.file scope. Undone only touches files it creates.',
    supportsBrowserDirectUpload: true,
    requiresOAuth: true,
  },
  onedrive: {
    id: 'onedrive',
    slug: 'onedrive',
    name: 'Microsoft OneDrive',
    shortName: 'OneDrive',
    freeSpaceLabel: '5 GB free',
    isolationLabel: 'Sandboxed App Folder',
    maxSingleFileBytes: 250 * 1024 * 1024 * 1024,
    maxSingleFileLabel: '250 GB / file',
    accentHex: '#0078D4',
    manageStorageUrl: 'https://onedrive.live.com/?v=managestorage',
    manageAccessUrl: 'https://account.live.com/consent/Manage',
    envHint: ['ONEDRIVE_CLIENT_ID', 'ONEDRIVE_CLIENT_SECRET'],
    description: 'Works with personal Outlook/Hotmail/Live and school or work Microsoft 365 accounts.',
    supportsBrowserDirectUpload: true,
    requiresOAuth: true,
  },
  dropbox: {
    id: 'dropbox',
    slug: 'dropbox',
    name: 'Dropbox',
    shortName: 'Dropbox',
    freeSpaceLabel: '2 GB free',
    isolationLabel: 'Sandboxed App Folder',
    maxSingleFileBytes: 150 * 1024 * 1024,
    maxSingleFileLabel: '150 MB / direct file',
    accentHex: '#3B82F6',
    manageStorageUrl: 'https://www.dropbox.com/account/plan',
    manageAccessUrl: 'https://www.dropbox.com/account/connected_apps',
    envHint: ['DROPBOX_CLIENT_ID', 'DROPBOX_CLIENT_SECRET'],
    description: 'Strictly scoped to its own Apps/Undone folder. Your other Dropbox files stay private.',
    supportsBrowserDirectUpload: true,
    requiresOAuth: true,
  },
  box: {
    id: 'box',
    slug: 'box',
    name: 'Box',
    shortName: 'Box',
    freeSpaceLabel: '10 GB free',
    isolationLabel: 'Dedicated “Undone Notes” folder',
    maxSingleFileBytes: 250 * 1024 * 1024,
    maxSingleFileLabel: '250 MB / file on free plan',
    accentHex: '#06B6D4',
    manageStorageUrl: 'https://app.box.com/account',
    manageAccessUrl: 'https://app.box.com/account',
    envHint: ['BOX_CLIENT_ID', 'BOX_CLIENT_SECRET'],
    description: 'Generous 10 GB free tier with direct browser uploads and version history.',
    supportsBrowserDirectUpload: true,
    requiresOAuth: true,
  },
  local_folder: {
    id: 'local_folder',
    slug: 'local-folder',
    name: 'Local Folder',
    shortName: 'Folder',
    freeSpaceLabel: 'Your disk (unlimited)',
    isolationLabel: 'Only the folder you pick',
    maxSingleFileBytes: null,
    maxSingleFileLabel: 'Unlimited',
    accentHex: '#22c55e',
    manageStorageUrl: null,
    manageAccessUrl: null,
    envHint: [],
    description: 'Two-way sync to any folder — works with iCloud Drive, OneDrive, Dropbox, Syncthing, or Obsidian.',
    supportsBrowserDirectUpload: true,
    requiresOAuth: false,
  },
};

export const CLOUD_PROVIDER_LIST: CloudProviderMeta[] = [
  CLOUD_PROVIDER_REGISTRY.google_drive,
  CLOUD_PROVIDER_REGISTRY.onedrive,
  CLOUD_PROVIDER_REGISTRY.dropbox,
  CLOUD_PROVIDER_REGISTRY.box,
  CLOUD_PROVIDER_REGISTRY.local_folder,
];

export const OAUTH_CLOUD_PROVIDER_SLUGS = ['google-drive', 'onedrive', 'dropbox', 'box'] as const;
export type OAuthCloudProviderSlug = (typeof OAUTH_CLOUD_PROVIDER_SLUGS)[number];

/** How often notes are carried to a service by themselves. Times in milliseconds. */
export interface SyncPace {
  /** Wait for this much quiet after a change, */
  pause: number;
  /** but never let a change wait longer than this. */
  most: number;
  /** The least time between two rounds. */
  gap: number;
  /** How often to look for changes made elsewhere while the page is in view. */
  look: number;
}

/**
 * Limits read on 2027-01-01:
 * - a folder on this device has none;
 * - Google Drive: 325,000 units a minute per person, 1,000,000 for the whole app (finding a file 100, reading 200,
 *   saving 50). The app-wide one is what matters, so looking is rare and changes travel together;
 * - OneDrive: 3,000 calls in 5 minutes per person, and refused calls still count;
 * - Dropbox: unpublished; two writes at the same moment are refused, so files go one after another;
 * - Box: 1,000 calls and 240 uploads a minute per person;
 * - GitHub: about 80 writes a minute and 500 an hour, and one round makes several.
 * Whatever a service says in Retry-After goes before all of this.
 */
export const SYNC_PACE: Record<CloudProviderId | 'github', SyncPace> = {
  local_folder: { pause: 1_000, most: 5_000, gap: 1_000, look: 15_000 },
  google_drive: { pause: 8_000, most: 45_000, gap: 15_000, look: 180_000 },
  onedrive: { pause: 8_000, most: 45_000, gap: 15_000, look: 120_000 },
  dropbox: { pause: 10_000, most: 60_000, gap: 20_000, look: 180_000 },
  box: { pause: 8_000, most: 45_000, gap: 15_000, look: 180_000 },
  github: { pause: 8_000, most: 60_000, gap: 45_000, look: 60_000 },
};

export function getProviderBySlug(slug: string): CloudProviderMeta | null {
  return CLOUD_PROVIDER_LIST.find((p) => p.slug === slug) ?? null;
}

export function getProviderName(provider: CloudProviderId | 'github'): string {
  if (provider === 'github') return 'GitHub';
  return CLOUD_PROVIDER_REGISTRY[provider]?.name ?? provider;
}

export function computeQuotaStatus(usedBytes: number, limitBytes: number | null): CloudStorageQuota['status'] {
  if (limitBytes === null || limitBytes <= 0) return 'unknown';
  const pct = (usedBytes / limitBytes) * 100;
  if (pct >= 100) return 'full';
  if (pct >= 95) return 'critical';
  if (pct >= 85) return 'warning';
  return 'ok';
}

export function formatBytes(bytes: number | null | undefined): string {
  if (bytes === null || bytes === undefined || !Number.isFinite(bytes) || bytes < 0) return 'Unknown';
  if (bytes < 1024) return `${bytes} B`;
  const units = ['KB', 'MB', 'GB', 'TB'];
  let val = bytes / 1024;
  let idx = 0;
  while (val >= 1024 && idx < units.length - 1) {
    val /= 1024;
    idx++;
  }
  return `${val >= 10 ? val.toFixed(0) : val.toFixed(1)} ${units[idx]}`;
}

export class CloudSyncError extends Error {
  public readonly info: CloudSyncErrorInfo;

  constructor(info: CloudSyncErrorInfo, cause?: unknown) {
    super(info.message, cause ? { cause } : undefined);
    this.name = 'CloudSyncError';
    this.info = info;
    Object.setPrototypeOf(this, new.target.prototype);
  }
}

export function isCloudSyncError(err: unknown): err is CloudSyncError {
  return err instanceof CloudSyncError;
}

export interface ClassifyCloudErrorInput {
  provider: CloudProviderId | 'github';
  status?: number;
  rawCode?: string;
  rawMessage?: string;
  retryAfterHeader?: string | null;
  error?: unknown;
}

function parseRetryAfter(header: string | null | undefined): number | undefined {
  if (!header) return undefined;
  const num = Number(header);
  if (Number.isFinite(num) && num > 0) return Math.min(Math.ceil(num), 3600);
  const ts = Date.parse(header);
  if (Number.isFinite(ts)) {
    const diff = Math.ceil((ts - Date.now()) / 1000);
    return diff > 0 ? Math.min(diff, 3600) : undefined;
  }
  return undefined;
}

/**
 * Classifies HTTP responses, OAuth error payloads, Dropbox/Drive/Graph/Box error tags,
 * and DOMExceptions (File System Access API) into crisp, actionable user-facing errors.
 */
export function classifyCloudError(input: ClassifyCloudErrorInput): CloudSyncErrorInfo {
  const { provider, status, rawCode, rawMessage, retryAfterHeader, error } = input;
  const name = getProviderName(provider);
  const errName = (error as { name?: string } | null)?.name ?? '';
  const errMsg = rawMessage || (error instanceof Error ? error.message : typeof error === 'string' ? error : '');
  const hay = `${rawCode ?? ''} ${errName} ${errMsg}`.toLowerCase();
  const retryAfterSeconds = parseRetryAfter(retryAfterHeader);

  const base = {
    provider,
    httpStatus: status,
    rawCode: rawCode || errName || undefined,
  };

  // 1. Storage full / quota exceeded (critical — risk of missing backups)
  if (
    status === 507 ||
    errName === 'QuotaExceededError' ||
    /storagequotaexceeded|quota_exceeded|quotalimitreached|insufficient_space|storage_limit_exceeded|space limit|not enough space|disk full|storage is full|quota exceeded/.test(hay)
  ) {
    return {
      ...base,
      code: 'storage_full',
      severity: 'critical',
      title: `${name} storage is full`,
      message: `Your ${name} storage has run out of space. New notes and media are safely saved on this device, but nothing more can sync until you free space or switch storage.`,
      recommendedAction: provider === 'local_folder' ? 'export_backup' : 'manage_storage',
      actionLabel: provider === 'local_folder' ? 'Download backup' : `Free space on ${name}`,
      retryable: false,
    };
  }

  // 2. Account closed, disabled, suspended, or deleted (critical!)
  if (
    /user_suspended|account_disabled|disabled_user|account_closed|deleted_client|user_inactive|account_suspended|aadsts50057|aadsts700016|account has been disabled|account is locked|account closed|user deleted/.test(hay)
  ) {
    return {
      ...base,
      code: 'account_closed_or_suspended',
      severity: 'critical',
      title: `${name} account closed or suspended`,
      message: `${name} reports that this account is closed, disabled, or suspended. Your notes are still safe on this device — download a backup right away or connect a different account.`,
      recommendedAction: 'export_backup',
      actionLabel: 'Download backup',
      retryable: false,
    };
  }

  // 3. Offline browser
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return {
      ...base,
      code: 'network_offline',
      severity: 'info',
      title: 'You are offline',
      message: `Changes are saved on this device and will sync to ${name} automatically once you reconnect.`,
      recommendedAction: 'none',
      retryable: true,
    };
  }

  // 4. Local folder unsupported browser
  if (hay.includes('showdirectorypicker') && hay.includes('not')) {
    return {
      ...base,
      code: 'unsupported_browser',
      severity: 'info',
      title: 'Folder sync needs a Chromium browser',
      message: 'Live folder sync works in Chrome, Edge, Arc, and Brave. Use Download a backup or connect a cloud account in this browser.',
      recommendedAction: 'export_backup',
      actionLabel: 'Download backup',
      retryable: false,
    };
  }

  // 5. Server OAuth credentials not configured yet
  if (rawCode === 'provider_not_configured') {
    return {
      ...base,
      code: 'provider_not_configured',
      severity: 'info',
      title: `${name} isn’t enabled on this server yet`,
      message: `The server administrator needs to add the OAuth app credentials for ${name} before users can sign in.`,
      recommendedAction: 'switch_provider',
      actionLabel: 'Choose another option',
      retryable: false,
    };
  }

  // 6. Auth revoked / expired / permission denied on local folder
  if (
    status === 401 ||
    errName === 'NotAllowedError' ||
    errName === 'SecurityError' ||
    /invalid_grant|invalid_access_token|expired_access_token|token_expired|unauthenticated|revoked|notallowederror|permission.*denied|user cancelled|access_denied|authorization.*expired/.test(hay)
  ) {
    return {
      ...base,
      code: 'auth_revoked',
      severity: 'critical',
      title: provider === 'local_folder' ? 'Folder access needs permission' : `Reconnect ${name}`,
      message:
        provider === 'local_folder'
          ? 'Your browser paused permission for this folder. Re-grant access to keep syncing — your notes on this device are safe.'
          : `Access to your ${name} account expired or was revoked. Your notes are still saved on this device — reconnect to resume syncing.`,
      recommendedAction: provider === 'local_folder' ? 'pick_folder' : 'reconnect',
      actionLabel: provider === 'local_folder' ? 'Re-grant access' : `Reconnect ${name}`,
      retryable: false,
    };
  }

  // 7. File too large for provider plan
  if (
    status === 413 ||
    /file_size_limit_exceeded|payload too large|entity too large|too large|exceeds.*size limit/.test(hay)
  ) {
    const maxLabel = provider === 'github' ? 'GitHub limit' : CLOUD_PROVIDER_REGISTRY[provider]?.maxSingleFileLabel ?? 'plan limit';
    return {
      ...base,
      code: 'file_too_large',
      severity: 'warning',
      title: `A file is too large for ${name}`,
      message: `One of your attachments exceeds ${name}’s limit (${maxLabel}). Notes remain saved on this device.`,
      recommendedAction: 'switch_provider',
      actionLabel: 'Try another storage',
      retryable: false,
    };
  }

  // 8. Insufficient permissions / read-only folder
  if (
    status === 403 ||
    errName === 'NoModificationAllowedError' ||
    errName === 'InvalidModificationError' ||
    /insufficient_permissions|forbidden|accessnotconfigured|read-only|read_only|nomodificationallowed/.test(hay)
  ) {
    return {
      ...base,
      code: 'permission_denied',
      severity: 'critical',
      title: `${name} blocked this write`,
      message: `Undone doesn’t have permission to write to your ${name} folder (it may be read-only or restricted by an admin). Your notes are still safe on this device.`,
      recommendedAction: provider === 'local_folder' ? 'pick_folder' : 'reconnect',
      actionLabel: provider === 'local_folder' ? 'Pick another folder' : 'Check permissions',
      retryable: false,
    };
  }

  // 9. Deleted / missing folder or unmounted drive
  if (
    status === 404 ||
    errName === 'NotFoundError' ||
    /notfounderror|itemnotfound|path\/not_found|folder.*not found|parent.*not found|trashed|moved or deleted/.test(hay)
  ) {
    return {
      ...base,
      code: 'folder_missing',
      severity: 'warning',
      title: provider === 'local_folder' ? 'Sync folder not found' : `${name} folder missing`,
      message:
        provider === 'local_folder'
          ? 'The selected folder was moved, deleted, or disconnected (for example, an unplugged drive). Pick a folder again to resume syncing.'
          : `The “Undone Notes” folder in ${name} appears to have been deleted or moved. Reconnect or recreate it to push your local copy.`,
      recommendedAction: provider === 'local_folder' ? 'pick_folder' : 'recreate_folder',
      actionLabel: provider === 'local_folder' ? 'Pick folder' : 'Recreate & sync',
      retryable: false,
    };
  }

  // 10. Rate limit
  if (
    status === 429 ||
    /userratelimitexceeded|ratelimitexceeded|too_many_requests|too_many_write_operations|throttled|rate limit/.test(hay)
  ) {
    return {
      ...base,
      code: 'rate_limited',
      severity: 'warning',
      title: `${name} is slowing requests down`,
      message: retryAfterSeconds
        ? `Too many sync requests at once. Your notes are saved locally — retrying in about ${retryAfterSeconds}s.`
        : `Too many sync requests at once. Your notes are saved locally — retrying automatically shortly.`,
      recommendedAction: 'retry',
      actionLabel: 'Retry later',
      retryable: true,
      retryAfterSeconds,
    };
  }

  // 11. Concurrency conflict
  if (status === 409 || status === 412 || /conflict|precondition|etag|rev_mismatch|already exists/.test(hay)) {
    return {
      ...base,
      code: 'conflict',
      severity: 'warning',
      title: `${name} changed from another device`,
      message: `Another device updated your ${name} folder at the same time. Sync again to pull the latest version safely.`,
      recommendedAction: 'retry',
      actionLabel: 'Sync again',
      retryable: true,
    };
  }

  // 12. Provider outage (5xx)
  if (status !== undefined && status >= 500) {
    return {
      ...base,
      code: 'provider_unavailable',
      severity: 'warning',
      title: `${name} is temporarily unavailable`,
      message: `${name} returned an error (HTTP ${status}). Your notes are safe on this device and will sync automatically when it recovers.`,
      recommendedAction: 'retry',
      actionLabel: 'Retry sync',
      retryable: true,
    };
  }

  // 13. Browser network / CORS block
  if (error instanceof TypeError && /fetch|network|cors|load failed/i.test(errMsg)) {
    return {
      ...base,
      code: 'cors_or_network',
      severity: 'warning',
      title: `Couldn’t reach ${name}`,
      message: `The browser couldn’t complete a direct request to ${name} (network issue, ad-blocker, or firewall). Your notes remain safely stored on this device.`,
      recommendedAction: 'export_backup',
      actionLabel: 'Download backup',
      retryable: true,
    };
  }

  return {
    ...base,
    code: 'unknown',
    severity: 'warning',
    title: `${name} sync problem`,
    message: errMsg
      ? `${name} returned: ${errMsg.slice(0, 180)}. Your notes remain safely saved on this device.`
      : `Could not sync with ${name}. Your notes remain safely saved on this device.`,
    recommendedAction: 'retry',
    actionLabel: 'Retry sync',
    retryable: true,
  };
}

export function describeCloudConnectError(errorCode?: string | null, providerName = 'Cloud storage'): string {
  switch (errorCode) {
    case 'access_denied':
      return `${providerName} sign-in was cancelled. You can connect whenever you’re ready.`;
    case 'invalid_state':
      return 'The sign-in attempt expired or didn’t match this tab. Please try connecting again.';
    case 'provider_not_configured':
      return `${providerName} OAuth isn’t configured on this server yet. You can use Local Folder sync or Download a backup right away.`;
    case 'token_exchange_failed':
      return `${providerName} didn’t return an access token. Please try again.`;
    case 'account_closed_or_suspended':
      return `Your ${providerName} account appears closed, disabled, or suspended.`;
    case 'missing_refresh_token':
      return `${providerName} didn’t grant offline access. Remove Undone in your ${providerName} connected apps and connect again.`;
    case 'unauthorized':
      return 'Sign in to Undone first to connect cloud storage.';
    default:
      return errorCode
        ? `Could not connect ${providerName} (${errorCode}). Please try again.`
        : `Could not connect ${providerName}. Please try again.`;
  }
}
