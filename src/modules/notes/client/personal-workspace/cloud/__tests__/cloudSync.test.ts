import { describe, expect, it, vi } from 'vitest';
import {
  CLOUD_PROVIDER_LIST,
  classifyCloudError,
  describeCloudConnectError,
  formatBytes,
} from '@/src/modules/notes/shared/personal-workspace/cloudProviders';
import {
  BoxAdapter,
  DropboxAdapter,
  GoogleDriveAdapter,
  LocalFolderAdapter,
  OneDriveAdapter,
  syncWorkspaceWithCloud,
} from '@/src/modules/notes/client/personal-workspace/cloud';
import { LocalWorkspace } from '@/src/modules/notes/client/personal-workspace/local/facade';
import {
  createSignedOAuthState,
  verifySignedOAuthState,
} from '@/src/app/api/personal-workspace/cloud/providers';

function jsonRes(body: unknown, status = 200, headers: Record<string, string> = {}) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json', ...headers },
  });
}

describe('cloudProviders registry & error classification', () => {
  it('lists all 5 zero-setup-cost BYOS providers', () => {
    const ids = CLOUD_PROVIDER_LIST.map((p) => p.id);
    expect(ids).toEqual(['google_drive', 'onedrive', 'dropbox', 'box', 'local_folder']);
  });

  it('formats byte counts cleanly', () => {
    expect(formatBytes(512)).toBe('512 B');
    expect(formatBytes(1024 * 1024 * 15)).toBe('15 MB');
    expect(formatBytes(1024 ** 3 * 1.5)).toBe('1.5 GB');
  });

  it('classifies storage full errors across every provider as critical', () => {
    const cases = [
      { provider: 'google_drive' as const, status: 403, rawCode: 'storageQuotaExceeded' },
      { provider: 'onedrive' as const, status: 507, rawCode: 'quotaLimitReached' },
      { provider: 'dropbox' as const, status: 507, rawCode: 'insufficient_space' },
      { provider: 'box' as const, status: 507, rawCode: 'storage_limit_exceeded' },
      { provider: 'local_folder' as const, error: Object.assign(new Error('disk full'), { name: 'QuotaExceededError' }) },
    ];
    for (const c of cases) {
      const info = classifyCloudError(c);
      expect(info.code).toBe('storage_full');
      expect(info.severity).toBe('critical');
      expect(info.retryable).toBe(false);
    }
  });

  it('classifies closed or suspended accounts as critical with backup recommendation', () => {
    const cases = [
      { provider: 'google_drive' as const, status: 401, rawCode: 'disabled_user' },
      { provider: 'onedrive' as const, status: 400, rawMessage: 'AADSTS50057: The user account is disabled.' },
      { provider: 'dropbox' as const, status: 401, rawCode: 'user_suspended' },
      { provider: 'box' as const, status: 403, rawCode: 'user_inactive' },
    ];
    for (const c of cases) {
      const info = classifyCloudError(c);
      expect(info.code).toBe('account_closed_or_suspended');
      expect(info.severity).toBe('critical');
      expect(info.recommendedAction).toBe('export_backup');
    }
  });

  it('classifies auth revocation, folder missing, rate limits, conflicts, and CORS network errors', () => {
    expect(classifyCloudError({ provider: 'google_drive', status: 401 }).code).toBe('auth_revoked');
    expect(
      classifyCloudError({
        provider: 'local_folder',
        error: Object.assign(new Error('denied'), { name: 'NotAllowedError' }),
      }).code,
    ).toBe('auth_revoked');
    expect(
      classifyCloudError({
        provider: 'local_folder',
        error: Object.assign(new Error('gone'), { name: 'NotFoundError' }),
      }).code,
    ).toBe('folder_missing');
    const rl = classifyCloudError({ provider: 'dropbox', status: 429, retryAfterHeader: '42' });
    expect(rl.code).toBe('rate_limited');
    expect(rl.retryAfterSeconds).toBe(42);
    expect(classifyCloudError({ provider: 'onedrive', status: 412 }).code).toBe('conflict');
    expect(classifyCloudError({ provider: 'box', status: 503 }).code).toBe('provider_unavailable');
    expect(classifyCloudError({ provider: 'dropbox', error: new TypeError('Failed to fetch') }).code).toBe('cors_or_network');
    expect(describeCloudConnectError('provider_not_configured', 'Google Drive')).toContain('Google Drive');
  });

  it('signs and verifies OAuth CSRF state bound to userId and slug', () => {
    const state = createSignedOAuthState('user-abc', 'google-drive');
    expect(verifySignedOAuthState('user-abc', 'google-drive', state, state)).toBe(true);
    expect(verifySignedOAuthState('user-other', 'google-drive', state, state)).toBe(false);
    expect(verifySignedOAuthState('user-abc', 'dropbox', state, state)).toBe(false);
    expect(verifySignedOAuthState('user-abc', 'google-drive', state, 'tampered')).toBe(false);
  });
});

describe('Direct-browser cloud adapters', () => {
  it('GoogleDriveAdapter checks quota and performs resumable upload', async () => {
    const calls: Array<{ url: string; method?: string; headers?: Headers }> = [];
    const fetchFn = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      calls.push({ url, method: init?.method, headers: new Headers(init?.headers) });
      if (url.endsWith('/cloud/google-drive/token')) {
        return jsonRes({ ok: true, accessToken: 'gd-tok-1', expiresAt: new Date(Date.now() + 3600_000).toISOString() });
      }
      if (url.includes('/about?fields=storageQuota')) {
        return jsonRes({ storageQuota: { usage: '100', limit: '1000' } });
      }
      if (url.includes('mimeType%20%3D')) {
        return jsonRes({ files: [{ id: 'folder-1', name: 'Undone Notes' }] });
      }
      if (url.includes('appProperties')) {
        return jsonRes({ files: [] });
      }
      if (url.includes('uploadType=resumable')) {
        return new Response(null, { status: 200, headers: { Location: 'https://upload.example/session-1' } });
      }
      if (url === 'https://upload.example/session-1') {
        return jsonRes({ id: 'file-1' });
      }
      return jsonRes({}, 404);
    });

    const adapter = new GoogleDriveAdapter({ fetchFn: fetchFn as typeof fetch });
    const quota = await adapter.checkQuota();
    expect(quota.status).toBe('ok');
    expect(quota.percentUsed).toBe(10);

    await adapter.writeText('undone/manifest.json', '{"manifestVersion":1}');
    const putCall = calls.find((c) => c.url === 'https://upload.example/session-1');
    expect(putCall?.method).toBe('PUT');
    expect(putCall?.headers?.get('Authorization')).toBeNull();
  });

  it('OneDriveAdapter omits Authorization header on createUploadSession chunk PUTs', async () => {
    const chunkCalls: Array<{ auth: string | null; range: string | null }> = [];
    const fetchFn = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.endsWith('/cloud/onedrive/token')) {
        return jsonRes({ ok: true, accessToken: 'od-tok-1', expiresAt: new Date(Date.now() + 3600_000).toISOString() });
      }
      if (url.includes('createUploadSession')) {
        return jsonRes({ uploadUrl: 'https://sn3302.upload.example/put-here' });
      }
      if (url === 'https://sn3302.upload.example/put-here') {
        const h = new Headers(init?.headers);
        chunkCalls.push({ auth: h.get('Authorization'), range: h.get('Content-Range') });
        return jsonRes({ id: 'od-file-1' }, 201);
      }
      return jsonRes({}, 404);
    });

    const adapter = new OneDriveAdapter({ fetchFn: fetchFn as typeof fetch });
    const large = new Uint8Array(4 * 1024 * 1024 + 128);
    await adapter.writeBytes('undone/assets/big.bin', large, 'application/octet-stream');
    expect(chunkCalls).toHaveLength(2);
    expect(chunkCalls.every((c) => c.auth === null)).toBe(true);
    expect(chunkCalls[0].range).toBe('bytes 0-3276799/4194432');
    expect(chunkCalls[1].range).toBe('bytes 3276800-4194431/4194432');
  });

  it('DropboxAdapter sends exact application/octet-stream Content-Type without charset', async () => {
    let seenContentType: string | null = null;
    const fetchFn = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.endsWith('/cloud/dropbox/token')) {
        return jsonRes({ ok: true, accessToken: 'dbx-tok-1', expiresAt: new Date(Date.now() + 3600_000).toISOString() });
      }
      if (url.includes('content.dropboxapi.com/2/files/upload')) {
        seenContentType = new Headers(init?.headers).get('Content-Type');
        return jsonRes({ id: 'id:123' });
      }
      return jsonRes({}, 404);
    });

    const adapter = new DropboxAdapter({ fetchFn: fetchFn as typeof fetch });
    await adapter.writeText('undone/notes/n1.json', '{}');
    expect(seenContentType).toBe('application/octet-stream');
  });

  it('BoxAdapter appends attributes BEFORE file in FormData upload', async () => {
    let keys: string[] = [];
    const fetchFn = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.endsWith('/cloud/box/token')) {
        return jsonRes({ ok: true, accessToken: 'box-tok-1', expiresAt: new Date(Date.now() + 3600_000).toISOString() });
      }
      if (url.includes('/folders/0/items')) {
        return jsonRes({ entries: [{ id: 'box-root', name: 'Undone Notes', type: 'folder' }] });
      }
      if (url.includes('/folders/box-root/items')) {
        return jsonRes({ entries: [] });
      }
      if (url.includes('upload.box.com/api/2.0/files/content')) {
        const form = init?.body as FormData;
        keys = Array.from(form.keys());
        expect(new Headers(init?.headers).get('Content-Type')).toBeNull();
        return jsonRes({ entries: [{ id: 'box-file-1' }] }, 201);
      }
      return jsonRes({}, 404);
    });

    const adapter = new BoxAdapter({ fetchFn: fetchFn as typeof fetch });
    await adapter.writeText('undone/notes/n1.json', '{"hello":true}');
    expect(keys).toEqual(['attributes', 'file']);
  });
});

describe('syncWorkspaceWithCloud end-to-end', () => {
  function createMemoryAdapter(
    provider: 'google_drive' | 'local_folder' = 'google_drive',
    quotaOverride?: { usedBytes: number; limitBytes: number; status: 'ok' | 'full' | 'warning' | 'critical' },
  ) {
    const store = new Map<string, Uint8Array>();
    const writeOrder: string[] = [];
    const adapter = {
      provider,
      displayName: provider === 'google_drive' ? 'Google Drive' : 'Local Folder',
      async checkQuota() {
        return {
          usedBytes: quotaOverride?.usedBytes ?? 100,
          limitBytes: quotaOverride?.limitBytes ?? 10_000,
          percentUsed: quotaOverride ? (quotaOverride.usedBytes / quotaOverride.limitBytes) * 100 : 1,
          checkedAt: new Date().toISOString(),
          status: quotaOverride?.status ?? 'ok',
        };
      },
      async readText(path: string) {
        const b = store.get(path);
        return b ? new TextDecoder().decode(b) : null;
      },
      async writeText(path: string, content: string) {
        writeOrder.push(path);
        store.set(path, new TextEncoder().encode(content));
      },
      async readBytes(path: string) {
        return store.get(path) ?? null;
      },
      async writeBytes(path: string, bytes: Uint8Array) {
        writeOrder.push(path);
        store.set(path, bytes);
      },
      async deleteFile(path: string) {
        store.delete(path);
      },
      async listFiles() {
        return Array.from(store.keys()).map((path) => ({ path }));
      },
    };
    return { adapter, store, writeOrder };
  }

  it('blocks upload cleanly with critical error when storage is full', async () => {
    LocalWorkspace.resetAllInstances();
    const ws = LocalWorkspace.getLocalWorkspace('cloud-full-user');
    await ws.open({ userId: 'cloud-full-user' });
    const { adapter, writeOrder } = createMemoryAdapter('google_drive', {
      usedBytes: 15_000,
      limitBytes: 15_000,
      status: 'full',
    });

    const result = await syncWorkspaceWithCloud(ws, adapter);
    expect(result.ok).toBe(false);
    expect(result.error?.code).toBe('storage_full');
    expect(result.error?.severity).toBe('critical');
    expect(writeOrder).toEqual([]);
  });

  it('uploads changes with manifest written last and skips unchanged records on second sync', async () => {
    LocalWorkspace.resetAllInstances();
    const ws = LocalWorkspace.getLocalWorkspace('cloud-sync-user');
    await ws.open({ userId: 'cloud-sync-user' });
    await ws.saveNotebook({
      id: 'nb-1',
      title: 'Biology',
      color: '#3b82f6',
      favorite: false,
      archived: false,
      order: 0,
    });

    const { adapter, writeOrder } = createMemoryAdapter('local_folder');
    const first = await syncWorkspaceWithCloud(ws, adapter);
    expect(first.ok).toBe(true);
    expect(first.uploadedCount).toBe(1);
    expect(writeOrder[writeOrder.length - 1]).toBe('undone/manifest.json');

    const second = await syncWorkspaceWithCloud(ws, adapter);
    expect(second.ok).toBe(true);
    expect(second.uploadedCount).toBe(0);
    expect(second.deletedCount).toBe(0);
  });

  it('LocalFolderAdapter classifies permission revoked cleanly', async () => {
    const adapter = new LocalFolderAdapter({
      name: 'Notes',
      queryPermission: async () => 'prompt',
      requestPermission: async () => 'denied',
      getDirectoryHandle: async () => {
        throw new Error('unused');
      },
      getFileHandle: async () => {
        throw new Error('unused');
      },
      removeEntry: async () => undefined,
    });
    await expect(adapter.readText('undone/manifest.json')).rejects.toMatchObject({
      info: { code: 'auth_revoked', severity: 'critical' },
    });
  });
});
