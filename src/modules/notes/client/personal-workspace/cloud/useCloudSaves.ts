import { useEffect, useSyncExternalStore } from 'react';
import { createCloudAdapter } from './index';
import { CloudSaves, type CloudSave } from './cloudSaves';
import { getLocalWorkspace } from '../local/facade';

const open = new Map<string, CloudSaves>();

export function cloudSavesOf(userId?: string | null): CloudSaves {
  const id = userId || 'local-user';
  let saves = open.get(id);
  if (!saves) open.set(id, (saves = new CloudSaves(getLocalWorkspace(id), Boolean(userId), (provider) => createCloudAdapter(provider))));
  return saves;
}

const NONE: CloudSave[] = [];

/** Keeps connected folders and clouds up to date while mounted, and says how they are doing. */
export function useCloudSaves(userId?: string | null): CloudSave[] {
  const saves = cloudSavesOf(userId);
  useEffect(() => saves.start(), [saves]);
  return useSyncExternalStore(saves.subscribe, saves.snapshot, () => NONE);
}
