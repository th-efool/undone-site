import type { CloudProviderId } from '@/src/modules/notes/shared/personal-workspace/cloudProviders';
import type { CloudStorageAdapter } from './types';
import { GoogleDriveAdapter } from './googleDriveAdapter';
import { OneDriveAdapter } from './oneDriveAdapter';
import { DropboxAdapter } from './dropboxAdapter';
import { BoxAdapter } from './boxAdapter';

export * from './types';
export * from './googleDriveAdapter';
export * from './oneDriveAdapter';
export * from './dropboxAdapter';
export * from './boxAdapter';
export * from './localFolderAdapter';
export * from './cloudSyncRunner';
export * from './cloudSaves';
export * from './connect-cloud-popup';

export function createCloudAdapter(
  provider: Exclude<CloudProviderId, 'local_folder'>,
  options: { baseUrl?: string; fetchFn?: typeof fetch } = {},
): CloudStorageAdapter {
  switch (provider) {
    case 'google_drive':
      return new GoogleDriveAdapter(options);
    case 'onedrive':
      return new OneDriveAdapter(options);
    case 'dropbox':
      return new DropboxAdapter(options);
    case 'box':
      return new BoxAdapter(options);
  }
}
