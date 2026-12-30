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

const ROOT_FOLDER_NAME = 'Undone Notes';
const DRIVE_API = 'https://www.googleapis.com/drive/v3';
const DRIVE_UPLOAD_API = 'https://www.googleapis.com/upload/drive/v3';

export interface GoogleDriveAdapterOptions {
  baseUrl?: string;
  fetchFn?: typeof fetch;
  rootFolderName?: string;
}

/**
 * Direct-browser Google Drive REST v3 adapter (`drive.file` scope — 15 GB free/user).
 * Uses `appProperties.undonePath` to map exact workspace paths cleanly with zero path collisions.
 */
export class GoogleDriveAdapter implements CloudStorageAdapter {
  public readonly provider = 'google_drive' as const;
  public readonly displayName = 'Google Drive';

  private readonly fetchFn: typeof fetch;
  private readonly tokens: ReturnType<typeof createBrowserTokenFetcher>;
  private readonly rootFolderName: string;
  private rootFolderId: string | null = null;
  private fileIdCache = new Map<string, string>();

  constructor(options: GoogleDriveAdapterOptions = {}) {
    this.fetchFn = options.fetchFn ?? ((...args) => globalThis.fetch(...args));
    this.rootFolderName = options.rootFolderName ?? ROOT_FOLDER_NAME;
    this.tokens = createBrowserTokenFetcher({
      provider: 'google_drive',
      slug: 'google-drive',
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
      throw new CloudSyncError(classifyCloudError({ provider: 'google_drive', error: err }), err);
    }
    if (res.status === 401 && !retried) {
      this.tokens.clear();
      return this.authedFetch(url, init, true);
    }
    return res;
  }

  private async ensureRootFolder(): Promise<string> {
    if (this.rootFolderId) return this.rootFolderId;
    const q = encodeURIComponent(
      `mimeType = 'application/vnd.google-apps.folder' and name = '${this.rootFolderName.replace(/'/g, "\\'")}' and trashed = false`,
    );
    const listRes = await this.authedFetch(`${DRIVE_API}/files?q=${q}&fields=files(id,name)&pageSize=5`);
    if (!listRes.ok) await throwForProviderResponse('google_drive', listRes);
    const listJson = (await listRes.json()) as { files?: Array<{ id: string }> };
    if (listJson.files?.[0]?.id) {
      this.rootFolderId = listJson.files[0].id;
      return this.rootFolderId;
    }

    const createRes = await this.authedFetch(`${DRIVE_API}/files?fields=id`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: this.rootFolderName,
        mimeType: 'application/vnd.google-apps.folder',
      }),
    });
    if (!createRes.ok) await throwForProviderResponse('google_drive', createRes);
    const created = (await createRes.json()) as { id: string };
    this.rootFolderId = created.id;
    return created.id;
  }

  private async findFileId(path: string): Promise<string | null> {
    const norm = normalizeCloudPath(path);
    const cached = this.fileIdCache.get(norm);
    if (cached) return cached;
    const rootId = await this.ensureRootFolder();
    const q = encodeURIComponent(
      `'${rootId}' in parents and appProperties has { key='undonePath' and value='${norm.replace(/'/g, "\\'")}' } and trashed = false`,
    );
    const res = await this.authedFetch(`${DRIVE_API}/files?q=${q}&fields=files(id)&pageSize=1`);
    if (!res.ok) await throwForProviderResponse('google_drive', res);
    const json = (await res.json()) as { files?: Array<{ id: string }> };
    const id = json.files?.[0]?.id ?? null;
    if (id) this.fileIdCache.set(norm, id);
    return id;
  }

  async checkQuota(): Promise<CloudStorageQuota> {
    const res = await this.authedFetch(`${DRIVE_API}/about?fields=storageQuota`);
    if (!res.ok) await throwForProviderResponse('google_drive', res);
    const json = (await res.json()) as {
      storageQuota?: { usage?: string; limit?: string; usageInDriveTrash?: string };
    };
    const usedBytes = Number(json.storageQuota?.usage ?? 0);
    const rawLimit = json.storageQuota?.limit;
    const limitBytes = rawLimit !== undefined && Number(rawLimit) > 0 ? Number(rawLimit) : null;
    const trashBytes = json.storageQuota?.usageInDriveTrash ? Number(json.storageQuota.usageInDriveTrash) : undefined;
    const percentUsed = limitBytes ? Math.min(100, (usedBytes / limitBytes) * 100) : null;
    return {
      usedBytes,
      limitBytes,
      trashBytes,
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
    const id = await this.findFileId(path);
    if (!id) return null;
    const res = await this.authedFetch(`${DRIVE_API}/files/${encodeURIComponent(id)}?alt=media`);
    if (res.status === 404) {
      this.fileIdCache.delete(normalizeCloudPath(path));
      return null;
    }
    if (!res.ok) await throwForProviderResponse('google_drive', res);
    return new Uint8Array(await res.arrayBuffer());
  }

  async writeText(path: string, content: string, contentType = 'application/json'): Promise<void> {
    await this.writeBytes(path, new TextEncoder().encode(content), contentType);
  }

  async writeBytes(path: string, bytes: Uint8Array, mimeType: string): Promise<void> {
    const norm = normalizeCloudPath(path);
    const existingId = await this.findFileId(norm);
    const rootId = await this.ensureRootFolder();
    const metadata: Record<string, unknown> = {
      name: norm.replace(/\//g, '__'),
      mimeType,
      appProperties: { undonePath: norm },
    };
    if (!existingId) metadata.parents = [rootId];

    // Resumable upload handles both tiny JSON files and multi-MB media directly from the browser
    // with zero Vercel payload limits.
    const initUrl = existingId
      ? `${DRIVE_UPLOAD_API}/files/${encodeURIComponent(existingId)}?uploadType=resumable&fields=id`
      : `${DRIVE_UPLOAD_API}/files?uploadType=resumable&fields=id`;
    const initRes = await this.authedFetch(initUrl, {
      method: existingId ? 'PATCH' : 'POST',
      headers: {
        'Content-Type': 'application/json; charset=UTF-8',
        'X-Upload-Content-Type': mimeType,
        'X-Upload-Content-Length': String(bytes.byteLength),
      },
      body: JSON.stringify(metadata),
    });
    if (!initRes.ok) {
      if (initRes.status === 404 && existingId) {
        this.fileIdCache.delete(norm);
        return this.writeBytes(path, bytes, mimeType);
      }
      await throwForProviderResponse('google_drive', initRes);
    }

    const sessionUri = initRes.headers.get('location') || initRes.headers.get('Location');
    if (!sessionUri) {
      throw new CloudSyncError(
        classifyCloudError({
          provider: 'google_drive',
          status: 502,
          rawMessage: 'Google Drive did not return a resumable upload session URI.',
        }),
      );
    }

    let putRes: Response;
    try {
      putRes = await this.fetchFn(sessionUri, {
        method: 'PUT',
        headers: {
          'Content-Type': mimeType,
          'Content-Length': String(bytes.byteLength),
        },
        body: bytes as BodyInit,
      });
    } catch (err) {
      throw new CloudSyncError(classifyCloudError({ provider: 'google_drive', error: err }), err);
    }
    if (!putRes.ok) await throwForProviderResponse('google_drive', putRes);
    const saved = (await putRes.json().catch(() => ({}))) as { id?: string };
    if (saved.id) this.fileIdCache.set(norm, saved.id);
  }

  async deleteFile(path: string): Promise<void> {
    const norm = normalizeCloudPath(path);
    const id = await this.findFileId(norm);
    if (!id) return;
    const res = await this.authedFetch(`${DRIVE_API}/files/${encodeURIComponent(id)}`, { method: 'DELETE' });
    this.fileIdCache.delete(norm);
    if (res.status !== 404 && !res.ok) await throwForProviderResponse('google_drive', res);
  }

  async listFiles(prefix = ''): Promise<CloudFileEntry[]> {
    const rootId = await this.ensureRootFolder();
    const normPrefix = prefix ? normalizeCloudPath(prefix) : '';
    const q = encodeURIComponent(`'${rootId}' in parents and trashed = false`);
    const entries: CloudFileEntry[] = [];
    let pageToken = '';

    do {
      const url = `${DRIVE_API}/files?q=${q}&fields=nextPageToken,files(id,name,size,modifiedTime,appProperties)&pageSize=1000${pageToken ? `&pageToken=${encodeURIComponent(pageToken)}` : ''}`;
      const res = await this.authedFetch(url);
      if (!res.ok) await throwForProviderResponse('google_drive', res);
      const json = (await res.json()) as {
        nextPageToken?: string;
        files?: Array<{
          id: string;
          name: string;
          size?: string;
          modifiedTime?: string;
          appProperties?: { undonePath?: string };
        }>;
      };
      for (const file of json.files ?? []) {
        const path = file.appProperties?.undonePath || file.name.replace(/__/g, '/');
        this.fileIdCache.set(path, file.id);
        if (!normPrefix || path.startsWith(normPrefix)) {
          entries.push({
            path,
            size: file.size ? Number(file.size) : undefined,
            updatedAt: file.modifiedTime,
          });
        }
      }
      pageToken = json.nextPageToken ?? '';
    } while (pageToken);

    return entries;
  }
}
