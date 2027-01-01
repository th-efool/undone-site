import {
  CLOUD_PROVIDER_REGISTRY,
  SYNC_PACE,
  classifyCloudError,
  type CloudProviderId,
  type CloudStorageQuota,
  type CloudSyncErrorInfo,
  type SyncPace,
} from '@/src/modules/notes/shared/personal-workspace/cloudProviders';
import type { LocalWorkspace } from '../local/facade';
import { acquireSyncLeadership } from '../sync/leader';
import { paced } from '../sync/paced';
import { syncWorkspaceWithCloud, type CloudSyncRunResult } from './cloudSyncRunner';
import { LocalFolderAdapter, loadLocalFolderHandle, supportsLocalFolderSync } from './localFolderAdapter';
import type { CloudStorageAdapter } from './types';

/** How one connected folder or cloud is doing. */
export interface CloudSave {
  id: CloudProviderId;
  name: string;
  phase: 'saving' | 'saved' | 'retrying' | 'blocked';
  savedAt: string | null;
  /** Something here has not reached it yet. */
  unsynced?: boolean;
  error?: CloudSyncErrorInfo;
  warning?: CloudSyncErrorInfo;
  quota?: CloudStorageQuota;
}

const SPACE_EVERY = 30 * 60_000;
const BACKUP_EVERY = 10 * 60_000;
const LONGEST_WAIT = 15 * 60_000;

/** Keeps one store up to date by itself, at the pace that store can take. */
export class Keeper {
  state: CloudSave;
  private round: ReturnType<typeof paced>;
  private timer: ReturnType<typeof setInterval>;
  private failures = 0;
  private spaceAt = -Infinity;
  private lookAt = -Infinity;
  private backupAt = Date.now();
  /** Look at the store too, not only at what changed here. */
  private look = true;
  /** Changed since the last round began. */
  private dirty = false;

  constructor(
    private workspace: LocalWorkspace,
    private adapter: CloudStorageAdapter,
    name: string,
    private tell: () => void,
    private pace: SyncPace = SYNC_PACE[adapter.provider],
  ) {
    this.state = { id: adapter.provider, name, phase: 'saving', savedAt: null };
    this.round = paced(pace, () => this.save());
    this.timer = setInterval(this.glance, pace.look);
  }

  private set(next: Partial<CloudSave>) {
    this.state = { ...this.state, ...next };
    this.tell();
  }

  changed = () => {
    this.dirty = true;
    if (!this.state.unsynced) this.set({ unsynced: true });
    if (this.state.phase !== 'blocked') this.round.changed();
  };

  /** Looks for changes made elsewhere, if the page is in view and it was not done just now. */
  glance = () => {
    if (document.visibilityState !== 'visible' || navigator.onLine === false) return;
    if (this.state.phase === 'blocked' || Date.now() - this.lookAt < this.pace.look * 0.9) return;
    this.look = true;
    // An edit that waits for its turn takes the look along.
    if (!this.round.waiting()) void this.round.now();
  };

  /** The person did something that may have solved it, or presses the button. */
  again = () => {
    this.failures = 0;
    this.spaceAt = -Infinity;
    this.look = true;
    this.round.release();
    if (this.state.phase === 'blocked') this.set({ phase: 'saving', error: undefined });
    return this.round.now();
  };

  leaving = () => {
    if (this.round.waiting() && this.state.phase !== 'blocked') void this.round.now();
  };

  private async save() {
    if (this.state.phase === 'blocked') return;
    if (navigator.onLine === false) return;
    const look = this.look;
    this.look = false;
    this.dirty = false;
    const checkSpace = look && Date.now() - this.spaceAt > SPACE_EVERY;
    // A look that finds nothing is not worth a moving icon.
    const showing = setTimeout(() => this.set({ phase: 'saving' }), 400);
    let result: CloudSyncRunResult;
    try {
      result = await syncWorkspaceWithCloud(this.workspace, this.adapter, { ifChanged: !look, checkSpace });
    } finally {
      clearTimeout(showing);
    }
    if (look) this.lookAt = Date.now();
    if (!result.ok) return this.failed(result.error ?? classifyCloudError({ provider: this.adapter.provider }));
    this.failures = 0;
    if (checkSpace) this.spaceAt = Date.now();
    this.set({
      phase: 'saved',
      unsynced: this.dirty,
      savedAt: result.skipped ? this.state.savedAt ?? new Date().toISOString() : new Date().toISOString(),
      error: undefined,
      ...(checkSpace && { quota: result.quota, warning: result.warning }),
    });
    if (this.adapter.provider === 'local_folder' && !result.skipped && Date.now() - this.backupAt > BACKUP_EVERY) {
      this.backupAt = Date.now();
      await writeBackup(this.workspace, this.adapter).catch(() => undefined);
    }
  }

  private failed(error: CloudSyncErrorInfo) {
    this.look = true;
    if (!error.retryable) return this.set({ phase: 'blocked', error });
    this.failures++;
    const wait = Math.min(LONGEST_WAIT, Math.max(this.pace.gap, 2_000) * 2 ** Math.min(this.failures, 10));
    // What the service asked for counts first; the rest is spread so that devices do not come back together.
    this.round.hold(Math.max((error.retryAfterSeconds ?? 0) * 1000 + 500, wait * (0.5 + Math.random() / 2)));
    this.set({ phase: 'retrying', error });
  }

  stop() {
    clearInterval(this.timer);
    this.round.stop();
  }
}

/** The one file a person can open without Undone's own folders. */
export async function writeBackup(workspace: LocalWorkspace, folder: CloudStorageAdapter): Promise<void> {
  const blob = await workspace.exportRecoveryBundle();
  await folder.writeBytes('undone-notes-backup.json', new Uint8Array(await blob.arrayBuffer()), 'application/json');
}

type Connect = (id: Exclude<CloudProviderId, 'local_folder'>) => CloudStorageAdapter;

/** Keeps every folder and cloud a person connected up to date, for as long as a page is open. One tab does the work. */
export class CloudSaves {
  private keepers = new Map<string, Keeper>();
  private listeners = new Set<() => void>();
  private stops: Array<() => void> = [];
  private channel: BroadcastChannel | null = null;
  private leads = false;
  private users = 0;
  private finding = Promise.resolve();
  /** Kept the same object until something changes, for React. */
  states: CloudSave[] = [];

  constructor(private workspace: LocalWorkspace, private signedIn: boolean, private connect: Connect) {}

  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => void this.listeners.delete(listener);
  };
  snapshot = () => this.states;

  start(): () => void {
    if (this.users++ === 0) this.open();
    let open = true;
    return () => {
      if (open && --this.users === 0) this.close();
      open = false;
    };
  }

  private open() {
    if (typeof BroadcastChannel !== 'undefined') {
      this.channel = new BroadcastChannel(`notes-saves:${this.workspace.userId}`);
      this.channel.onmessage = ({ data }) => {
        if (this.leads) {
          if (data === 'refresh') void this.find();
          if (data === 'hello') this.channel?.postMessage(this.states);
        } else if (Array.isArray(data)) this.show(data as CloudSave[]);
      };
      this.channel.postMessage('hello');
    }
    const each = (act: (keeper: Keeper) => void) => () => this.keepers.forEach(act);
    this.stops.push(acquireSyncLeadership(this.workspace.userId, () => {
      if (!this.users) return;
      this.leads = true;
      const changed = each((keeper) => keeper.changed());
      const back = () => {
        if (document.visibilityState === 'visible') this.keepers.forEach((keeper) => keeper.glance());
        else this.keepers.forEach((keeper) => keeper.leaving());
      };
      const online = each((keeper) => void (keeper.state.phase !== 'blocked' && keeper.again()));
      // A folder's permission can come back without us: Chrome asks for all of them at once.
      const focus = () => {
        back();
        if (this.keepers.get('local_folder')?.state.phase === 'blocked') void this.find();
      };
      this.stops.push(this.workspace.subscribe(changed), this.workspace.onExternalChange(changed));
      document.addEventListener('visibilitychange', back);
      window.addEventListener('focus', focus);
      window.addEventListener('online', online);
      this.stops.push(() => {
        document.removeEventListener('visibilitychange', back);
        window.removeEventListener('focus', focus);
        window.removeEventListener('online', online);
      });
      void this.find();
    }, 'notes-cloud-saves'));
  }

  private close() {
    this.stops.splice(0).forEach((stop) => stop());
    this.keepers.forEach((keeper) => keeper.stop());
    this.keepers.clear();
    this.channel?.close();
    this.channel = null;
    this.leads = false;
    this.show([]);
  }

  /** Something was connected, disconnected or allowed again. */
  refresh = (): void => {
    if (this.leads) void this.find();
    else this.channel?.postMessage('refresh');
  };

  private find(): Promise<void> {
    this.finding = this.finding.then(() => this.look()).catch(() => undefined);
    return this.finding;
  }

  private async look() {
    if (!this.workspace.isReady()) await this.workspace.open({ userId: this.workspace.userId });
    const wanted = new Map<CloudProviderId, { name: string; make: () => CloudStorageAdapter }>();
    if (supportsLocalFolderSync()) {
      const handle = await loadLocalFolderHandle(this.workspace.userId);
      if (handle) wanted.set('local_folder', { name: handle.name, make: () => new LocalFolderAdapter(handle) });
    }
    let asked = false;
    if (this.signedIn) {
      const answer = await fetch('/api/personal-workspace/cloud/status').then((r) => (r.ok ? r.json() : null)).catch(() => null) as
        { providers?: Array<{ id: Exclude<CloudProviderId, 'local_folder'>; connected: boolean }> } | null;
      asked = Boolean(answer?.providers);
      for (const { id, connected } of answer?.providers ?? []) {
        if (connected) wanted.set(id, { name: CLOUD_PROVIDER_REGISTRY[id].name, make: () => this.connect(id) });
      }
    }
    if (!this.users || !this.leads) return;
    for (const [id, keeper] of this.keepers) {
      // No answer from the server is not a disconnect.
      if (wanted.has(id as CloudProviderId) || (id !== 'local_folder' && !asked && this.signedIn)) continue;
      keeper.stop();
      this.keepers.delete(id);
    }
    for (const [id, { name, make }] of wanted) {
      const old = this.keepers.get(id);
      if (old && old.state.name === name && id !== 'local_folder') {
        void old.again();
        continue;
      }
      old?.stop(); // Another folder may have the same name.
      const keeper = new Keeper(this.workspace, make(), name, () => this.publish());
      if (old) keeper.state = { ...keeper.state, savedAt: old.state.name === name ? old.state.savedAt : null };
      this.keepers.set(id, keeper);
      void keeper.again();
    }
    this.publish();
  }

  private publish() {
    const states = [...this.keepers.values()].map((keeper) => keeper.state);
    this.show(states);
    this.channel?.postMessage(states);
  }

  private show(states: CloudSave[]) {
    this.states = states;
    this.listeners.forEach((listener) => listener());
  }
}
