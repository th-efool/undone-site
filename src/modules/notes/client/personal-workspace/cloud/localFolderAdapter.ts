import {
  CloudSyncError,
  classifyCloudError,
  computeQuotaStatus,
  type CloudStorageQuota,
} from '@/src/modules/notes/shared/personal-workspace/cloudProviders';
import { normalizeCloudPath, type CloudFileEntry, type CloudStorageAdapter } from './types';

const HANDLE_DB_NAME = 'undone_local_folder_sync_v1';
const HANDLE_STORE = 'handles';

interface DirHandleLike {
  name: string;
  queryPermission?: (opts: { mode: 'readwrite' | 'read' }) => Promise<'granted' | 'denied' | 'prompt'>;
  requestPermission?: (opts: { mode: 'readwrite' | 'read' }) => Promise<'granted' | 'denied' | 'prompt'>;
  getDirectoryHandle: (name: string, opts?: { create?: boolean }) => Promise<DirHandleLike>;
  getFileHandle: (name: string, opts?: { create?: boolean }) => Promise<{
    getFile: () => Promise<File>;
    createWritable: () => Promise<{
      write: (data: Blob | Uint8Array | string) => Promise<void>;
      close: () => Promise<void>;
    }>;
  }>;
  removeEntry: (name: string, opts?: { recursive?: boolean }) => Promise<void>;
  entries?: () => AsyncIterable<[string, { kind: 'file' | 'directory'; name: string } & DirHandleLike]>;
}

function openHandleDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(HANDLE_DB_NAME, 1);
    req.onupgradeneeded = () => {
      if (!req.result.objectStoreNames.contains(HANDLE_STORE)) {
        req.result.createObjectStore(HANDLE_STORE);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('Could not open folder handle store'));
  });
}

export async function saveLocalFolderHandle(userId: string, handle: DirHandleLike): Promise<void> {
  if (typeof indexedDB === 'undefined') return;
  const db = await openHandleDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(HANDLE_STORE, 'readwrite');
    tx.objectStore(HANDLE_STORE).put(handle, userId || 'local-user');
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
  db.close();
}

export async function loadLocalFolderHandle(userId: string): Promise<DirHandleLike | null> {
  if (typeof indexedDB === 'undefined') return null;
  try {
    const db = await openHandleDb();
    const handle = await new Promise<DirHandleLike | null>((resolve, reject) => {
      const tx = db.transaction(HANDLE_STORE, 'readonly');
      const req = tx.objectStore(HANDLE_STORE).get(userId || 'local-user');
      req.onsuccess = () => resolve((req.result as DirHandleLike | undefined) ?? null);
      req.onerror = () => reject(req.error);
    });
    db.close();
    return handle;
  } catch {
    return null;
  }
}

export async function clearLocalFolderHandle(userId: string): Promise<void> {
  if (typeof indexedDB === 'undefined') return;
  try {
    const db = await openHandleDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(HANDLE_STORE, 'readwrite');
      tx.objectStore(HANDLE_STORE).delete(userId || 'local-user');
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  } catch {
    // Non-fatal cleanup
  }
}

export function supportsLocalFolderSync(): boolean {
  return typeof window !== 'undefined' && 'showDirectoryPicker' in window;
}

export async function pickAndSaveLocalFolder(userId: string): Promise<LocalFolderAdapter | null> {
  if (!supportsLocalFolderSync()) {
    throw new CloudSyncError(
      classifyCloudError({
        provider: 'local_folder',
        rawMessage: 'showDirectoryPicker is not supported in this browser',
      }),
    );
  }
  const picker = (window as unknown as {
    showDirectoryPicker: (opts?: { mode?: string }) => Promise<DirHandleLike>;
  }).showDirectoryPicker;
  try {
    const handle = await picker({ mode: 'readwrite' });
    await saveLocalFolderHandle(userId, handle);
    return new LocalFolderAdapter(handle);
  } catch (err) {
    if ((err as { name?: string })?.name === 'AbortError') return null;
    throw new CloudSyncError(classifyCloudError({ provider: 'local_folder', error: err }), err);
  }
}

/**
 * Persistent Chromium File System Access API adapter.
 * Works directly with any folder on disk — including iCloud Drive, OneDrive,
 * Dropbox, Google Drive for Desktop, Syncthing, or Obsidian vaults.
 */
export class LocalFolderAdapter implements CloudStorageAdapter {
  public readonly provider = 'local_folder' as const;
  public readonly displayName = 'Local Folder';

  constructor(private readonly root: DirHandleLike) {}

  get folderName(): string {
    return this.root.name;
  }

  async ensurePermission(prompt = false): Promise<void> {
    if (!this.root.queryPermission) return;
    let perm = await this.root.queryPermission({ mode: 'readwrite' });
    if (perm !== 'granted' && prompt && this.root.requestPermission) {
      perm = await this.root.requestPermission({ mode: 'readwrite' });
    }
    if (perm !== 'granted') {
      throw new CloudSyncError(
        classifyCloudError({
          provider: 'local_folder',
          rawCode: 'NotAllowedError',
          rawMessage: 'Folder read/write permission was not granted.',
        }),
      );
    }
  }

  private async resolveParent(path: string, create: boolean): Promise<{ dir: DirHandleLike; fileName: string }> {
    const parts = normalizeCloudPath(path).split('/');
    const fileName = parts.pop()!;
    let dir = this.root;
    for (const seg of parts) {
      dir = await dir.getDirectoryHandle(seg, { create });
    }
    return { dir, fileName };
  }

  async checkQuota(): Promise<CloudStorageQuota> {
    try {
      const est = await navigator.storage?.estimate?.();
      if (est && typeof est.usage === 'number' && typeof est.quota === 'number' && est.quota > 0) {
        return {
          usedBytes: est.usage,
          limitBytes: est.quota,
          percentUsed: Math.min(100, (est.usage / est.quota) * 100),
          checkedAt: new Date().toISOString(),
          status: computeQuotaStatus(est.usage, est.quota),
        };
      }
    } catch {
      // Browser estimate unavailable
    }
    return {
      usedBytes: 0,
      limitBytes: null,
      percentUsed: null,
      checkedAt: new Date().toISOString(),
      status: 'unknown',
    };
  }

  async readText(path: string): Promise<string | null> {
    const bytes = await this.readBytes(path);
    if (!bytes) return null;
    return new TextDecoder().decode(bytes);
  }

  async readBytes(path: string): Promise<Uint8Array | null> {
    try {
      await this.ensurePermission(false);
      const { dir, fileName } = await this.resolveParent(path, false);
      const fh = await dir.getFileHandle(fileName, { create: false });
      const file = await fh.getFile();
      return new Uint8Array(await file.arrayBuffer());
    } catch (err) {
      if ((err as { name?: string })?.name === 'NotFoundError') return null;
      if (err instanceof CloudSyncError) throw err;
      throw new CloudSyncError(classifyCloudError({ provider: 'local_folder', error: err }), err);
    }
  }

  async writeText(path: string, content: string): Promise<void> {
    await this.writeBytes(path, new TextEncoder().encode(content));
  }

  async writeBytes(path: string, bytes: Uint8Array): Promise<void> {
    try {
      await this.ensurePermission(false);
      const { dir, fileName } = await this.resolveParent(path, true);
      const fh = await dir.getFileHandle(fileName, { create: true });
      const writable = await fh.createWritable();
      await writable.write(bytes);
      await writable.close();
    } catch (err) {
      if (err instanceof CloudSyncError) throw err;
      throw new CloudSyncError(classifyCloudError({ provider: 'local_folder', error: err }), err);
    }
  }

  async deleteFile(path: string): Promise<void> {
    try {
      await this.ensurePermission(false);
      const { dir, fileName } = await this.resolveParent(path, false);
      await dir.removeEntry(fileName);
    } catch (err) {
      if ((err as { name?: string })?.name === 'NotFoundError') return;
      if (err instanceof CloudSyncError) throw err;
      throw new CloudSyncError(classifyCloudError({ provider: 'local_folder', error: err }), err);
    }
  }

  async listFiles(prefix = ''): Promise<CloudFileEntry[]> {
    await this.ensurePermission(false);
    const normPrefix = prefix ? normalizeCloudPath(prefix) : '';
    const entries: CloudFileEntry[] = [];
    const walk = async (dir: DirHandleLike, rel: string) => {
      if (!dir.entries) return;
      for await (const [name, entry] of dir.entries()) {
        const next = rel ? `${rel}/${name}` : name;
        if (entry.kind === 'directory') {
          await walk(entry, next);
        } else if (!normPrefix || next.startsWith(normPrefix)) {
          entries.push({ path: next });
        }
      }
    };
    try {
      await walk(this.root, '');
    } catch (err) {
      throw new CloudSyncError(classifyCloudError({ provider: 'local_folder', error: err }), err);
    }
    return entries;
  }
}
