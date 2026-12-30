'use client';

import { useFailureToast } from '@/src/client/hooks/useFailureToast';
import { describeConnectError, openGitHubConnectPopup } from '../github/connect-popup';
import {
  CLOUD_PROVIDER_REGISTRY,
  formatBytes,
  type CloudProviderId,
  type CloudStorageQuota,
  type CloudSyncErrorInfo,
} from '@/src/modules/notes/shared/personal-workspace/cloudProviders';
import {
  clearLocalFolderHandle,
  createCloudAdapter,
  loadLocalFolderHandle,
  LocalFolderAdapter,
  openCloudConnectPopup,
  pickAndSaveLocalFolder,
  supportsLocalFolderSync,
  syncWorkspaceWithCloud,
} from '../cloud';
import React, { useState, useEffect, useCallback } from 'react';
import Link from 'next/link';
import {
  Lock,
  Loader2,
  X,
  ExternalLink,
  RefreshCw,
  Download,
  FolderOpen,
  HardDrive,
  ShieldCheck,
  Settings,
  AlertTriangle,
  Cloud,
  Unlink,
  Info,
} from 'lucide-react';

export interface CloudProviderStatusItem {
  id: Exclude<CloudProviderId, 'local_folder'>;
  slug: string;
  name: string;
  freeSpaceLabel: string;
  configured: boolean;
  connected: boolean;
  accountLabel: string | null;
  connectedAt: string | null;
  needsAuth?: boolean;
}

export interface ConnectGitHubModalProps {
  isOpen: boolean;
  onClose: () => void;
  onConnected?: (info: { repoFullName: string; defaultBranch?: string }) => void;
  onDisconnected?: () => void;
  initialRepo?: string;
  isConnected?: boolean;
  baseUrl?: string;
  fetchFn?: typeof fetch;
  onSyncNow?: () => Promise<void> | void;
  onExportBackup?: () => Promise<void> | void;
  /** Connects in place of this window's own way, for a host that follows it up. */
  onConnect?: () => void;
  isSyncing?: boolean;
  lastSyncedAt?: number | string | null;
  manageUrl?: string | null;
  installationId?: string | null;
  authType?: 'github_app' | 'pat' | 'oauth';
  userId?: string | null;
  onCheckAccess?: () => Promise<void> | void;
  onCloudAlert?: (alert: CloudSyncErrorInfo | null) => void;
}

/**
 * Custom SVG GitHub mark conforming to brand guidelines.
 */
export function Github({ className = 'w-5 h-5' }: { className?: string }) {
  return (
    <svg
      role="img"
      viewBox="0 0 24 24"
      fill="currentColor"
      className={className}
      data-testid="icon-github"
      aria-hidden="true"
    >
      <path d="M12 0C5.37 0 0 5.37 0 12c0 5.31 3.435 9.795 8.205 11.385.6.105.825-.255.825-.57 0-.285-.015-1.23-.015-2.235-3.015.555-3.795-.735-4.035-1.41-.135-.345-.72-1.41-1.23-1.695-.42-.225-1.02-.78-.015-.795.945-.015 1.62.87 1.845 1.23 1.08 1.815 2.805 1.305 3.495.99.105-.78.42-1.305.765-1.605-2.67-.3-5.46-1.335-5.46-5.925 0-1.305.465-2.385 1.23-3.225-.12-.3-.54-1.53.12-3.18 0 0 1.005-.315 3.3 1.23.96-.27 1.98-.405 3-.405s2.04.135 3 .405c2.295-1.56 3.3-1.23 3.3-1.23.66 1.65.24 2.88.12 3.18.765.84 1.23 1.905 1.23 3.225 0 4.605-2.805 5.625-5.475 5.925.435.375.81 1.095.81 2.22 0 1.605-.015 2.895-.015 3.3 0 .315.225.69.825.57A12.02 12.02 0 0024 12c0-6.63-5.37-12-12-12z" />
    </svg>
  );
}

export const GithubIcon = Github;

const DEFAULT_CLOUD_ITEMS: CloudProviderStatusItem[] = [
  { id: 'google_drive', slug: 'google-drive', name: 'Google Drive', freeSpaceLabel: '15 GB free', configured: false, connected: false, accountLabel: null, connectedAt: null },
  { id: 'onedrive', slug: 'onedrive', name: 'Microsoft OneDrive', freeSpaceLabel: '5 GB free', configured: false, connected: false, accountLabel: null, connectedAt: null },
  { id: 'dropbox', slug: 'dropbox', name: 'Dropbox', freeSpaceLabel: '2 GB free', configured: false, connected: false, accountLabel: null, connectedAt: null },
  { id: 'box', slug: 'box', name: 'Box', freeSpaceLabel: '10 GB free', configured: false, connected: false, accountLabel: null, connectedAt: null },
];

export function ConnectGitHubModal({
  isOpen,
  onClose,
  onConnected,
  onDisconnected,
  initialRepo = '',
  isConnected = false,
  baseUrl = '',
  fetchFn,
  onSyncNow,
  onExportBackup,
  onConnect,
  isSyncing = false,
  lastSyncedAt,
  manageUrl,
  installationId,
  authType,
  userId,
  onCheckAccess,
  onCloudAlert,
}: ConnectGitHubModalProps) {
  const [repoFullName, setRepoFullName] = useState(initialRepo);
  const [isLoading, setIsLoading] = useState(false);
  const [isOAuthLoading, setIsOAuthLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useFailureToast(error, 'Could not complete the repository connection. Your notes remain on this device.', 'NotesConnection');
  const [connected, setConnected] = useState(isConnected);
  const [connectedRepo, setConnectedRepo] = useState<string | null>(
    isConnected ? initialRepo || null : null,
  );
  const [isConfirmingDisconnect, setIsConfirmingDisconnect] = useState(false);
  const [isCheckingAccess, setIsCheckingAccess] = useState(false);

  // Zero-cost BYOS cloud providers & persistent local folder sync
  const [cloudItems, setCloudItems] = useState<CloudProviderStatusItem[]>(DEFAULT_CLOUD_ITEMS);
  const [cloudBusy, setCloudBusy] = useState<string | null>(null);
  const [cloudQuotas, setCloudQuotas] = useState<Record<string, CloudStorageQuota>>({});
  const [cloudLastSync, setCloudLastSync] = useState<Record<string, string>>({});
  const [cloudNote, setCloudNote] = useState<string | null>(null);
  const [cloudAlert, setCloudAlert] = useState<CloudSyncErrorInfo | null>(null);
  const [showEnvHintFor, setShowEnvHintFor] = useState<string | null>(null);

  const [localFolderName, setLocalFolderName] = useState<string | null>(null);
  const [localFolderBusy, setLocalFolderBusy] = useState(false);
  const [localFolderNote, setLocalFolderNote] = useState<string | null>(null);
  const canPickFolder = supportsLocalFolderSync();

  const reportAlert = useCallback(
    (alert: CloudSyncErrorInfo | null) => {
      setCloudAlert(alert);
      onCloudAlert?.(alert);
    },
    [onCloudAlert],
  );

  const effectiveManageUrl =
    manageUrl ||
    (installationId ? `https://github.com/settings/installations/${installationId}` : null);

  const [prevProps, setPrevProps] = useState({ initialRepo, isConnected });
  if (prevProps.initialRepo !== initialRepo || prevProps.isConnected !== isConnected) {
    setPrevProps({ initialRepo, isConnected });
    setRepoFullName(initialRepo);
    setConnected(isConnected);
    setConnectedRepo(isConnected && initialRepo ? initialRepo : null);
  }

  const effectiveFetch = fetchFn ?? ((...args) => globalThis.fetch(...args));

  const refreshCloudStatus = useCallback(async () => {
    try {
      const res = await globalThis.fetch(`${baseUrl}/api/personal-workspace/cloud/status`);
      if (!res.ok) return;
      const data = (await res.json()) as { providers?: CloudProviderStatusItem[] };
      if (Array.isArray(data.providers) && data.providers.length > 0) {
        setCloudItems(data.providers);
      }
    } catch {
      // Offline — keep defaults quietly
    }
  }, [baseUrl]);

  useEffect(() => {
    if (!isOpen) return;
    void refreshCloudStatus();
    if (canPickFolder) {
      void loadLocalFolderHandle(userId || 'local-user').then((h) => {
        setLocalFolderName(h?.name ?? null);
      });
    }
  }, [isOpen, refreshCloudStatus, canPickFolder, userId]);

  const handleCloudConnect = (item: CloudProviderStatusItem) => {
    setCloudBusy(item.id);
    setCloudNote(null);
    reportAlert(null);

    openCloudConnectPopup(`${baseUrl}/api/personal-workspace/cloud/${item.slug}/connect`, {
      providerName: item.name,
      onSuccess: (msg) => {
        setCloudBusy(null);
        setCloudNote(`Connected ${item.name}${msg.accountLabel ? ` (${msg.accountLabel})` : ''}.`);
        void refreshCloudStatus();
      },
      onError: (msg) => {
        setCloudBusy(null);
        setCloudNote(null);
        reportAlert({
          code:
            msg.error === 'account_closed_or_suspended'
              ? 'account_closed_or_suspended'
              : msg.error === 'provider_not_configured'
                ? 'provider_not_configured'
                : 'auth_revoked',
          provider: item.id,
          severity: msg.error === 'provider_not_configured' ? 'info' : 'critical',
          title: `Could not connect ${item.name}`,
          message: msg.message,
          recommendedAction: msg.error === 'provider_not_configured' ? 'switch_provider' : 'reconnect',
          actionLabel: msg.error === 'provider_not_configured' ? 'Choose another' : 'Try again',
          retryable: true,
        });
      },
      onClosedWithoutResult: () => {
        setCloudBusy(null);
        void refreshCloudStatus();
      },
    });
  };

  const handleCloudSync = async (item: CloudProviderStatusItem) => {
    setCloudBusy(item.id);
    setCloudNote(null);
    reportAlert(null);
    try {
      const { getLocalWorkspace } = await import('../local/facade');
      const ws = getLocalWorkspace(userId || 'local-user');
      if (!ws.isReady()) await ws.open({ userId: userId || 'local-user' });
      const adapter = createCloudAdapter(item.id, { baseUrl, fetchFn: effectiveFetch });
      const result = await syncWorkspaceWithCloud(ws, adapter);
      if (result.quota) {
        setCloudQuotas((prev) => ({ ...prev, [item.id]: result.quota! }));
      }
      if (!result.ok && result.error) {
        reportAlert(result.error);
        if (result.error.code === 'auth_revoked' || result.error.code === 'account_closed_or_suspended') {
          void refreshCloudStatus();
        }
        return;
      }
      if (result.warning) reportAlert(result.warning);
      setCloudLastSync((prev) => ({ ...prev, [item.id]: result.syncedAt || new Date().toISOString() }));
      setCloudNote(
        `Synced with ${item.name}: ${result.uploadedCount} uploaded, ${result.downloadedCount} pulled.`,
      );
    } finally {
      setCloudBusy(null);
    }
  };

  const handleCloudQuota = async (item: CloudProviderStatusItem) => {
    setCloudBusy(item.id);
    setCloudNote(null);
    try {
      const adapter = createCloudAdapter(item.id, { baseUrl, fetchFn: effectiveFetch });
      const quota = await adapter.checkQuota();
      setCloudQuotas((prev) => ({ ...prev, [item.id]: quota }));
      if (quota.status === 'full') {
        reportAlert({
          code: 'storage_full',
          provider: item.id,
          severity: 'critical',
          title: `${item.name} storage is full`,
          message: `You’ve used ${formatBytes(quota.usedBytes)} of ${formatBytes(quota.limitBytes)}. Free up space or download a backup.`,
          recommendedAction: 'manage_storage',
          actionLabel: `Free space on ${item.name}`,
          retryable: false,
        });
      }
    } catch (err) {
      const info = (err as { info?: CloudSyncErrorInfo })?.info;
      if (info) reportAlert(info);
    } finally {
      setCloudBusy(null);
    }
  };

  const handleCloudDisconnect = async (item: CloudProviderStatusItem) => {
    setCloudBusy(item.id);
    setCloudNote(null);
    try {
      const res = await effectiveFetch(`${baseUrl}/api/personal-workspace/cloud/${item.slug}/disconnect`, {
        method: 'POST',
      });
      if (res.ok) {
        setCloudNote(`Disconnected ${item.name}. Your notes remain safe on this device.`);
        setCloudQuotas((prev) => {
          const next = { ...prev };
          delete next[item.id];
          return next;
        });
        if (cloudAlert?.provider === item.id) reportAlert(null);
        void refreshCloudStatus();
      }
    } finally {
      setCloudBusy(null);
    }
  };

  const handlePickAndSyncFolder = async () => {
    setLocalFolderBusy(true);
    setLocalFolderNote(null);
    reportAlert(null);
    try {
      const activeId = userId || 'local-user';
      const adapter = await pickAndSaveLocalFolder(activeId);
      if (!adapter) return; // User cancelled picker
      setLocalFolderName(adapter.folderName);
      const { getLocalWorkspace } = await import('../local/facade');
      const ws = getLocalWorkspace(activeId);
      if (!ws.isReady()) await ws.open({ userId: activeId });
      const result = await syncWorkspaceWithCloud(ws, adapter);
      if (!result.ok && result.error) {
        reportAlert(result.error);
        return;
      }
      // Also write a portable single-file backup snapshot alongside the structured tree
      const blob = await ws.exportRecoveryBundle();
      await adapter.writeBytes('undone-notes-backup.json', new Uint8Array(await blob.arrayBuffer()));
      setCloudLastSync((prev) => ({ ...prev, local_folder: result.syncedAt || new Date().toISOString() }));
      setLocalFolderNote(
        `Synced “${adapter.folderName}” (${result.uploadedCount} updated, ${result.downloadedCount} pulled + backup JSON).`,
      );
    } catch (err) {
      const info = (err as { info?: CloudSyncErrorInfo })?.info;
      if (info) reportAlert(info);
      else setLocalFolderNote('Could not write to that folder — use Download a backup instead.');
    } finally {
      setLocalFolderBusy(false);
    }
  };

  const handleSyncExistingFolder = async (promptPermission = true) => {
    setLocalFolderBusy(true);
    setLocalFolderNote(null);
    reportAlert(null);
    try {
      const activeId = userId || 'local-user';
      const handle = await loadLocalFolderHandle(activeId);
      if (!handle) {
        await handlePickAndSyncFolder();
        return;
      }
      const adapter = new LocalFolderAdapter(handle);
      await adapter.ensurePermission(promptPermission);
      const { getLocalWorkspace } = await import('../local/facade');
      const ws = getLocalWorkspace(activeId);
      if (!ws.isReady()) await ws.open({ userId: activeId });
      const result = await syncWorkspaceWithCloud(ws, adapter);
      if (!result.ok && result.error) {
        reportAlert(result.error);
        return;
      }
      const blob = await ws.exportRecoveryBundle();
      await adapter.writeBytes('undone-notes-backup.json', new Uint8Array(await blob.arrayBuffer()));
      setCloudLastSync((prev) => ({ ...prev, local_folder: result.syncedAt || new Date().toISOString() }));
      setLocalFolderNote(
        `Synced “${adapter.folderName}” (${result.uploadedCount} updated, ${result.downloadedCount} pulled).`,
      );
    } catch (err) {
      const info = (err as { info?: CloudSyncErrorInfo })?.info;
      if (info) reportAlert(info);
      else setLocalFolderNote('Could not sync that folder — try picking it again.');
    } finally {
      setLocalFolderBusy(false);
    }
  };

  const handleUnlinkFolder = async () => {
    await clearLocalFolderHandle(userId || 'local-user');
    setLocalFolderName(null);
    setLocalFolderNote('Unlinked folder. Files already on your disk were not deleted.');
    if (cloudAlert?.provider === 'local_folder') reportAlert(null);
  };

  const handleOAuthConnect = () => {
    setIsOAuthLoading(true);
    setError(null);

    openGitHubConnectPopup(`${baseUrl}/api/personal-workspace/github/app/install`, {
      onSuccess: (message) => {
        const resolvedRepo = message.repoFullName || 'undone-notes';
        setConnected(true);
        setConnectedRepo(resolvedRepo);
        setIsOAuthLoading(false);
        setError(null);
        onConnected?.({
          repoFullName: resolvedRepo,
          defaultBranch: message.defaultBranch || 'main',
        });
      },
      onError: (message) => {
        setError(describeConnectError(message.error));
        setIsOAuthLoading(false);
      },
      onClosedWithoutResult: () => {
        setIsOAuthLoading(false);
      },
    });
  };

  // Handle escape key
  const handleKeyDown = useCallback(
    (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !isLoading) {
        onClose();
      }
    },
    [isLoading, onClose],
  );

  useEffect(() => {
    if (isOpen) {
      window.addEventListener('keydown', handleKeyDown);
      return () => window.removeEventListener('keydown', handleKeyDown);
    }
  }, [isOpen, handleKeyDown]);

  if (!isOpen) return null;

  const handleDisconnect = async () => {
    setIsLoading(true);
    setError(null);

    try {
      const url = `${baseUrl}/api/personal-workspace/github/disconnect`;
      const res = await effectiveFetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
      });

      const data = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        error?: string;
      };

      if (res.ok && data.ok !== false) {
        setConnected(false);
        setConnectedRepo(null);
        setError(null);
        onDisconnected?.();
      } else {
        setError(data.error || `Failed to disconnect (HTTP ${res.status})`);
      }
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Network error occurred while disconnecting repository',
      );
    } finally {
      setIsLoading(false);
    }
  };

  const renderAlertAction = (alert: CloudSyncErrorInfo) => {
    const meta = alert.provider === 'github' ? null : CLOUD_PROVIDER_REGISTRY[alert.provider];
    if (alert.recommendedAction === 'export_backup' && onExportBackup) {
      return (
        <button
          type="button"
          onClick={() => void onExportBackup()}
          className="px-2.5 py-1 rounded-full text-xs font-semibold bg-[#f5f1ea] text-[#08090c] hover:bg-white cursor-pointer"
        >
          {alert.actionLabel || 'Download backup'}
        </button>
      );
    }
    if (alert.recommendedAction === 'manage_storage' && meta?.manageStorageUrl) {
      return (
        <a
          href={meta.manageStorageUrl}
          target="_blank"
          rel="noreferrer noopener"
          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-semibold bg-[#f5f1ea] text-[#08090c] hover:bg-white"
        >
          {alert.actionLabel || 'Free space'} <ExternalLink className="w-3 h-3" />
        </a>
      );
    }
    if (alert.recommendedAction === 'pick_folder') {
      return (
        <button
          type="button"
          onClick={() => void handlePickAndSyncFolder()}
          className="px-2.5 py-1 rounded-full text-xs font-semibold bg-[#f5f1ea] text-[#08090c] hover:bg-white cursor-pointer"
        >
          {alert.actionLabel || 'Pick folder'}
        </button>
      );
    }
    if (alert.recommendedAction === 'reconnect' && alert.provider !== 'github' && alert.provider !== 'local_folder') {
      const target = cloudItems.find((c) => c.id === alert.provider);
      if (target) {
        return (
          <button
            type="button"
            onClick={() => handleCloudConnect(target)}
            className="px-2.5 py-1 rounded-full text-xs font-semibold bg-[#f5f1ea] text-[#08090c] hover:bg-white cursor-pointer"
          >
            {alert.actionLabel || 'Reconnect'}
          </button>
        );
      }
    }
    return null;
  };

  const renderCloudHubSection = () => (
    <div className="pt-3 mt-1 border-t border-[#f5f1ea]/8 space-y-2.5" data-testid="byos-cloud-hub">
      <div className="flex items-center justify-between gap-2">
        <p className="text-[11px] font-semibold uppercase tracking-wider text-[#9a978f] whitespace-nowrap">
          Free cloud storage
        </p>
        <span className="text-[10.5px] text-[#7f7c75] whitespace-nowrap">Direct sync · 0 setup</span>
      </div>

      {cloudNote && (
        <p className="text-xs text-[#86efac] bg-[#14532d]/25 border border-[#86efac]/20 rounded-xl px-3 py-2">
          {cloudNote}
        </p>
      )}

      <div className="space-y-1.5">
        {cloudItems.map((item) => {
          const meta = CLOUD_PROVIDER_REGISTRY[item.id];
          const quota = cloudQuotas[item.id];
          const busy = cloudBusy === item.id;
          const pct = quota?.percentUsed ?? null;
          const barColor =
            quota?.status === 'full' || quota?.status === 'critical'
              ? 'bg-[#ff8b80]'
              : quota?.status === 'warning'
                ? 'bg-amber-400'
                : 'bg-[#86efac]';
          const lastSync = cloudLastSync[item.id];

          return (
            <div
              key={item.id}
              data-testid={`cloud-provider-${item.slug}`}
              className="rounded-xl bg-[#f5f1ea]/[0.04] border border-[#f5f1ea]/8 p-2.5 space-y-2"
            >
              <div className="flex items-center justify-between gap-2">
                <div className="min-w-0 flex items-center gap-2.5">
                  <span
                    className="w-2.5 h-2.5 rounded-full shrink-0"
                    style={{ backgroundColor: meta.accentHex }}
                    aria-hidden="true"
                  />
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <span className="text-[13px] font-medium text-[#f5f1ea] truncate sm:hidden">
                        {item.id === 'onedrive' ? 'OneDrive' : item.name}
                      </span>
                      <span className="hidden sm:inline text-[13px] font-medium text-[#f5f1ea] truncate">
                        {item.name}
                      </span>
                      <span className="text-[10.5px] text-[#9a978f] shrink-0 whitespace-nowrap">{item.freeSpaceLabel}</span>
                    </div>
                    <p className="text-[11px] text-[#8d8a82] truncate">
                      {item.connected && item.accountLabel
                        ? item.accountLabel
                        : meta.isolationLabel}
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  {item.connected ? (
                    <>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void handleCloudSync(item)}
                        className="inline-flex items-center gap-1 px-2.5 h-7 rounded-full text-[11.5px] font-medium bg-[#f5f1ea] text-[#08090c] hover:bg-white disabled:opacity-50 cursor-pointer"
                        data-testid={`btn-sync-${item.slug}`}
                      >
                        <RefreshCw className={`w-3 h-3 ${busy ? 'animate-spin' : ''}`} />
                        Sync
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void handleCloudDisconnect(item)}
                        title={`Disconnect ${item.name}`}
                        aria-label={`Disconnect ${item.name}`}
                        className="inline-flex items-center justify-center w-7 h-7 rounded-full text-[#9a978f] hover:text-[#ff8b80] hover:bg-[#f5f1ea]/8 cursor-pointer"
                        data-testid={`btn-disconnect-${item.slug}`}
                      >
                        <Unlink className="w-3 h-3" />
                      </button>
                    </>
                  ) : item.configured ? (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => handleCloudConnect(item)}
                      className="inline-flex items-center gap-1.5 px-3 h-7 rounded-full text-[11.5px] font-medium bg-[#f5f1ea]/10 hover:bg-[#f5f1ea]/18 text-[#f5f1ea] disabled:opacity-50 cursor-pointer"
                      data-testid={`btn-connect-${item.slug}`}
                    >
                      {busy ? <Loader2 className="w-3 h-3 animate-spin" /> : <Cloud className="w-3 h-3" />}
                      Connect
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setShowEnvHintFor((prev) => (prev === item.id ? null : item.id))}
                      className="inline-flex items-center gap-1 px-2.5 h-7 rounded-full text-[10.5px] font-medium bg-[#f5f1ea]/6 text-[#9a978f] hover:text-[#f5f1ea] whitespace-nowrap cursor-pointer"
                      data-testid={`btn-env-hint-${item.slug}`}
                    >
                      <Info className="w-3 h-3 shrink-0" />
                      Keys needed
                    </button>
                  )}
                </div>
              </div>

              {showEnvHintFor === item.id && !item.configured && (
                <p className="text-[11px] text-[#9a978f] bg-black/25 rounded-lg px-2.5 py-1.5 leading-snug">
                  Set <code className="text-[#eceae4]">{meta.envHint.join(' & ')}</code> on the server to enable 1-click {item.name} sign-in. Callback: <code className="text-[#eceae4]">/api/personal-workspace/cloud/{item.slug}/callback</code>
                </p>
              )}

              {item.connected && (
                <div className="space-y-1.5 pt-1 border-t border-[#f5f1ea]/6">
                  {quota && pct !== null && (
                    <div className="space-y-1">
                      <div className="flex items-center justify-between text-[11px] text-[#9a978f]">
                        <span>
                          {formatBytes(quota.usedBytes)} / {formatBytes(quota.limitBytes)}
                        </span>
                        <span className={quota.status === 'full' || quota.status === 'critical' ? 'text-[#ff8b80] font-semibold' : ''}>
                          {Math.round(pct)}%{quota.status === 'full' ? ' · FULL' : ''}
                        </span>
                      </div>
                      <div className="h-1.5 rounded-full bg-[#f5f1ea]/10 overflow-hidden">
                        <div className={`h-full rounded-full ${barColor}`} style={{ width: `${Math.min(100, pct)}%` }} />
                      </div>
                    </div>
                  )}
                  <div className="flex items-center justify-between text-[11px] text-[#8d8a82]">
                    <span>{lastSync ? `Synced ${new Date(lastSync).toLocaleTimeString()}` : 'Ready to sync'}</span>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void handleCloudQuota(item)}
                      className="text-[#c9c5bc] hover:text-[#f5f1ea] hover:underline cursor-pointer"
                    >
                      Check space
                    </button>
                  </div>
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* Persistent Local Folder Sync + Portable Backup */}
      <div className="pt-2 space-y-2 border-t border-[#f5f1ea]/8">
        <div className="flex items-center justify-between">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-[#9a978f]">
            Local folder & offline backup
          </p>
          <span className="text-[10.5px] text-[#7f7c75]">Unlimited · 0 accounts</span>
        </div>

        {canPickFolder && (
          <div className="rounded-xl bg-[#f5f1ea]/[0.04] border border-[#f5f1ea]/8 p-2.5 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <div className="min-w-0 flex items-center gap-2">
                <FolderOpen className="w-4 h-4 text-[#86efac] shrink-0" />
                <div className="min-w-0">
                  <p className="text-[13px] font-medium text-[#f5f1ea] truncate">
                    {localFolderName ? `Folder: ${localFolderName}` : 'Sync to a local folder'}
                  </p>
                  <p className="text-[11px] text-[#8d8a82] truncate">
                    Works with iCloud, OneDrive, Dropbox, Syncthing & Obsidian
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                {localFolderName ? (
                  <>
                    <button
                      type="button"
                      disabled={localFolderBusy}
                      onClick={() => void handleSyncExistingFolder(true)}
                      className="inline-flex items-center gap-1 px-2.5 h-7 rounded-full text-[11.5px] font-medium bg-[#f5f1ea] text-[#08090c] hover:bg-white disabled:opacity-50 cursor-pointer"
                    >
                      <RefreshCw className={`w-3 h-3 ${localFolderBusy ? 'animate-spin' : ''}`} />
                      Sync
                    </button>
                    <button
                      type="button"
                      disabled={localFolderBusy}
                      onClick={() => void handleUnlinkFolder()}
                      title="Unlink folder"
                      aria-label="Unlink folder"
                      className="inline-flex items-center justify-center w-7 h-7 rounded-full text-[#9a978f] hover:text-[#ff8b80] hover:bg-[#f5f1ea]/8 cursor-pointer"
                    >
                      <Unlink className="w-3 h-3" />
                    </button>
                  </>
                ) : (
                  <button
                    type="button"
                    disabled={localFolderBusy}
                    onClick={() => void handlePickAndSyncFolder()}
                    className="inline-flex items-center gap-1.5 px-3 h-7 rounded-full text-[11.5px] font-medium bg-[#f5f1ea]/10 hover:bg-[#f5f1ea]/18 text-[#f5f1ea] disabled:opacity-50 cursor-pointer"
                    data-testid="btn-pick-local-folder"
                  >
                    {localFolderBusy ? <Loader2 className="w-3 h-3 animate-spin" /> : <HardDrive className="w-3 h-3" />}
                    Pick folder
                  </button>
                )}
              </div>
            </div>
            {localFolderNote && <p className="text-[11px] text-[#9a968e] leading-snug">{localFolderNote}</p>}
          </div>
        )}

        {onExportBackup && (
          <button
            type="button"
            onClick={() => void onExportBackup()}
            className="w-full h-9 px-4 text-[13px] font-medium text-[#f5f1ea] bg-[#f5f1ea]/6 hover:bg-[#f5f1ea]/10 rounded-full transition-colors flex items-center justify-center gap-2 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Download a backup</span>
          </button>
        )}
      </div>
    </div>
  );

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 transition-opacity duration-200"
      data-testid="modal-backdrop"
      onClick={(e) => {
        if (e.target === e.currentTarget && !isLoading) {
          onClose();
        }
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="connect-github-title"
        className="w-full max-w-[460px] max-h-[88vh] flex flex-col overflow-hidden rounded-3xl bg-[#14161b] border border-[#f5f1ea]/10 shadow-2xl text-[#f5f1ea]"
      >
        {/* Header */}
        <div className="flex items-center justify-between px-6 pt-5 pb-2 shrink-0">
          <h2
            id="connect-github-title"
            className="m-0 text-[22px] font-semibold tracking-normal font-[family-name:var(--font-playfair-display)] text-[#f5f1ea]"
          >
            {connected ? 'GitHub sync' : 'Connect GitHub'}
          </h2>
          <button
            type="button"
            onClick={onClose}
            disabled={isLoading}
            aria-label="Close dialog"
            className="rounded-lg p-1.5 text-[#9a978f] hover:text-[#f5f1ea] hover:bg-[#f5f1ea]/12 transition-colors disabled:opacity-50 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Scrollable body */}
        <div className="overflow-y-auto px-6 pb-6 pt-3 space-y-4">
          {/* Critical / Warning Cloud Error Banner */}
          {cloudAlert && (
            <div
              role="alert"
              data-testid="cloud-error-banner"
              className={`p-3.5 rounded-2xl border text-[12.5px] space-y-2 ${
                cloudAlert.severity === 'critical'
                  ? 'bg-[#7f1d1d]/30 border-[#ff8b80]/40 text-[#ffd4cf]'
                  : cloudAlert.severity === 'warning'
                    ? 'bg-[#78350f]/25 border-amber-400/35 text-amber-100'
                    : 'bg-[#f5f1ea]/6 border-[#f5f1ea]/10 text-[#d8d5ce]'
              }`}
            >
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-start gap-2">
                  <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                  <div className="space-y-0.5">
                    <p className="font-semibold text-[13px]">{cloudAlert.title}</p>
                    <p className="opacity-90 leading-snug">{cloudAlert.message}</p>
                  </div>
                </div>
                <button
                  type="button"
                  aria-label="Dismiss storage alert"
                  onClick={() => reportAlert(null)}
                  className="p-0.5 opacity-70 hover:opacity-100 cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
              <div className="flex items-center gap-2 pl-6">
                {renderAlertAction(cloudAlert)}
                {onExportBackup && cloudAlert.recommendedAction !== 'export_backup' && (
                  <button
                    type="button"
                    onClick={() => void onExportBackup()}
                    className="text-xs underline opacity-85 hover:opacity-100 cursor-pointer"
                  >
                    Download backup
                  </button>
                )}
              </div>
            </div>
          )}

          {/* VIEW 1: Already Connected GitHub Dashboard */}
          {connected ? (
            <div className="space-y-4">
              {/* Connected Banner / Account Card */}
              <div
                className="p-4 rounded-xl bg-[#f5f1ea]/6 border border-[#f5f1ea]/8 text-[#f5f1ea] space-y-3"
                data-testid="connected-banner"
              >
                <div className="flex items-start justify-between">
                  <div className="flex items-center gap-2.5">
                    <div className="p-2 rounded-lg bg-[#f5f1ea]/6 text-[#f5f1ea]">
                      <ShieldCheck className="w-5 h-5" />
                    </div>
                    <div>
                      <h3 className="text-sm font-semibold">Repository Connected</h3>
                      <p className="text-[13px] text-[#f5f1ea]">
                        Private snapshot repository linked
                      </p>
                    </div>
                  </div>
                  <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-xs font-medium bg-[#f5f1ea]/6 text-[#f5f1ea]">
                    <span className="w-1.5 h-1.5 rounded-full bg-[#f5f1ea] animate-pulse" />
                    Active
                  </span>
                </div>

                <div className="flex items-center justify-between p-2.5 rounded-lg bg-[#14161b] border border-[#f5f1ea]/8 text-[13px]">
                  <span className="truncate font-medium">{connectedRepo || repoFullName}</span>
                  <div className="flex items-center gap-2 shrink-0 ml-2">
                    <a
                      href={`https://github.com/${connectedRepo || repoFullName}`}
                      target="_blank"
                      rel="noreferrer noopener"
                      className="inline-flex items-center gap-1 text-xs text-[#f5f1ea] hover:underline"
                    >
                      <span>View</span>
                      <ExternalLink className="w-3 h-3" />
                    </a>
                  </div>
                </div>

                {/* Distinct "Manage Repository Access on GitHub" Action Card */}
                {effectiveManageUrl ? (
                  <div className="p-3 rounded-lg bg-[#f5f1ea]/6 border border-[#f5f1ea]/8 space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="text-[13px] font-semibold text-[#f5f1ea] flex items-center gap-1.5">
                        <Settings className="w-3.5 h-3.5 text-[#9a978f]" />
                        GitHub App Access
                      </span>
                      <a
                        href={effectiveManageUrl}
                        target="_blank"
                        rel="noreferrer noopener"
                        className="inline-flex items-center gap-1 text-[13px] font-medium text-[#f5f1ea] hover:underline"
                        data-testid="link-manage-access"
                      >
                        <span>Configure on GitHub</span>
                        <ExternalLink className="w-3 h-3" />
                      </a>
                    </div>
                    <p className="text-xs text-[#9a978f] leading-snug">
                      Add or remove repositories granted to Undone in your GitHub App installation settings.
                    </p>
                  </div>
                ) : authType === 'pat' ? (
                  <div className="p-2.5 rounded-lg bg-[#f5f1ea]/6 border border-[#f5f1ea]/8 text-xs text-[#9a978f]">
                    Connected via Personal Access Token.{' '}
                    <a
                      href="https://github.com/settings/tokens"
                      target="_blank"
                      rel="noreferrer noopener"
                      className="text-[#f5f1ea] hover:underline inline-flex items-center gap-0.5"
                    >
                      Manage PATs <ExternalLink className="w-2.5 h-2.5" />
                    </a>
                  </div>
                ) : null}

                {lastSyncedAt ? (
                  <p className="text-xs text-[#f5f1ea]">
                    Last synced: {new Date(lastSyncedAt).toLocaleTimeString()}
                  </p>
                ) : null}
              </div>

              {/* Quick Actions (Sync Now & Export Backup) */}
              <div className="grid grid-cols-2 gap-3">
                <button
                  type="button"
                  onClick={async () => {
                    if (onSyncNow) {
                      setIsLoading(true);
                      try {
                        await onSyncNow();
                      } finally {
                        setIsLoading(false);
                      }
                    }
                  }}
                  disabled={isLoading || isSyncing}
                  className="flex items-center justify-center gap-2 p-3 rounded-xl border border-[#f5f1ea]/8 bg-[#f5f1ea]/6 hover:bg-[#f5f1ea]/12 text-[#f5f1ea] text-[13px] font-medium transition-colors disabled:opacity-50 cursor-pointer shadow-xs"
                >
                  <RefreshCw
                    className={`w-3.5 h-3.5 ${isSyncing || isLoading ? 'animate-spin' : ''}`}
                  />
                  <span>{isSyncing ? 'Syncing...' : 'Sync Now'}</span>
                </button>

                <button
                  type="button"
                  onClick={async () => {
                    if (onExportBackup) {
                      await onExportBackup();
                    }
                  }}
                  className="flex items-center justify-center gap-2 p-3 rounded-xl border border-[#f5f1ea]/8 bg-[#f5f1ea]/6 hover:bg-[#f5f1ea]/12 text-[#f5f1ea] text-[13px] font-medium transition-colors cursor-pointer shadow-xs"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Export Backup</span>
                </button>
              </div>

              {/* Also expose free BYOS cloud accounts & local folder */}
              {renderCloudHubSection()}

              {/* Security Note */}
              <div className="flex items-center gap-1.5 text-xs text-[#9a978f]">
                <Lock className="w-3 h-3 shrink-0" />
                <span>Tokens and session data are encrypted at rest with AES-256-GCM.</span>
              </div>

              {/* Bottom Actions with Disconnect Confirmation */}
              <div className="flex items-center justify-between pt-3 border-t border-[#f5f1ea]/8">
                {isConfirmingDisconnect ? (
                  <div className="flex items-center gap-2">
                    <span className="text-[13px] text-[#ff8b80] font-medium">
                      Disconnect sync?
                    </span>
                    <button
                      type="button"
                      onClick={handleDisconnect}
                      disabled={isLoading}
                      data-testid="btn-disconnect-confirm"
                      className="px-2.5 py-1 text-[13px] font-medium text-[#08090c] bg-[#ff8b80] hover:bg-[#ff9f96] rounded-[10px] transition-colors cursor-pointer"
                    >
                      Yes, Disconnect
                    </button>
                    <button
                      type="button"
                      onClick={() => setIsConfirmingDisconnect(false)}
                      className="px-2 py-1 text-[13px] text-[#9a978f] hover:underline cursor-pointer"
                    >
                      Cancel
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => setIsConfirmingDisconnect(true)}
                    disabled={isLoading}
                    data-testid="btn-disconnect"
                    className="px-3.5 py-2 text-[13px] font-medium text-[#ff8b80] bg-[#f5f1ea]/6 border border-[#f5f1ea]/8 hover:bg-[#f5f1ea]/6 rounded-lg transition-colors disabled:opacity-50 flex items-center gap-1.5 cursor-pointer"
                  >
                    {isLoading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : null}
                    Disconnect
                  </button>
                )}

                <div className="flex items-center gap-2">
                  {onCheckAccess ? (
                    <button
                      type="button"
                      onClick={async () => {
                        setIsCheckingAccess(true);
                        try {
                          await onCheckAccess();
                        } finally {
                          setIsCheckingAccess(false);
                        }
                      }}
                      disabled={isLoading || isCheckingAccess}
                      data-testid="btn-check-access"
                      className="px-3 py-2 text-[13px] font-medium text-[#c9c5bc] hover:bg-[#f5f1ea]/12 rounded-lg transition-colors cursor-pointer flex items-center gap-1"
                    >
                      <RefreshCw className={`w-3 h-3 ${isCheckingAccess ? 'animate-spin' : ''}`} />
                      Check Access
                    </button>
                  ) : null}

                  <Link
                    href="/settings/plans?tab=mcp"
                    className="px-3 py-2 text-[13px] font-medium text-[#38bdf8] hover:underline"
                  >
                    Connect AI (MCP)
                  </Link>
                  <button
                    type="button"
                    onClick={onClose}
                    disabled={isLoading}
                    data-testid="btn-close"
                    className="px-4 py-2 text-[13px] font-medium text-[#c9c5bc] bg-[#f5f1ea]/6 hover:bg-[#f5f1ea]/12 rounded-lg transition-colors cursor-pointer"
                  >
                    Close
                  </button>
                </div>
              </div>
            </div>
          ) : (
            /* VIEW 2: Connect GitHub or any zero-cost BYOS cloud / local folder */
            <div className="space-y-4">
              <p className="text-[13.5px] text-[#9a978f] leading-relaxed">
                Keep notes and media in storage you own — zero setup, zero hosting fees. Pick GitHub, a free cloud account, or a local folder.
              </p>
              <button
                type="button"
                onClick={onConnect ?? handleOAuthConnect}
                disabled={isOAuthLoading}
                data-testid="btn-oauth-connect"
                className="w-full h-11 px-4 text-sm font-medium bg-[#f5f1ea] text-[#08090c] hover:bg-white rounded-full transition-colors flex items-center justify-center gap-2 disabled:opacity-50 cursor-pointer"
              >
                {isOAuthLoading ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" data-testid="spinner-oauth" />
                    <span>Connecting with GitHub...</span>
                  </>
                ) : (
                  <>
                    <Github className="w-4 h-4" />
                    <span>Connect with GitHub</span>
                  </>
                )}
              </button>

              {renderCloudHubSection()}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
