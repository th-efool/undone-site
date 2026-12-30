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

const GRAPH_API = 'https://graph.microsoft.com/v1.0';
const SIMPLE_UPLOAD_LIMIT = 4 * 1024 * 1024; // 4 MB
const CHUNK_SIZE = 320 * 1024 * 10; // 3.2 MB (exact multiple of 320 KiB as Graph requires)

export interface OneDriveAdapterOptions {
  baseUrl?: string;
  fetchFn?: typeof fetch;
}

/**
 * Direct-browser Microsoft OneDrive adapter (`Files.ReadWrite.AppFolder` — 5 GB free/user).
 * Uses `createUploadSession` chunked PUTs WITHOUT an Authorization header on the returned
 * `uploadUrl`, matching Microsoft Graph browser CORS requirements.
 */
export class OneDriveAdapter implements CloudStorageAdapter {
  public readonly provider = 'onedrive' as const;
  public readonly displayName = 'Microsoft OneDrive';

  private readonly fetchFn: typeof fetch;
  private readonly tokens: ReturnType<typeof createBrowserTokenFetcher>;

  constructor(options: OneDriveAdapterOptions = {}) {
    this.fetchFn = options.fetchFn ?? ((...args) => globalThis.fetch(...args));
    this.tokens = createBrowserTokenFetcher({
      provider: 'onedrive',
      slug: 'onedrive',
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
      throw new CloudSyncError(classifyCloudError({ provider: 'onedrive', error: err }), err);
    }
    if (res.status === 401 && !retried) {
      this.tokens.clear();
      return this.authedFetch(url, init, true);
    }
    return res;
  }

  private itemUrl(path: string): string {
    const norm = normalizeCloudPath(path);
    const encoded = norm.split('/').map(encodeURIComponent).join('/');
    return `${GRAPH_API}/me/drive/special/approot:/${encoded}`;
  }

  async checkQuota(): Promise<CloudStorageQuota> {
    const res = await this.authedFetch(`${GRAPH_API}/me/drive?$select=quota`);
    if (!res.ok) await throwForProviderResponse('onedrive', res);
    const json = (await res.json()) as {
      quota?: { used?: number; total?: number; deleted?: number; state?: string };
    };
    const usedBytes = json.quota?.used ?? 0;
    const limitBytes = typeof json.quota?.total === 'number' && json.quota.total > 0 ? json.quota.total : null;
    const percentUsed = limitBytes ? Math.min(100, (usedBytes / limitBytes) * 100) : null;
    const status = json.quota?.state === 'exceeded' ? 'full' : computeQuotaStatus(usedBytes, limitBytes);
    return {
      usedBytes,
      limitBytes,
      trashBytes: json.quota?.deleted,
      percentUsed,
      checkedAt: new Date().toISOString(),
      status,
    };
  }

  async readText(path: string): Promise<string | null> {
    const bytes = await this.readBytes(path);
    if (!bytes) return null;
    return new TextDecoder().decode(bytes);
  }

  async readBytes(path: string): Promise<Uint8Array | null> {
    const res = await this.authedFetch(`${this.itemUrl(path)}:/content`);
    if (res.status === 404) return null;
    if (!res.ok) await throwForProviderResponse('onedrive', res);
    return new Uint8Array(await res.arrayBuffer());
  }

  async writeText(path: string, content: string, contentType = 'application/json'): Promise<void> {
    await this.writeBytes(path, new TextEncoder().encode(content), contentType);
  }

  async writeBytes(path: string, bytes: Uint8Array, mimeType: string): Promise<void> {
    if (bytes.byteLength <= SIMPLE_UPLOAD_LIMIT) {
      const res = await this.authedFetch(`${this.itemUrl(path)}:/content`, {
        method: 'PUT',
        headers: { 'Content-Type': mimeType || 'application/octet-stream' },
        body: bytes as BodyInit,
      });
      if (!res.ok) await throwForProviderResponse('onedrive', res);
      return;
    }

    const sessionRes = await this.authedFetch(`${this.itemUrl(path)}:/createUploadSession`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        item: { '@microsoft.graph.conflictBehavior': 'replace' },
      }),
    });
    if (!sessionRes.ok) await throwForProviderResponse('onedrive', sessionRes);
    const session = (await sessionRes.json()) as { uploadUrl?: string };
    if (!session.uploadUrl) {
      throw new CloudSyncError(
        classifyCloudError({
          provider: 'onedrive',
          status: 502,
          rawMessage: 'OneDrive did not return an uploadUrl.',
        }),
      );
    }

    const total = bytes.byteLength;
    for (let start = 0; start < total; start += CHUNK_SIZE) {
      const end = Math.min(start + CHUNK_SIZE, total);
      const chunk = bytes.slice(start, end);
      let chunkRes: Response;
      try {
        // IMPORTANT: Do NOT include Authorization header on Microsoft's pre-authenticated uploadUrl!
        chunkRes = await this.fetchFn(session.uploadUrl, {
          method: 'PUT',
          headers: {
            'Content-Length': String(chunk.byteLength),
            'Content-Range': `bytes ${start}-${end - 1}/${total}`,
          },
          body: chunk as BodyInit,
        });
      } catch (err) {
        throw new CloudSyncError(classifyCloudError({ provider: 'onedrive', error: err }), err);
      }
      if (!chunkRes.ok && chunkRes.status !== 202) {
        await throwForProviderResponse('onedrive', chunkRes);
      }
    }
  }

  async deleteFile(path: string): Promise<void> {
    const res = await this.authedFetch(this.itemUrl(path), { method: 'DELETE' });
    if (res.status !== 404 && !res.ok) await throwForProviderResponse('onedrive', res);
  }

  async listFiles(prefix = ''): Promise<CloudFileEntry[]> {
    const normPrefix = prefix ? normalizeCloudPath(prefix) : '';
    const entries: CloudFileEntry[] = [];
    const walk = async (folderPath: string) => {
      const url = folderPath
        ? `${this.itemUrl(folderPath)}:/children?$select=name,size,lastModifiedDateTime,folder`
        : `${GRAPH_API}/me/drive/special/approot/children?$select=name,size,lastModifiedDateTime,folder`;
      const res = await this.authedFetch(url);
      if (res.status === 404) return;
      if (!res.ok) await throwForProviderResponse('onedrive', res);
      const json = (await res.json()) as {
        value?: Array<{ name: string; size?: number; lastModifiedDateTime?: string; folder?: unknown }>;
      };
      for (const item of json.value ?? []) {
        const nextPath = folderPath ? `${folderPath}/${item.name}` : item.name;
        if (item.folder) {
          await walk(nextPath);
        } else if (!normPrefix || nextPath.startsWith(normPrefix)) {
          entries.push({ path: nextPath, size: item.size, updatedAt: item.lastModifiedDateTime });
        }
      }
    };
    await walk('');
    return entries;
  }
}
