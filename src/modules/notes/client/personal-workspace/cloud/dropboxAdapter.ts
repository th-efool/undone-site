import {
  CloudSyncError,
  classifyCloudError,
  computeQuotaStatus,
  type CloudStorageQuota,
} from '@/src/modules/notes/shared/personal-workspace/cloudProviders';
import {
  createBrowserTokenFetcher,
  normalizeCloudPath,
  throwForProviderResponse,
  type CloudFileEntry,
  type CloudStorageAdapter,
} from './types';

const DROPBOX_API = 'https://api.dropboxapi.com/2';
const DROPBOX_CONTENT = 'https://content.dropboxapi.com/2';

export interface DropboxAdapterOptions {
  baseUrl?: string;
  fetchFn?: typeof fetch;
}

/** Ensures Dropbox-API-Arg header stays strictly HTTP-header safe (ASCII JSON). */
function safeDropboxArg(arg: Record<string, unknown>): string {
  return JSON.stringify(arg).replace(/[\u007f-\uffff]/g, (c) => `\\u${c.charCodeAt(0).toString(16).padStart(4, '0')}`);
}

/**
 * Direct-browser Dropbox API v2 adapter (App Folder — 2 GB free/user).
 * Uses exact `Content-Type: application/octet-stream` (never appending charset=UTF-8).
 */
export class DropboxAdapter implements CloudStorageAdapter {
  public readonly provider = 'dropbox' as const;
  public readonly displayName = 'Dropbox';

  private readonly fetchFn: typeof fetch;
  private readonly tokens: ReturnType<typeof createBrowserTokenFetcher>;

  constructor(options: DropboxAdapterOptions = {}) {
    this.fetchFn = options.fetchFn ?? ((...args) => globalThis.fetch(...args));
    this.tokens = createBrowserTokenFetcher({
      provider: 'dropbox',
      slug: 'dropbox',
      baseUrl: options.baseUrl,
      fetchFn: this.fetchFn,
    });
  }

  private async authedFetch(url: string, init: RequestInit = {}, retried = false): Promise<Response> {
    const { accessToken } = await this.tokens.getToken(retried);
    const headers = new Headers(init.headers);
    headers.set('Authorization', `Bearer ${accessToken}`);
    let res: Response;
    try {
      res = await this.fetchFn(url, { ...init, headers });
    } catch (err) {
      throw new CloudSyncError(classifyCloudError({ provider: 'dropbox', error: err }), err);
    }
    if (res.status === 401 && !retried) {
      this.tokens.clear();
      return this.authedFetch(url, init, true);
    }
    return res;
  }

  private dbxPath(path: string): string {
    return `/${normalizeCloudPath(path)}`;
  }

  async checkQuota(): Promise<CloudStorageQuota> {
    const res = await this.authedFetch(`${DROPBOX_API}/users/get_space_usage`, { method: 'POST' });
    if (!res.ok) await throwForProviderResponse('dropbox', res);
    const json = (await res.json()) as {
      used?: number;
      allocation?: { '.tag'?: string; allocated?: number };
    };
    const usedBytes = json.used ?? 0;
    const allocated = json.allocation?.allocated;
    const limitBytes = typeof allocated === 'number' && allocated > 0 ? allocated : null;
    const percentUsed = limitBytes ? Math.min(100, (usedBytes / limitBytes) * 100) : null;
    return {
      usedBytes,
      limitBytes,
      percentUsed,
      checkedAt: new Date().toISOString(),
      status: computeQuotaStatus(usedBytes, limitBytes),
    };
  }

  async readText(path: string): Promise<string | null> {
    const bytes = await this.readBytes(path);
    if (!bytes) return null;
    return new TextDecoder().decode(bytes);
  }

  async readBytes(path: string): Promise<Uint8Array | null> {
    const res = await this.authedFetch(`${DROPBOX_CONTENT}/files/download`, {
      method: 'POST',
      headers: { 'Dropbox-API-Arg': safeDropboxArg({ path: this.dbxPath(path) }) },
    });
    if (res.status === 409) {
      const txt = await res.clone().text().catch(() => '');
      if (txt.includes('not_found')) return null;
    }
    if (res.status === 404) return null;
    if (!res.ok) await throwForProviderResponse('dropbox', res);
    return new Uint8Array(await res.arrayBuffer());
  }

  async writeText(path: string, content: string): Promise<void> {
    await this.writeBytes(path, new TextEncoder().encode(content));
  }

  async writeBytes(path: string, bytes: Uint8Array): Promise<void> {
    const res = await this.authedFetch(`${DROPBOX_CONTENT}/files/upload`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/octet-stream',
        'Dropbox-API-Arg': safeDropboxArg({
          path: this.dbxPath(path),
          mode: 'overwrite',
          autorename: false,
          mute: true,
        }),
      },
      body: bytes as BodyInit,
    });
    if (!res.ok) await throwForProviderResponse('dropbox', res);
  }

  async deleteFile(path: string): Promise<void> {
    const res = await this.authedFetch(`${DROPBOX_API}/files/delete_v2`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ path: this.dbxPath(path) }),
    });
    if (res.status === 409) {
      const txt = await res.clone().text().catch(() => '');
      if (txt.includes('not_found')) return;
    }
    if (res.status !== 404 && !res.ok) await throwForProviderResponse('dropbox', res);
  }

  async listFiles(prefix = ''): Promise<CloudFileEntry[]> {
    const normPrefix = prefix ? normalizeCloudPath(prefix) : '';
    const entries: CloudFileEntry[] = [];
    const res = await this.authedFetch(`${DROPBOX_API}/files/list_folder`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ path: '', recursive: true, include_deleted: false }),
    });
    if (!res.ok) await throwForProviderResponse('dropbox', res);
    const json = (await res.json()) as {
      entries?: Array<{
        '.tag': string;
        path_display?: string;
        size?: number;
        server_modified?: string;
      }>;
    };
    for (const item of json.entries ?? []) {
      if (item['.tag'] !== 'file' || !item.path_display) continue;
      const cleanPath = item.path_display.replace(/^\/+/, '');
      if (!normPrefix || cleanPath.startsWith(normPrefix)) {
        entries.push({ path: cleanPath, size: item.size, updatedAt: item.server_modified });
      }
    }
    return entries;
  }
}
