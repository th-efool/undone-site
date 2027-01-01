import type { CloudSave } from '@/src/modules/notes/client/personal-workspace/cloud/cloudSaves';
import type { SyncSummary } from '@/src/modules/notes/shared/personal-workspace/contracts';
import type { NotesSyncStatus } from '../hooks/useNotes';

export interface SaveWords {
  state: 'saving' | 'saved' | 'unsynced' | 'syncing' | 'synced' | 'asks' | 'problem';
  words: string;
  title: string;
}

/** What the top bar says about the last change: first this device, then the folder and clouds it also goes to. */
export function saveWords(local: NotesSyncStatus, online: boolean, saves: readonly CloudSave[]): SaveWords {
  if (local === 'error') return { state: 'problem', words: 'Not saved', title: 'This device could not save your last change. Keep this tab open' };
  const stuck = saves.find((save) => save.phase === 'blocked');
  if (stuck?.id === 'local_folder' && stuck.error?.code === 'auth_revoked') return { state: 'asks', words: `Allow “${stuck.name}”`, title: 'The browser asks once more before Undone may save in this folder' };
  if (stuck) return { state: 'problem', words: stuck.error?.title ?? 'Needs attention', title: stuck.error?.message ?? '' };
  if (local === 'saving') return { state: 'saving', words: 'Saving…', title: 'Saving on this device' };
  const places = saves.map((save) => save.name).join(', ');
  if (!places) return { state: 'saved', words: 'Saved', title: 'Saved on this device only. Press to also keep your notes in a folder or cloud' };
  const away = !online && saves.some((save) => save.id !== 'local_folder');
  if (saves.some((save) => save.phase === 'retrying' || (save.unsynced && (away || save.phase !== 'saving')))) {
    return { state: 'unsynced', words: 'Unsynced', title: `Saved on this device. Goes to ${places} ${away ? 'when you’re back online' : 'by itself in a moment'}` };
  }
  if (saves.some((save) => save.phase === 'saving')) return { state: 'syncing', words: 'Syncing…', title: `Saving to ${places}` };
  return { state: 'synced', words: 'Synced', title: `Saved on this device and in ${places}` };
}

/** The same for GitHub, whose sync keeps its own account of what waits. */
export function gitHubWords(local: NotesSyncStatus, { status, pendingMutations }: SyncSummary): string {
  if (local === 'error') return 'Not saved';
  if (status === 'conflict') return 'Two versions';
  if (status === 'reconnect_required') return 'Reconnect';
  if (local === 'saving' || status === 'saving_locally') return 'Saving…';
  if (status === 'syncing' || status === 'reconnecting') return 'Syncing…';
  return pendingMutations > 0 || status === 'queued' || status === 'error' ? 'Unsynced' : 'Synced';
}
