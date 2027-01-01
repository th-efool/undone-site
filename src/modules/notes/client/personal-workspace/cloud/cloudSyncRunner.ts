import {
  assetRecordSchema,
  noteRecordSchema,
  notebookRecordSchema,
  scheduleTaskRecordSchema,
  type AssetRecord,
  type NoteRecord,
  type NotebookRecord,
  type ScheduleTaskRecord,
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
import { mergeNotes } from '@/src/modules/notes/shared/capture/mergeNotes';
import type { LocalWorkspace } from '../local/facade';
import type { CloudBase, CloudChange, RecoverableRecordConflict } from '../local/repository';
import type { CloudStorageAdapter } from './types';

export interface CloudManifestRecord {
  manifestVersion: 1;
  workspaceId: string;
  /** Tells this store from any other, so what is known about one is never used for another. */
  storeId?: string;
  updatedAt: string;
  notebooks: Record<string, string>; // id -> sha256
  notes: Record<string, string>; // id -> sha256
  assets: Record<string, { sha256: string; mimeType: string; byteLength: number }>;
  schedulesHash?: string;
  /** When each listed version was made, to tell a list that is behind from a file that is. */
  edited?: Record<string, string>;
  /** What was deleted, and when. Something that is only missing is never taken for deleted. */
  deleted?: Record<string, string>;
}

export interface CloudSyncRunResult {
  ok: boolean;
  provider: CloudStorageAdapter['provider'];
  quota?: CloudStorageQuota;
  uploadedCount: number;
  downloadedCount: number;
  deletedCount: number;
  /** Nothing had changed here, so the service was not asked. */
  skipped?: boolean;
  /** Something could not be settled in this round: a file that is not there yet, or an edit made meanwhile. */
  unsettled?: boolean;
  syncedAt?: string;
  warning?: CloudSyncErrorInfo;
  error?: CloudSyncErrorInfo;
}

const MANIFEST_PATH = 'undone/manifest.json';
const SCHEDULES_PATH = 'undone/schedules/tasks.json';
const DELETED_KEPT = 1000;

const hashOf = (record: unknown) => computeSha256(canonicalJsonStringify(record));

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

function readManifest(raw: string | null): CloudManifestRecord | null {
  if (!raw) return null;
  try {
    const found = JSON.parse(raw) as CloudManifestRecord;
    return found?.manifestVersion === 1 ? found : null;
  } catch {
    return null; // Unreadable: what is here repairs it.
  }
}

const same = (a: Record<string, string>, b: Record<string, string>) => {
  const keys = Object.keys(a);
  return keys.length === Object.keys(b).length && keys.every((key) => a[key] === b[key]);
};

/** Another device wrote while this one was comparing. */
class Overtaken extends Error {}

/**
 * Two-way sync between the notes on this device and a folder or a person's own cloud.
 *
 * Three sides are compared by hash: here, there, and what was there after the last sync. So a change or a deletion on
 * one side reaches the other, and a note that was changed on both is kept in both versions for the person to choose.
 * The manifest is written last, and only if nobody else wrote it meanwhile.
 */
export async function syncWorkspaceWithCloud(
  workspace: LocalWorkspace,
  adapter: CloudStorageAdapter,
  options: { ifChanged?: boolean; checkSpace?: boolean } = {},
): Promise<CloudSyncRunResult> {
  const run = async () => {
    for (let attempt = 0; ; attempt++) {
      try {
        return await syncOnce(workspace, adapter, options);
      } catch (error) {
        if (!(error instanceof Overtaken) || attempt >= 2) {
          const info =
            error instanceof CloudSyncError
              ? error.info
              : classifyCloudError({ provider: adapter.provider, error, status: error instanceof Overtaken ? 409 : undefined });
          return { ok: false, provider: adapter.provider, uploadedCount: 0, downloadedCount: 0, deletedCount: 0, error: info };
        }
      }
    }
  };
  // The button and the automatic sync, in this tab or another, never work on one store at once.
  const locks = typeof navigator === 'undefined' ? undefined : navigator.locks;
  return locks?.request
    ? await locks.request(`notes-cloud:${workspace.userId}:${adapter.provider}`, run)
    : run();
}

async function syncOnce(
  workspace: LocalWorkspace,
  adapter: CloudStorageAdapter,
  { ifChanged = false, checkSpace = true }: { ifChanged?: boolean; checkSpace?: boolean },
): Promise<CloudSyncRunResult> {
  const meta = CLOUD_PROVIDER_REGISTRY[adapter.provider];
  const repo = workspace.getRepository();
  const here = await repo.getSyncSnapshot();
  const notebooks = new Map(here.notebooks.map((record) => [record.id, record]));
  const notes = new Map(here.notes.map((record) => [record.id, record]));
  const assets = new Map(here.assets.map((record) => [record.id, record]));
  const mine = {
    notebooks: Object.fromEntries(here.notebooks.map((record) => [record.id, hashOf(record)])),
    notes: Object.fromEntries(here.notes.map((record) => [record.id, hashOf(record)])),
    assets: Object.fromEntries(here.assets.map((record) => [record.id, record.hash])),
  };
  const sorted = (list: ScheduleTaskRecord[]) => [...list].sort((a, b) => (a.id < b.id ? -1 : 1));
  const mySchedules = here.schedules.length ? hashOf(sorted(here.schedules)) : null;

  const known = await repo.getCloudBase(adapter.provider);
  const result: CloudSyncRunResult = {
    ok: true, provider: adapter.provider, uploadedCount: 0, downloadedCount: 0, deletedCount: 0,
  };
  if (
    ifChanged && known && same(known.notebooks, mine.notebooks) && same(known.notes, mine.notes) &&
    same(known.assets, mine.assets) && known.schedules === mySchedules
  ) {
    return { ...result, skipped: true };
  }

  if (checkSpace) {
    const quota = await adapter.checkQuota();
    result.quota = quota;
    if (quota.status === 'full') {
      throw new CloudSyncError(classifyCloudError({ provider: adapter.provider, status: 507, rawCode: 'storage_full' }));
    }
    if (quota.status === 'critical' || quota.status === 'warning') {
      result.warning = {
        code: 'storage_full',
        provider: adapter.provider,
        severity: quota.status === 'critical' ? 'critical' : 'warning',
        title: `${meta.name} is ${Math.round(quota.percentUsed ?? 0)}% full`,
        message: `You’re running low on free space in ${meta.name}. Clear space soon or switch to another storage provider.`,
        recommendedAction: 'manage_storage',
        actionLabel: `Manage ${meta.shortName}`,
        retryable: true,
      };
    }
  }

  const rawManifest = await adapter.readText(MANIFEST_PATH);
  const there = readManifest(rawManifest);
  // What was known about another folder says nothing about this one. And an empty device that remembers notes lost
  // them some other way than by deleting each: it must get them back, not delete them everywhere.
  const emptied = !here.notes.length && !here.notebooks.length;
  const base: CloudBase | null = known && there?.storeId === known.storeId && !emptied ? known : null;
  const storeId = there?.storeId ?? crypto.randomUUID();
  const next: CloudManifestRecord = {
    manifestVersion: 1,
    workspaceId: workspace.userId,
    storeId,
    updatedAt: new Date().toISOString(),
    notebooks: {},
    notes: {},
    assets: { ...there?.assets },
    edited: {},
    deleted: { ...there?.deleted },
  };
  const settled: CloudBase = { storeId, notebooks: {}, notes: {}, assets: {}, schedules: null };
  const changes: CloudChange[] = [];
  const conflicts: RecoverableRecordConflict[] = [];
  const uploads: Array<{ path: string; text: string }> = [];
  const removals: string[] = [];
  const pulledNotes: NoteRecord[] = [];

  for (const kind of ['notebooks', 'notes'] as const) {
    const entityType = kind === 'notes' ? 'note' : 'notebook';
    const records: Map<string, NotebookRecord | NoteRecord> = kind === 'notes' ? notes : notebooks;
    const schema = kind === 'notes' ? noteRecordSchema : notebookRecordSchema;
    const theirs = there?.[kind] ?? {};
    const send = (id: string, record: NotebookRecord | NoteRecord) => {
      const text = canonicalJsonStringify(record);
      uploads.push({ path: `undone/${kind}/${id}.json`, text });
      next[kind][id] = settled[kind][id] = computeSha256(text);
      next.edited![id] = record.updatedAt ?? '';
      delete next.deleted![id];
    };
    const agree = (id: string, hash: string, record: { updatedAt?: string }) => {
      next[kind][id] = settled[kind][id] = hash;
      next.edited![id] = record.updatedAt ?? '';
      delete next.deleted![id];
    };
    /** Leaves both sides and what was known as they are, for a later round. */
    const wait = (id: string) => {
      if (theirs[id]) {
        next[kind][id] = theirs[id];
        if (there?.edited?.[id]) next.edited![id] = there.edited[id];
      }
      if (base?.[kind][id]) settled[kind][id] = base[kind][id];
      result.unsettled = true;
    };

    for (const id of new Set([...Object.keys(mine[kind]), ...Object.keys(theirs)])) {
      const local = records.get(id);
      const L = mine[kind][id] as string | undefined;
      const R = theirs[id] as string | undefined;
      const B = base?.[kind][id];
      if (L && L === R) {
        agree(id, L, local!);
        continue;
      }
      if (local && !R) {
        if (there?.deleted?.[id] && L === B) changes.push({ entityType, id, was: L!, record: null });
        else send(id, local);
        continue;
      }
      if (!local && B && R === B) {
        removals.push(`undone/${kind}/${id}.json`);
        next.deleted![id] = next.updatedAt;
        continue;
      }
      if (local && B && R === B) {
        send(id, local);
        continue;
      }

      // Changed there: read it. A file that does not match the list yet is still on its way (Syncthing, iCloud).
      const text = await adapter.readText(`undone/${kind}/${id}.json`);
      const hash = text === null ? null : computeSha256(text);
      if (hash && hash === L) {
        if ((there?.edited?.[id] ?? '') > (local!.updatedAt ?? '')) wait(id);
        else agree(id, L, local!); // The list was behind, the file is right.
        continue;
      }
      let remote: NotebookRecord | NoteRecord | null = null;
      try {
        if (text !== null && hash === R && schema.safeParse(JSON.parse(text)).success) remote = JSON.parse(text);
      } catch {
        // Not readable: waits below.
      }
      if (!remote) {
        wait(id);
        continue;
      }
      const take = (record: NotebookRecord | NoteRecord) => {
        changes.push({ entityType, id, was: L ?? null, record });
        if (kind === 'notes') pulledNotes.push(record as NoteRecord);
      };
      if (!local || L === B) {
        take(remote);
        agree(id, R!, remote);
        continue;
      }

      // Changed on both sides.
      const merged = kind === 'notes' ? mergeNotes(local as NoteRecord, remote as NoteRecord) : null;
      const newer = (remote.updatedAt ?? '') > (local.updatedAt ?? '');
      if (merged) {
        take(merged);
        send(id, merged);
      } else if (kind === 'notebooks' && newer) {
        take(remote);
        agree(id, R!, remote);
      } else {
        // Without a common past, an older copy there is only out of date.
        if (kind === 'notes' && (B || newer)) {
          conflicts.push({
            id: `race-${computeSha256(`${id}:${B ?? null}:${L}:${R}`)}`,
            recoveredAutomatically: true,
            entityType: 'note',
            entityId: id,
            baseCommitSha: null,
            remoteCommitSha: null,
            baseHash: B ?? null,
            localHash: L!,
            remoteHash: R!,
            localVersion: local,
            remoteVersion: remote,
            detectedAt: next.updatedAt,
          });
        }
        send(id, local);
      }
    }
  }

  const needed = pulledNotes.map((note) => JSON.stringify(note)).join('\n');
  for (const [id, remote] of Object.entries(there?.assets ?? {})) {
    // A picture that was known and is gone here was cleared away, unless a note that just came uses it.
    if (assets.has(id) || (base?.assets[id] && !needed.includes(id))) continue;
    const bytes = await adapter.readBytes(`undone/assets/${remote.sha256}`);
    const record: AssetRecord | null = bytes && {
      id, hash: remote.sha256, mimeType: remote.mimeType, byteLength: bytes.byteLength, base64Data: bytesToBase64(bytes),
    };
    if (!record || record.byteLength !== remote.byteLength || !assetRecordSchema.safeParse(record).success) {
      result.unsettled = true;
      continue;
    }
    changes.unshift({ entityType: 'asset', id, was: null, record });
    settled.assets[id] = remote.sha256;
  }

  const theirSchedules = there?.schedulesHash ?? null;
  let schedules = here.schedules;
  if (theirSchedules && theirSchedules !== mySchedules && theirSchedules !== base?.schedules) {
    const text = await adapter.readText(SCHEDULES_PATH);
    let remote: ScheduleTaskRecord[] | null = null;
    try {
      if (text && computeSha256(text) === theirSchedules && scheduleTaskRecordSchema.array().safeParse(JSON.parse(text)).success) remote = JSON.parse(text);
    } catch {
      // Waits below.
    }
    if (remote) {
      const byId = new Map(here.schedules.map((task) => [task.id, task]));
      const untouched = base && mySchedules === base.schedules;
      for (const task of remote) {
        const local = byId.get(task.id);
        if (local && (!untouched || hashOf(local) === hashOf(task))) continue;
        changes.push({ entityType: 'schedule', id: task.id, was: local ? hashOf(local) : null, record: task });
        byId.set(task.id, task);
      }
      const remoteIds = new Set(remote.map((task) => task.id));
      if (untouched) {
        for (const local of here.schedules) {
          if (remoteIds.has(local.id)) continue;
          changes.push({ entityType: 'schedule', id: local.id, was: hashOf(local), record: null });
          byId.delete(local.id);
        }
      }
      schedules = [...byId.values()];
    } else {
      result.unsettled = true;
      schedules = [];
      next.schedulesHash = theirSchedules;
      settled.schedules = base?.schedules ?? null;
    }
  }
  if (!next.schedulesHash) {
    const text = canonicalJsonStringify(sorted(schedules));
    const hash = computeSha256(text);
    settled.schedules = schedules.length ? hash : null;
    if (schedules.length || theirSchedules) {
      next.schedulesHash = hash;
      if (hash !== theirSchedules) uploads.push({ path: SCHEDULES_PATH, text });
    }
  }

  if (changes.length || conflicts.length) {
    const refused = await workspace.exclusively(() => repo.applyCloudChanges(changes, conflicts));
    if (refused.size) {
      // Edited while this ran: compare afresh instead of guessing.
      throw new Overtaken();
    }
    result.downloadedCount = changes.filter((change) => change.record).length;
    result.deletedCount = changes.length - result.downloadedCount;
  }

  for (const { path, text } of uploads) await adapter.writeText(path, text, 'application/json');
  result.uploadedCount = uploads.length;
  for (const asset of assets.values()) {
    if (meta.maxSingleFileBytes && asset.byteLength > meta.maxSingleFileBytes) {
      throw new CloudSyncError(
        classifyCloudError({
          provider: adapter.provider,
          status: 413,
          rawMessage: `${asset.id} (${asset.byteLength} bytes) exceeds ${meta.maxSingleFileLabel}`,
        }),
      );
    }
    settled.assets[asset.id] = asset.hash;
    if (there?.assets?.[asset.id]?.sha256 === asset.hash) continue;
    next.assets[asset.id] = { sha256: asset.hash, mimeType: asset.mimeType, byteLength: asset.byteLength };
    await adapter.writeBytes(`undone/assets/${asset.hash}`, base64ToBytes(asset.base64Data), asset.mimeType);
    result.uploadedCount++;
  }

  const gone = Object.entries(next.deleted!).sort(([, a], [, b]) => (a < b ? 1 : -1)).slice(0, DELETED_KEPT);
  next.deleted = Object.fromEntries(gone);
  const unchanged = there && canonicalJsonStringify({ ...next, updatedAt: '', workspaceId: '' }) ===
    canonicalJsonStringify({ ...there, deleted: there.deleted ?? {}, updatedAt: '', workspaceId: '' });
  if (!unchanged) {
    if ((await adapter.readText(MANIFEST_PATH)) !== rawManifest) throw new Overtaken();
    await adapter.writeText(MANIFEST_PATH, canonicalJsonStringify(next), 'application/json');
    for (const path of removals) await adapter.deleteFile(path);
    result.deletedCount += removals.length;
  }
  await repo.setCloudBase(adapter.provider, settled);
  return { ...result, syncedAt: next.updatedAt };
}
