import type {
  CloudProviderId,
  CloudStorageQuota,
  CloudSyncErrorInfo,
} from '@/src/modules/notes/shared/personal-workspace/cloudProviders';
import { CloudSyncError, classifyCloudError } from '@/src/modules/notes/shared/personal-workspace/cloudProviders';

export interface CloudFileEntry {
  path: string; // e.g. "undone/notes/n1.json" or "manifest.json"
  size?: number;
  updatedAt?: string;
}

export interface CloudStorageAdapter {
  readonly provider: CloudProviderId;
  readonly displayName: string;
  checkQuota(): Promise<CloudStorageQuota>;
  readText(path: string): Promise<string | null>;
  writeText(path: string, content: string, contentType?: string): Promise<void>;
  readBytes(path: string): Promise<Uint8Array | null>;
  writeBytes(path: string, bytes: Uint8Array, mimeType: string): Promise<void>;
  deleteFile(path: string): Promise<void>;
  listFiles(prefix?: string): Promise<CloudFileEntry[]>;
}

export interface TokenFetcherOptions {
  provider: CloudProviderId;
  slug: string;
  baseUrl?: string;
  fetchFn?: typeof fetch;
}

export function createBrowserTokenFetcher(opts: TokenFetcherOptions) {
  const fetchFn = opts.fetchFn ?? ((...args) => globalThis.fetch(...args));
  const baseUrl = opts.baseUrl ?? '';
  let cached: { accessToken: string; expiresAtMs: number; accountLabel?: string } | null = null;

  return {
    async getToken(forceRefresh = false): Promise<{ accessToken: string; accountLabel?: string }> {
      if (!forceRefresh && cached && cached.expiresAtMs > Date.now() + 60_000) {
        return { accessToken: cached.accessToken, accountLabel: cached.accountLabel };
      }
      const res = await fetchFn(`${baseUrl}/api/personal-workspace/cloud/${opts.slug}/token`, {
        method: 'GET',
        headers: { Accept: 'application/json' },
      });
      const json = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        accessToken?: string;
        expiresAt?: string;
        accountLabel?: string;
        error?: string;
        errorInfo?: CloudSyncErrorInfo;
      };
      if (!res.ok || !json.ok || !json.accessToken) {
        const info =
          json.errorInfo ??
          classifyCloudError({
            provider: opts.provider,
            status: res.status,
            rawCode: json.error,
          });
        throw new CloudSyncError(info);
      }
      cached = {
        accessToken: json.accessToken,
        expiresAtMs: json.expiresAt ? Date.parse(json.expiresAt) : Date.now() + 55 * 60 * 1000,
        accountLabel: json.accountLabel,
      };
      return { accessToken: json.accessToken, accountLabel: json.accountLabel };
    },
    clear() {
      cached = null;
    },
  };
}

export function extractProviderErrorPayload(body: unknown): { rawCode?: string; rawMessage?: string } {
  if (!body || typeof body !== 'object') return {};
  const obj = body as Record<string, unknown>;
  // Google Drive: { error: { code, message, errors: [{ reason, message }] } }
  if (obj.error && typeof obj.error === 'object') {
    const err = obj.error as Record<string, unknown>;
    const firstReason = Array.isArray(err.errors)
      ? (err.errors[0] as { reason?: string; message?: string } | undefined)
      : undefined;
    const rawCode = String(firstReason?.reason || err.code || err.status || '').trim() || undefined;
    const rawMessage = String(err.message || firstReason?.message || '').trim() || undefined;
    return { rawCode, rawMessage };
  }
  // Dropbox: { error_summary: "path/not_found/...", error: { ".tag": "..." } }
  if (typeof obj.error_summary === 'string') {
    return { rawCode: obj.error_summary, rawMessage: obj.error_summary };
  }
  // Box: { code: "storage_limit_exceeded", message: "..." }
  if (typeof obj.code === 'string' || typeof obj.message === 'string') {
    return {
      rawCode: typeof obj.code === 'string' ? obj.code : undefined,
      rawMessage: typeof obj.message === 'string' ? obj.message : undefined,
    };
  }
  if (typeof obj.error === 'string') {
    return { rawCode: obj.error, rawMessage: obj.error };
  }
  return {};
}

export async function throwForProviderResponse(
  provider: CloudProviderId,
  res: Response,
  fallbackMessage?: string,
): Promise<never> {
  const retryAfterHeader = res.headers.get('retry-after');
  let parsed: { rawCode?: string; rawMessage?: string } = {};
  const text = await res.text().catch(() => '');
  if (text) {
    try {
      parsed = extractProviderErrorPayload(JSON.parse(text));
    } catch {
      parsed = { rawMessage: text.slice(0, 200) };
    }
  }
  const info = classifyCloudError({
    provider,
    status: res.status,
    rawCode: parsed.rawCode,
    rawMessage: parsed.rawMessage || fallbackMessage,
    retryAfterHeader,
  });
  throw new CloudSyncError(info);
}

/** Ensures a clean normalized relative path without leading slash or `..`. */
export function normalizeCloudPath(path: string): string {
  const clean = path.replace(/\\/g, '/').replace(/^\/+/, '').replace(/\/+/g, '/');
  if (!clean || clean.split('/').some((seg) => seg === '..' || seg === '.')) {
    throw new Error(`Invalid cloud storage path: ${path}`);
  }
  return clean;
}
