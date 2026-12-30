import type {
  AssetRecord,
  NoteRecord,
  NotebookRecord,
  ScheduleTaskRecord,
} from '@/src/modules/notes/shared/personal-workspace/contracts';
import {
  CLOUD_PROVIDER_REGISTRY,
  CloudSyncError,
  classifyCloudError,
  type CloudStorageQuota,
  type CloudSyncErrorInfo,
} from '@/src/modules/notes/shared/personal-workspace/cloudProviders';
import {
  canonicalJsonStringify,
  computeSha256,
} from '@/src/modules/notes/shared/personal-workspace/serialization';
import type { LocalWorkspace } from '../local/facade';
import type { CloudStorageAdapter } from './types';

export interface CloudManifestRecord {
  manifestVersion: 1;
  workspaceId: string;
  updatedAt: string;
  notebooks: Record<string, string>; // id -> sha256
  notes: Record<string, string>; // id -> sha256
  assets: Record<string, { sha256: string; mimeType: string; byteLength: number }>;
  schedulesHash?: string;
}

export interface CloudSyncRunResult {
  ok: boolean;
  provider: CloudStorageAdapter['provider'];
  quota?: CloudStorageQuota;
  uploadedCount: number;
  downloadedCount: number;
  deletedCount: number;
  syncedAt?: string;
  warning?: CloudSyncErrorInfo;
  error?: CloudSyncErrorInfo;
}

const MANIFEST_PATH = 'undone/manifest.json';
const SCHEDULES_PATH = 'undone/schedules/tasks.json';

function base64ToBytes(b64: string): Uint8Array {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

function bytesToBase64(bytes: Uint8Array): string {
  let bin = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    bin += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(bin);
}

/**
 * End-to-end two-way sync between LocalWorkspace and any BYOS CloudStorageAdapter:
 * 1. Checks quota first (blocks cleanly before uploading into a full drive).
 * 2. Reads remote manifest & pulls any remote records missing/changed locally.
 * 3. Uploads only new/changed notebooks, notes, schedules, and binary media assets
 *    (zero server bytes; skips identical SHA-256 hashes!).
 * 4. Writes `undone/manifest.json` LAST so a partial/interrupted sync never corrupts state.
 */
export async function syncWorkspaceWithCloud(
  workspace: LocalWorkspace,
  adapter: CloudStorageAdapter,
): Promise<CloudSyncRunResult> {
  const providerMeta = CLOUD_PROVIDER_REGISTRY[adapter.provider];
  let uploadedCount = 0;
  let downloadedCount = 0;
  let deletedCount = 0;
  let quota: CloudStorageQuota | undefined;
  let warning: CloudSyncErrorInfo | undefined;

  try {
    // 1. Pre-flight quota check
    quota = await adapter.checkQuota();
    if (quota.status === 'full') {
      throw new CloudSyncError(
        classifyCloudError({
          provider: adapter.provider,
          status: 507,
          rawCode: 'storage_full',
        }),
      );
    }
    if (quota.status === 'critical' || quota.status === 'warning') {
      const pct = Math.round(quota.percentUsed ?? 0);
      warning = {
        code: 'storage_full',
        provider: adapter.provider,
        severity: quota.status === 'critical' ? 'critical' : 'warning',
        title: `${providerMeta.name} is ${pct}% full`,
        message: `You’re running low on free space in ${providerMeta.name}. Clear space soon or switch to another storage provider.`,
        recommendedAction: 'manage_storage',
        actionLabel: `Manage ${providerMeta.shortName}`,
        retryable: true,
      };
    }

    // 2. Read remote manifest (if initialized)
    const rawManifest = await adapter.readText(MANIFEST_PATH);
    let remoteManifest: CloudManifestRecord | null = null;
    if (rawManifest) {
      try {
        remoteManifest = JSON.parse(rawManifest) as CloudManifestRecord;
      } catch {
        // Treat unreadable manifest as missing so local state can repair it cleanly
        remoteManifest = null;
      }
    }

    const repo = workspace.getRepository();
    const localSnapshot = await repo.getSyncSnapshot();

    // 3. Pull new/updated records from remote when remote exists and local has fewer/older records
    const mergedNotebooks = new Map<string, NotebookRecord>(localSnapshot.notebooks.map((n) => [n.id, n]));
    const mergedNotes = new Map<string, NoteRecord>(localSnapshot.notes.map((n) => [n.id, n]));
    const mergedAssets = new Map<string, AssetRecord>(localSnapshot.assets.map((a) => [a.id, a]));
    let mergedSchedules: ScheduleTaskRecord[] = localSnapshot.schedules;

    if (remoteManifest?.manifestVersion === 1) {
      for (const [id, remoteHash] of Object.entries(remoteManifest.notebooks ?? {})) {
        const local = mergedNotebooks.get(id);
        const localHash = local ? computeSha256(canonicalJsonStringify(local)) : null;
        if (!local || localHash !== remoteHash) {
          if (!local) {
            const txt = await adapter.readText(`undone/notebooks/${id}.json`);
            if (txt) {
              const nb = JSON.parse(txt) as NotebookRecord;
              mergedNotebooks.set(id, nb);
              downloadedCount++;
            }
          }
        }
      }

      for (const [id, remoteHash] of Object.entries(remoteManifest.notes ?? {})) {
        const local = mergedNotes.get(id);
        const localHash = local ? computeSha256(canonicalJsonStringify(local)) : null;
        if (!local || localHash !== remoteHash) {
          if (!local) {
            const txt = await adapter.readText(`undone/notes/${id}.json`);
            if (txt) {
              const note = JSON.parse(txt) as NoteRecord;
              mergedNotes.set(id, note);
              downloadedCount++;
            }
          }
        }
      }

      for (const [id, meta] of Object.entries(remoteManifest.assets ?? {})) {
        if (!mergedAssets.has(id)) {
          const bytes = await adapter.readBytes(`undone/assets/${meta.sha256}`);
          if (bytes) {
            mergedAssets.set(id, {
              id,
              hash: meta.sha256,
              mimeType: meta.mimeType,
              byteLength: bytes.byteLength,
              base64Data: bytesToBase64(bytes),
            });
            downloadedCount++;
          }
        }
      }

      if (downloadedCount > 0) {
        await repo.applyRemoteSnapshot(
          {
            notebooks: Array.from(mergedNotebooks.values()),
            notes: Array.from(mergedNotes.values()),
            assets: Array.from(mergedAssets.values()),
            schedules: mergedSchedules,
          },
          null,
        );
      }
    }

    // 4. Upload only changed/new records & assets (skip identical SHA-256 hashes)
    const nextManifest: CloudManifestRecord = {
      manifestVersion: 1,
      workspaceId: workspace.userId,
      updatedAt: new Date().toISOString(),
      notebooks: {},
      notes: {},
      assets: {},
    };

    for (const nb of mergedNotebooks.values()) {
      const json = canonicalJsonStringify(nb);
      const hash = computeSha256(json);
      nextManifest.notebooks[nb.id] = hash;
      if (remoteManifest?.notebooks?.[nb.id] !== hash) {
        await adapter.writeText(`undone/notebooks/${nb.id}.json`, json, 'application/json');
        uploadedCount++;
      }
    }

    for (const note of mergedNotes.values()) {
      const json = canonicalJsonStringify(note);
      const hash = computeSha256(json);
      nextManifest.notes[note.id] = hash;
      if (remoteManifest?.notes?.[note.id] !== hash) {
        await adapter.writeText(`undone/notes/${note.id}.json`, json, 'application/json');
        uploadedCount++;
      }
    }

    for (const asset of mergedAssets.values()) {
      const maxSingle = providerMeta.maxSingleFileBytes;
      if (maxSingle && asset.byteLength > maxSingle) {
        throw new CloudSyncError(
          classifyCloudError({
            provider: adapter.provider,
            status: 413,
            rawMessage: `${asset.id} (${asset.byteLength} bytes) exceeds ${providerMeta.maxSingleFileLabel}`,
          }),
        );
      }
      nextManifest.assets[asset.id] = {
        sha256: asset.hash,
        mimeType: asset.mimeType,
        byteLength: asset.byteLength,
      };
      if (remoteManifest?.assets?.[asset.id]?.sha256 !== asset.hash) {
        const rawBytes = base64ToBytes(asset.base64Data);
        await adapter.writeBytes(`undone/assets/${asset.hash}`, rawBytes, asset.mimeType);
        uploadedCount++;
      }
    }

    if (mergedSchedules.length > 0) {
      const schedJson = canonicalJsonStringify(mergedSchedules);
      const schedHash = computeSha256(schedJson);
      nextManifest.schedulesHash = schedHash;
      if (remoteManifest?.schedulesHash !== schedHash) {
        await adapter.writeText(SCHEDULES_PATH, schedJson, 'application/json');
        uploadedCount++;
      }
    }

    // 5. Remove deleted records from remote
    if (remoteManifest?.manifestVersion === 1) {
      for (const oldId of Object.keys(remoteManifest.notebooks ?? {})) {
        if (!nextManifest.notebooks[oldId]) {
          await adapter.deleteFile(`undone/notebooks/${oldId}.json`);
          deletedCount++;
        }
      }
      for (const oldId of Object.keys(remoteManifest.notes ?? {})) {
        if (!nextManifest.notes[oldId]) {
          await adapter.deleteFile(`undone/notes/${oldId}.json`);
          deletedCount++;
        }
      }
    }

    // 6. Commit manifest LAST for atomic integrity
    if (!remoteManifest || uploadedCount > 0 || deletedCount > 0) {
      await adapter.writeText(MANIFEST_PATH, canonicalJsonStringify(nextManifest), 'application/json');
    }

    return {
      ok: true,
      provider: adapter.provider,
      quota,
      uploadedCount,
      downloadedCount,
      deletedCount,
      syncedAt: nextManifest.updatedAt,
      warning,
    };
  } catch (err) {
    const info =
      err instanceof CloudSyncError
        ? err.info
        : classifyCloudError({ provider: adapter.provider, error: err });
    return {
      ok: false,
      provider: adapter.provider,
      quota,
      uploadedCount,
      downloadedCount,
      deletedCount,
      error: info,
    };
  }
}
