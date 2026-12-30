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

const BOX_API = 'https://api.box.com/2.0';
const BOX_UPLOAD_API = 'https://upload.box.com/api/2.0';
const ROOT_FOLDER_NAME = 'Undone Notes';

export interface BoxAdapterOptions {
  baseUrl?: string;
  fetchFn?: typeof fetch;
  rootFolderName?: string;
}

/**
 * Direct-browser Box API v2 adapter (10 GB free / 250 MB single-file limit on free plan).
 * Appends FormData `attributes` BEFORE `file` and never sets a manual Content-Type header,
 * satisfying Box's strict multipart & browser CORS checks.
 */
export class BoxAdapter implements CloudStorageAdapter {
  public readonly provider = 'box' as const;
  public readonly displayName = 'Box';

  private readonly fetchFn: typeof fetch;
  private readonly tokens: ReturnType<typeof createBrowserTokenFetcher>;
  private readonly rootFolderName: string;
  private rootFolderId: string | null = null;
  private fileIdCache = new Map<string, string>();

  constructor(options: BoxAdapterOptions = {}) {
    this.fetchFn = options.fetchFn ?? ((...args) => globalThis.fetch(...args));
    this.rootFolderName = options.rootFolderName ?? ROOT_FOLDER_NAME;
    this.tokens = createBrowserTokenFetcher({
      provider: 'box',
      slug: 'box',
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
      throw new CloudSyncError(classifyCloudError({ provider: 'box', error: err }), err);
    }
    if (res.status === 401 && !retried) {
      this.tokens.clear();
      return this.authedFetch(url, init, true);
    }
    return res;
  }

  private flatName(path: string): string {
    return normalizeCloudPath(path).replace(/\//g, '__');
  }

  private async ensureRootFolder(): Promise<string> {
    if (this.rootFolderId) return this.rootFolderId;
    const listRes = await this.authedFetch(`${BOX_API}/folders/0/items?limit=1000&fields=id,name,type`);
    if (!listRes.ok) await throwForProviderResponse('box', listRes);
    const list = (await listRes.json()) as {
      entries?: Array<{ id: string; name: string; type: string }>;
    };
    const found = list.entries?.find((e) => e.type === 'folder' && e.name === this.rootFolderName);
    if (found) {
      this.rootFolderId = found.id;
      return found.id;
    }

    const createRes = await this.authedFetch(`${BOX_API}/folders`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: this.rootFolderName, parent: { id: '0' } }),
    });
    if (!createRes.ok) await throwForProviderResponse('box', createRes);
    const created = (await createRes.json()) as { id: string };
    this.rootFolderId = created.id;
    return created.id;
  }

  private async refreshFileIndex(): Promise<void> {
    const folderId = await this.ensureRootFolder();
    const res = await this.authedFetch(`${BOX_API}/folders/${folderId}/items?limit=1000&fields=id,name,type,size,modified_at`);
    if (!res.ok) await throwForProviderResponse('box', res);
    const json = (await res.json()) as {
      entries?: Array<{ id: string; name: string; type: string }>;
    };
    this.fileIdCache.clear();
    for (const e of json.entries ?? []) {
      if (e.type === 'file') this.fileIdCache.set(e.name, e.id);
    }
  }

  async checkQuota(): Promise<CloudStorageQuota> {
    const res = await this.authedFetch(`${BOX_API}/users/me?fields=space_amount,space_used`);
    if (!res.ok) await throwForProviderResponse('box', res);
    const json = (await res.json()) as { space_amount?: number; space_used?: number };
    const usedBytes = json.space_used ?? 0;
    const limitBytes = typeof json.space_amount === 'number' && json.space_amount > 0 ? json.space_amount : null;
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
    const name = this.flatName(path);
    if (!this.fileIdCache.has(name)) await this.refreshFileIndex();
    const id = this.fileIdCache.get(name);
    if (!id) return null;
    const res = await this.authedFetch(`${BOX_API}/files/${id}/content`);
    if (res.status === 404) {
      this.fileIdCache.delete(name);
      return null;
    }
    if (!res.ok) await throwForProviderResponse('box', res);
    return new Uint8Array(await res.arrayBuffer());
  }

  async writeText(path: string, content: string, contentType = 'application/json'): Promise<void> {
    await this.writeBytes(path, new TextEncoder().encode(content), contentType);
  }

  async writeBytes(path: string, bytes: Uint8Array, mimeType: string): Promise<void> {
    const name = this.flatName(path);
    const folderId = await this.ensureRootFolder();
    if (!this.fileIdCache.has(name)) await this.refreshFileIndex();
    const existingId = this.fileIdCache.get(name);

    const form = new FormData();
    // Box strictly requires `attributes` BEFORE `file`.
    form.append('attributes', JSON.stringify(existingId ? { name } : { name, parent: { id: folderId } }));
    form.append('file', new Blob([bytes as BlobPart], { type: mimeType || 'application/octet-stream' }), name);

    const url = existingId
      ? `${BOX_UPLOAD_API}/files/${existingId}/content`
      : `${BOX_UPLOAD_API}/files/content`;
    const res = await this.authedFetch(url, { method: 'POST', body: form });
    if (!res.ok) await throwForProviderResponse('box', res);
    const json = (await res.json().catch(() => ({}))) as { entries?: Array<{ id: string }> };
    if (json.entries?.[0]?.id) this.fileIdCache.set(name, json.entries[0].id);
  }

  async deleteFile(path: string): Promise<void> {
    const name = this.flatName(path);
    if (!this.fileIdCache.has(name)) await this.refreshFileIndex();
    const id = this.fileIdCache.get(name);
    if (!id) return;
    const res = await this.authedFetch(`${BOX_API}/files/${id}`, { method: 'DELETE' });
    this.fileIdCache.delete(name);
    if (res.status !== 404 && !res.ok) await throwForProviderResponse('box', res);
  }

  async listFiles(prefix = ''): Promise<CloudFileEntry[]> {
    const normPrefix = prefix ? normalizeCloudPath(prefix) : '';
    const folderId = await this.ensureRootFolder();
    const res = await this.authedFetch(`${BOX_API}/folders/${folderId}/items?limit=1000&fields=id,name,type,size,modified_at`);
    if (!res.ok) await throwForProviderResponse('box', res);
    const json = (await res.json()) as {
      entries?: Array<{ id: string; name: string; type: string; size?: number; modified_at?: string }>;
    };
    const entries: CloudFileEntry[] = [];
    this.fileIdCache.clear();
    for (const e of json.entries ?? []) {
      if (e.type !== 'file') continue;
      this.fileIdCache.set(e.name, e.id);
      const path = e.name.replace(/__/g, '/');
      if (!normPrefix || path.startsWith(normPrefix)) {
        entries.push({ path, size: e.size, updatedAt: e.modified_at });
      }
    }
    return entries;
  }
}
