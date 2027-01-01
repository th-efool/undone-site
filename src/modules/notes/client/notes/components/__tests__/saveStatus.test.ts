import { expect, it } from 'vitest';
import type { CloudSave } from '@/src/modules/notes/client/personal-workspace/cloud/cloudSaves';
import type { SyncSummary } from '@/src/modules/notes/shared/personal-workspace/contracts';
import { gitHubWords, saveWords } from '../saveStatus';

const save = (more: Partial<CloudSave> = {}): CloudSave => ({ id: 'google_drive', name: 'Google Drive', phase: 'saved', savedAt: null, ...more });
const blocked = (id: CloudSave['id'], code: string) => save({ id, name: 'Notes', phase: 'blocked', error: { code, title: 'Full', message: 'No space' } as CloudSave['error'] });

it.each<['saving' | 'saved' | 'error', boolean, CloudSave[], string]>([
  ['saving', true, [], 'Saving…'],
  ['saved', true, [], 'Saved'],
  ['saved', false, [], 'Saved'],
  ['error', true, [save()], 'Not saved'],
  ['saving', true, [save({ unsynced: true })], 'Saving…'],
  ['saved', true, [save({ unsynced: true })], 'Unsynced'],
  ['saved', true, [save({ unsynced: true, phase: 'saving' })], 'Syncing…'],
  ['saved', false, [save({ unsynced: true, phase: 'saving' })], 'Unsynced'],
  ['saved', true, [save({ phase: 'retrying' })], 'Unsynced'],
  ['saved', true, [save()], 'Synced'],
  ['saved', true, [save(), save({ id: 'box', unsynced: true })], 'Unsynced'],
  ['saved', true, [blocked('local_folder', 'auth_revoked')], 'Allow “Notes”'],
  ['saved', true, [blocked('box', 'quota')], 'Full'],
])('%s, online %s, %j: %s', (local, online, saves, words) => {
  expect(saveWords(local, online, saves).words).toBe(words);
});

it.each([['synced', 0, 'Synced'], ['synced', 2, 'Unsynced'], ['queued', 1, 'Unsynced'], ['syncing', 1, 'Syncing…'], ['conflict', 0, 'Two versions'], ['error', 0, 'Unsynced']] as const)('GitHub %s with %i waiting: %s', (status, pendingMutations, words) => {
  expect(gitHubWords('saved', { status, pendingMutations, lastSyncedAt: null, conflictCount: 0 } as SyncSummary)).toBe(words);
});
