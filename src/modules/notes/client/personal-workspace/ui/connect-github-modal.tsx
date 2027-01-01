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
  writeBackup,
} from '../cloud';
import { cloudSavesOf } from '../cloud/useCloudSaves';
import type { CloudSave } from '../cloud/cloudSaves';
import React, { useState, useEffect, useCallback, useSyncExternalStore } from 'react';
import { createPortal } from 'react-dom';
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
  Settings,
  AlertTriangle,
  Cloud,
  Unlink,
  Info,
  Check,
  Copy,
  ChevronRight,
  Sparkles,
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

/** Crisp single-shape brand glyphs matching the light frosted /notes menu aesthetic. */
function ProviderBadge({ id }: { id: CloudProviderId }) {
  if (id === 'google_drive') {
    return (
      <span
        className="w-9 h-9 rounded-xl grid place-items-center shrink-0 border border-[#18141c]/[0.07]"
        style={{ background: '#f0fdf4' }}
        aria-hidden="true"
      >
        <svg viewBox="0 0 24 24" className="w-[18px] h-[18px]" fill="none">
          <path d="M8.5 4h7l5 8.6-3.5 6H7l-3.5-6L8.5 4Z" stroke="#16a34a" strokeWidth="1.7" strokeLinejoin="round" />
          <path d="M8.5 4 12 10l3.5-6M3.5 12.6h17M7 18.6l3.5-6M17 18.6l-3.5-6" stroke="#16a34a" strokeWidth="1.4" strokeLinecap="round" opacity="0.65" />
        </svg>
      </span>
    );
  }
  if (id === 'onedrive') {
    return (
      <span
        className="w-9 h-9 rounded-xl grid place-items-center shrink-0 border border-[#18141c]/[0.07]"
        style={{ background: '#eff6ff', color: '#0078d4' }}
        aria-hidden="true"
      >
        <Cloud className="w-[18px] h-[18px]" strokeWidth={1.9} />
      </span>
    );
  }
  if (id === 'dropbox') {
    return (
      <span
        className="w-9 h-9 rounded-xl grid place-items-center shrink-0 border border-[#18141c]/[0.07]"
        style={{ background: '#eef2ff' }}
        aria-hidden="true"
      >
        <svg viewBox="0 0 24 24" className="w-[18px] h-[18px]" fill="#2563eb">
          <path d="M7.5 4 2 7.5 7.5 11 12 7.5 7.5 4Zm9 0L12 7.5 16.5 11 22 7.5 16.5 4ZM2 14.5 7.5 18 12 14.5 7.5 11 2 14.5Zm14.5-3.5L12 14.5l4.5 3.5 5.5-3.5L16.5 11ZM12 16l-4.5 3L5.6 17.8V19l6.4 3.8 6.4-3.8v-1.2L16.5 19 12 16Z" />
        </svg>
      </span>
    );
  }
  if (id === 'box') {
    return (
      <span
        className="w-9 h-9 rounded-xl grid place-items-center shrink-0 border border-[#18141c]/[0.07] font-extrabold text-[11px] tracking-tight"
        style={{ background: '#ecfeff', color: '#0891b2' }}
        aria-hidden="true"
      >
        box
      </span>
    );
  }
  return (
    <span
      className="w-9 h-9 rounded-xl grid place-items-center shrink-0 border border-[#18141c]/[0.07]"
      style={{ background: '#f0fdf4', color: '#15803d' }}
      aria-hidden="true"
    >
      <FolderOpen className="w-[18px] h-[18px]" strokeWidth={1.9} />
    </span>
  );
}

/** One line on how an automatically saved place is doing. */
export function saveLine(save: CloudSave | undefined): string {
  if (!save) return 'Saves by itself while your notes are open';
  if (save.phase === 'blocked') return save.error?.title ?? 'Needs your attention';
  if (save.phase === 'retrying') return save.error?.code === 'network_offline' ? 'Offline. Saves when you are back' : 'Busy. Tries again by itself';
  if (!save.savedAt) return 'Saving…';
  return `Saves by itself · ${save.phase === 'saving' ? 'Saving…' : `Saved ${new Date(save.savedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`}`;
}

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
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const [localFolderName, setLocalFolderName] = useState<string | null>(null);
  const [localFolderBusy, setLocalFolderBusy] = useState(false);
  const [localFolderNote, setLocalFolderNote] = useState<string | null>(null);
  const canPickFolder = supportsLocalFolderSync();
  const saves = cloudSavesOf(userId);
  const states = useSyncExternalStore(saves.subscribe, saves.snapshot, saves.snapshot);
  const saveOf = (id: CloudProviderId) => states.find((one) => one.id === id);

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

  const handleCopyText = async (id: string, value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedKey(id);
      setTimeout(() => setCopiedKey((prev) => (prev === id ? null : prev)), 1500);
    } catch {
      // Clipboard blocked
    }
  };

  const handleCloudConnect = (item: CloudProviderStatusItem) => {
    setCloudBusy(item.id);
    setCloudNote(null);
    reportAlert(null);

    openCloudConnectPopup(`${baseUrl}/api/personal-workspace/cloud/${item.slug}/connect`, {
      providerName: item.name,
      onSuccess: (msg) => {
        setCloudBusy(null);
        setCloudNote(`Connected ${item.name}${msg.accountLabel ? ` (${msg.accountLabel})` : ''}. Your notes save there by themselves.`);
        void refreshCloudStatus();
        saves.refresh();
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
      saves.refresh();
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
        saves.refresh();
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
      if (!adapter) return;
      setLocalFolderName(adapter.folderName);
      const { getLocalWorkspace } = await import('../local/facade');
      const ws = getLocalWorkspace(activeId);
      if (!ws.isReady()) await ws.open({ userId: activeId });
      const result = await syncWorkspaceWithCloud(ws, adapter);
      if (!result.ok && result.error) {
        reportAlert(result.error);
        return;
      }
      await writeBackup(ws, adapter);
      saves.refresh();
      setCloudLastSync((prev) => ({ ...prev, local_folder: result.syncedAt || new Date().toISOString() }));
      setLocalFolderNote(
        `Synced “${adapter.folderName}” (${result.uploadedCount} updated, ${result.downloadedCount} pulled).`,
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
      await writeBackup(ws, adapter);
      saves.refresh();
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
    saves.refresh();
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
        setIsConfirmingDisconnect(false);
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
          className="px-3 h-7 rounded-full text-xs font-semibold bg-[var(--ud-surface-primary-bg)] text-[var(--ud-surface-primary-ink)] hover:bg-[var(--ud-surface-primary-hover)] transition-colors cursor-pointer"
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
          className="inline-flex items-center gap-1 px-3 h-7 rounded-full text-xs font-semibold bg-[var(--ud-surface-primary-bg)] text-[var(--ud-surface-primary-ink)] hover:bg-[var(--ud-surface-primary-hover)] transition-colors"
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
          className="px-3 h-7 rounded-full text-xs font-semibold bg-[var(--ud-surface-primary-bg)] text-[var(--ud-surface-primary-ink)] hover:bg-[var(--ud-surface-primary-hover)] transition-colors cursor-pointer"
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
            className="px-3 h-7 rounded-full text-xs font-semibold bg-[var(--ud-surface-primary-bg)] text-[var(--ud-surface-primary-ink)] hover:bg-[var(--ud-surface-primary-hover)] transition-colors cursor-pointer"
          >
            {alert.actionLabel || 'Reconnect'}
          </button>
        );
      }
    }
    return null;
  };

  const activeCount =
    (connected ? 1 : 0) +
    cloudItems.filter((c) => c.connected).length +
    (localFolderName ? 1 : 0);

  const modalContent = (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center sm:p-4 bg-[var(--ud-surface-backdrop)] backdrop-blur-[6px] transition-opacity duration-200"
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
        aria-labelledby="cloud-sync-title"
        className="w-full sm:max-w-[448px] max-h-[90vh] flex flex-col overflow-hidden rounded-t-[24px] sm:rounded-[var(--ud-surface-radius-modal)] bg-[var(--ud-surface-bg)] text-[var(--ud-surface-ink)] transition-transform duration-200"
        style={{
          boxShadow: 'var(--ud-surface-shadow-modal)',
        }}
      >
        {/* Mobile sheet handle */}
        <div className="sm:hidden flex justify-center pt-2.5 pb-1 shrink-0" aria-hidden="true">
          <span className="w-10 h-1 rounded-full bg-[var(--ud-surface-divider)]" />
        </div>

        {/* Header */}
        <div className="flex items-start justify-between gap-3 px-5 pt-4 sm:pt-5 pb-3 border-b border-[var(--ud-surface-divider)] shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <span className="w-10 h-10 rounded-[14px] bg-[var(--ud-surface-subtle)] border border-[var(--ud-surface-ring)] grid place-items-center shrink-0 text-[var(--ud-surface-ink)]">
              <Cloud className="w-5 h-5" strokeWidth={2} />
            </span>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h2
                  id="cloud-sync-title"
                  className="m-0 text-[18px] font-bold tracking-[-0.015em] leading-tight text-[var(--ud-surface-ink)]"
                >
                  Cloud Sync
                </h2>
                {activeCount > 0 && (
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold bg-emerald-500/15 text-emerald-500">
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                    {activeCount} linked
                  </span>
                )}
              </div>
              <p className="text-[12.5px] text-[var(--ud-surface-muted)] leading-snug mt-0.5">
                Pick where notes and media live. You own your files.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            disabled={isLoading}
            data-testid="btn-close"
            aria-label="Close dialog"
            className="w-8 h-8 rounded-full grid place-items-center text-[var(--ud-surface-muted)] hover:text-[var(--ud-surface-ink)] hover:bg-[var(--ud-surface-hover)] transition-colors disabled:opacity-50 shrink-0 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Scrollable options list */}
        <div className="overflow-y-auto px-3 py-2.5 space-y-1.5" data-testid="byos-cloud-hub">
          {/* Critical / Warning Cloud Error Banner */}
          {cloudAlert && (
            <div
              role="alert"
              data-testid="cloud-error-banner"
              className={`mx-1 mb-1 p-3.5 rounded-2xl border text-[12.5px] space-y-2 ${
                cloudAlert.severity === 'critical'
                  ? 'bg-[#fef2f2] border-[#fecaca] text-[#7f1d1d]'
                  : cloudAlert.severity === 'warning'
                    ? 'bg-[#fffbeb] border-[#fde68a] text-[#78350f]'
                    : 'bg-[#f4f3f6] border-[#18141c]/[0.08] text-[#3a3640]'
              }`}
            >
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-start gap-2">
                  <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                  <div className="space-y-0.5">
                    <p className="font-bold text-[13px]">{cloudAlert.title}</p>
                    <p className="opacity-90 leading-snug">{cloudAlert.message}</p>
                  </div>
                </div>
                <button
                  type="button"
                  aria-label="Dismiss storage alert"
                  onClick={() => reportAlert(null)}
                  className="p-0.5 opacity-60 hover:opacity-100 cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
              <div className="flex items-center gap-2.5 pl-6">
                {renderAlertAction(cloudAlert)}
                {onExportBackup && cloudAlert.recommendedAction !== 'export_backup' && (
                  <button
                    type="button"
                    onClick={() => void onExportBackup()}
                    className="text-xs font-semibold underline underline-offset-2 opacity-80 hover:opacity-100 cursor-pointer"
                  >
                    Download backup
                  </button>
                )}
              </div>
            </div>
          )}

          {/* Friendly status confirmation */}
          {cloudNote && (
            <div className="mx-1 mb-1 flex items-center gap-2 px-3 py-2 rounded-xl bg-[#ecfdf5] border border-[#bbf7d0] text-[#065f46] text-[12.5px] font-medium">
              <Check className="w-3.5 h-3.5 shrink-0" />
              <span className="flex-1">{cloudNote}</span>
            </div>
          )}

          {/* Section label */}
          <div className="flex items-center justify-between px-2.5 pt-1 pb-0.5">
            <span className="text-[11px] font-bold uppercase tracking-[0.06em] text-[var(--ud-surface-muted)]">
              Cloud accounts
            </span>
            <span className="text-[11px] font-medium text-[var(--ud-surface-muted)] opacity-80">Sign in · 0 setup</span>
          </div>

          {/* 1. GitHub (peer row — keeps all connected-state controls & test IDs) */}
          <div
            className={`rounded-2xl transition-colors ${
              connected
                ? 'bg-[var(--ud-surface-subtle)] border border-[var(--ud-surface-ring)] p-2.5 space-y-2.5'
                : 'px-2.5 py-2 hover:bg-[var(--ud-surface-hover)]'
            }`}
            data-testid="cloud-provider-github"
          >
            <div className="flex items-center justify-between gap-2.5">
              <div className="flex items-center gap-3 min-w-0">
                <span className="w-9 h-9 rounded-xl bg-[var(--ud-surface-primary-bg)] text-[var(--ud-surface-primary-ink)] grid place-items-center shrink-0">
                  <Github className="w-[18px] h-[18px]" />
                </span>
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5">
                    <span className="text-[14px] font-bold text-[var(--ud-surface-ink)]">GitHub</span>
                    <span className="text-[11.5px] font-medium text-[var(--ud-surface-muted)] whitespace-nowrap">
                      Private repo
                    </span>
                  </div>
                  <p className="text-[12px] text-[var(--ud-surface-muted)] truncate">
                    {connected ? connectedRepo || repoFullName : 'Best for Markdown & version history'}
                  </p>
                </div>
              </div>

              {connected ? (
                <div className="flex items-center gap-1.5 shrink-0">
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
                    className="inline-flex items-center gap-1.5 px-3 h-8 rounded-full text-[12px] font-semibold bg-[var(--ud-surface-primary-bg)] text-[var(--ud-surface-primary-ink)] hover:bg-[var(--ud-surface-primary-hover)] transition-colors disabled:opacity-50 cursor-pointer"
                  >
                    <RefreshCw className={`w-3 h-3 ${isSyncing || isLoading ? 'animate-spin' : ''}`} />
                    <span>{isSyncing ? 'Syncing…' : 'Sync'}</span>
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={onConnect ?? handleOAuthConnect}
                  disabled={isOAuthLoading}
                  data-testid="btn-oauth-connect"
                  className="inline-flex items-center gap-1.5 px-3.5 h-8 rounded-full text-[12.5px] font-semibold bg-[var(--ud-surface-primary-bg)] text-[var(--ud-surface-primary-ink)] hover:bg-[var(--ud-surface-primary-hover)] transition-colors disabled:opacity-50 shrink-0 cursor-pointer whitespace-nowrap"
                >
                  {isOAuthLoading ? (
                    <>
                      <Loader2 className="w-3.5 h-3.5 animate-spin" data-testid="spinner-oauth" />
                      <span>Connecting</span>
                    </>
                  ) : (
                    <>
                      <span>Connect</span>
                      <ChevronRight className="w-3.5 h-3.5 opacity-70" />
                    </>
                  )}
                </button>
              )}
            </div>

            {/* Connected GitHub detail band */}
            {connected && (
              <div className="space-y-2 pt-2 border-t border-[var(--ud-surface-divider)]" data-testid="connected-banner">
                <div className="flex items-center justify-between gap-2 text-[12px]">
                  <span className="inline-flex items-center gap-1.5 font-semibold text-emerald-500">
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                    Active{lastSyncedAt ? ` · ${new Date(lastSyncedAt).toLocaleTimeString()}` : ''}
                  </span>
                  <div className="flex items-center gap-3 text-[var(--ud-surface-muted)]">
                    <a
                      href={`https://github.com/${connectedRepo || repoFullName}`}
                      target="_blank"
                      rel="noreferrer noopener"
                      className="inline-flex items-center gap-1 font-medium hover:text-[var(--ud-surface-ink)] hover:underline"
                    >
                      View <ExternalLink className="w-3 h-3" />
                    </a>
                    {effectiveManageUrl ? (
                      <a
                        href={effectiveManageUrl}
                        target="_blank"
                        rel="noreferrer noopener"
                        data-testid="link-manage-access"
                        className="inline-flex items-center gap-1 font-medium hover:text-[var(--ud-surface-ink)] hover:underline"
                      >
                        <Settings className="w-3 h-3" />
                        Access
                      </a>
                    ) : authType === 'pat' ? (
                      <a
                        href="https://github.com/settings/tokens"
                        target="_blank"
                        rel="noreferrer noopener"
                        className="inline-flex items-center gap-1 font-medium hover:text-[var(--ud-surface-ink)] hover:underline"
                      >
                        Manage PATs <ExternalLink className="w-3 h-3" />
                      </a>
                    ) : null}
                  </div>
                </div>

                {authType === 'pat' && (
                  <p className="text-[11.5px] text-[var(--ud-surface-muted)]">
                    Connected via Personal Access Token.
                  </p>
                )}

                <div className="flex items-center justify-between gap-2 pt-1">
                  {isConfirmingDisconnect ? (
                    <div className="flex items-center gap-2">
                      <span className="text-[12px] font-semibold text-[var(--ud-surface-danger)]">Disconnect sync?</span>
                      <button
                        type="button"
                        onClick={handleDisconnect}
                        disabled={isLoading}
                        data-testid="btn-disconnect-confirm"
                        className="px-2.5 h-7 text-[11.5px] font-semibold text-white bg-[#dc2626] hover:bg-[#b91c1c] rounded-full transition-colors cursor-pointer"
                      >
                        Yes, Disconnect
                      </button>
                      <button
                        type="button"
                        onClick={() => setIsConfirmingDisconnect(false)}
                        className="px-2 h-7 text-[11.5px] font-medium text-[var(--ud-surface-muted)] hover:text-[var(--ud-surface-ink)] cursor-pointer"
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
                      className="inline-flex items-center gap-1 text-[12px] font-semibold text-[var(--ud-surface-danger)] hover:underline cursor-pointer disabled:opacity-50"
                    >
                      {isLoading ? <Loader2 className="w-3 h-3 animate-spin" /> : <Unlink className="w-3 h-3" />}
                      Disconnect
                    </button>
                  )}

                  <div className="flex items-center gap-2.5">
                    {onCheckAccess && (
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
                        className="inline-flex items-center gap-1 text-[12px] font-medium text-[var(--ud-surface-muted)] hover:text-[var(--ud-surface-ink)] cursor-pointer"
                      >
                        <RefreshCw className={`w-3 h-3 ${isCheckingAccess ? 'animate-spin' : ''}`} />
                        Check Access
                      </button>
                    )}
                    <Link
                      href="/settings/plans?tab=mcp"
                      className="inline-flex items-center gap-1 text-[12px] font-semibold text-sky-500 hover:underline"
                    >
                      <Sparkles className="w-3 h-3" />
                      AI (MCP)
                    </Link>
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* 2. Zero-Setup Cloud Storage Options (Google Drive, OneDrive, Dropbox, Box) */}
          {cloudItems.map((item) => {
            const meta = CLOUD_PROVIDER_REGISTRY[item.id];
            const quota = cloudQuotas[item.id] ?? saveOf(item.id)?.quota;
            const busy = cloudBusy === item.id;
            const pct = quota?.percentUsed ?? null;
            const barColor =
              quota?.status === 'full' || quota?.status === 'critical'
                ? 'bg-[#dc2626]'
                : quota?.status === 'warning'
                  ? 'bg-[#d97706]'
                  : 'bg-[#10b981]';
            const lastSync = cloudLastSync[item.id];
            const callbackPath = `/api/personal-workspace/cloud/${item.slug}/callback`;
            const hintOpen = showEnvHintFor === item.id && !item.configured;

            return (
              <div
                key={item.id}
                data-testid={`cloud-provider-${item.slug}`}
                className={`rounded-2xl transition-colors ${
                  item.connected || hintOpen
                    ? 'bg-[var(--ud-surface-subtle)] border border-[var(--ud-surface-ring)] p-2.5 space-y-2'
                    : 'px-2.5 py-2 hover:bg-[var(--ud-surface-hover)]'
                }`}
              >
                <div className="flex items-center justify-between gap-2.5">
                  <div className="min-w-0 flex items-center gap-3">
                    <ProviderBadge id={item.id} />
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <span className="text-[14px] font-bold text-[var(--ud-surface-ink)] truncate sm:hidden">
                          {item.id === 'onedrive' ? 'OneDrive' : item.name}
                        </span>
                        <span className="hidden sm:inline text-[14px] font-bold text-[var(--ud-surface-ink)] truncate">
                          {item.name}
                        </span>
                        <span className="text-[11.5px] font-medium text-[var(--ud-surface-muted)] shrink-0 whitespace-nowrap">
                          {item.freeSpaceLabel}
                        </span>
                      </div>
                      <p className="text-[12px] text-[var(--ud-surface-muted)] truncate">
                        {item.connected && item.accountLabel ? item.accountLabel : meta.isolationLabel}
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
                          data-testid={`btn-sync-${item.slug}`}
                          className="inline-flex items-center gap-1.5 px-3 h-8 rounded-full text-[12px] font-semibold bg-[var(--ud-surface-primary-bg)] text-[var(--ud-surface-primary-ink)] hover:bg-[var(--ud-surface-primary-hover)] disabled:opacity-50 cursor-pointer"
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
                          data-testid={`btn-disconnect-${item.slug}`}
                          className="w-8 h-8 rounded-full grid place-items-center text-[var(--ud-surface-muted)] hover:text-[var(--ud-surface-danger)] hover:bg-[var(--ud-surface-danger-soft)] transition-colors cursor-pointer"
                        >
                          <Unlink className="w-3.5 h-3.5" />
                        </button>
                      </>
                    ) : item.configured ? (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => handleCloudConnect(item)}
                        data-testid={`btn-connect-${item.slug}`}
                        className="inline-flex items-center gap-1 px-3.5 h-8 rounded-full text-[12.5px] font-semibold bg-[var(--ud-surface-subtle)] hover:bg-[var(--ud-surface-hover)] text-[var(--ud-surface-ink)] transition-colors disabled:opacity-50 cursor-pointer whitespace-nowrap"
                      >
                        {busy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : 'Connect'}
                        {!busy && <ChevronRight className="w-3.5 h-3.5 opacity-55" />}
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setShowEnvHintFor((prev) => (prev === item.id ? null : item.id))}
                        data-testid={`btn-env-hint-${item.slug}`}
                        aria-expanded={hintOpen}
                        className={`inline-flex items-center gap-1 px-2.5 h-7 rounded-full text-[11px] font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                          hintOpen
                            ? 'bg-[var(--ud-surface-primary-bg)] text-[var(--ud-surface-primary-ink)]'
                            : 'bg-[var(--ud-surface-subtle)] text-[var(--ud-surface-muted)] hover:bg-[var(--ud-surface-hover)] hover:text-[var(--ud-surface-ink)]'
                        }`}
                      >
                        <Info className="w-3 h-3 shrink-0" />
                        Keys needed
                      </button>
                    )}
                  </div>
                </div>

                {/* Inline expandable OAuth key hint */}
                {hintOpen && (
                  <div className="rounded-xl bg-[var(--ud-surface-input-bg)] border border-[var(--ud-surface-ring)] p-2.5 text-[11.5px] text-[var(--ud-surface-muted)] space-y-1.5">
                    <p className="leading-snug">
                      Add <code className="px-1 py-0.5 rounded bg-[var(--ud-surface-subtle)] text-[var(--ud-surface-ink)] font-semibold">{meta.envHint[0]}</code> and{' '}
                      <code className="px-1 py-0.5 rounded bg-[var(--ud-surface-subtle)] text-[var(--ud-surface-ink)] font-semibold">{meta.envHint[1]}</code> to your server env to enable 1-click sign-in.
                    </p>
                    <div className="flex items-center justify-between gap-2 pt-0.5">
                      <code className="text-[11px] text-[var(--ud-surface-muted)] truncate">{callbackPath}</code>
                      <button
                        type="button"
                        onClick={() => void handleCopyText(item.id, callbackPath)}
                        className="inline-flex items-center gap-1 px-2 h-6 rounded-md bg-[var(--ud-surface-subtle)] hover:bg-[var(--ud-surface-hover)] text-[var(--ud-surface-ink)] font-semibold shrink-0 cursor-pointer"
                      >
                        {copiedKey === item.id ? <Check className="w-3 h-3 text-emerald-500" /> : <Copy className="w-3 h-3" />}
                        {copiedKey === item.id ? 'Copied' : 'Copy'}
                      </button>
                    </div>
                  </div>
                )}

                {/* Connected quota bar & check */}
                {item.connected && (
                  <div className="space-y-1.5 pt-2 border-t border-[var(--ud-surface-divider)]">
                    {quota && pct !== null && (
                      <div className="space-y-1">
                        <div className="flex items-center justify-between text-[11.5px] text-[var(--ud-surface-muted)]">
                          <span className="font-medium">
                            {formatBytes(quota.usedBytes)} of {formatBytes(quota.limitBytes)}
                          </span>
                          <span className={quota.status === 'full' || quota.status === 'critical' ? 'text-[var(--ud-surface-danger)] font-bold' : 'font-semibold'}>
                            {Math.round(pct)}%{quota.status === 'full' ? ' · FULL' : ''}
                          </span>
                        </div>
                        <div className="h-1.5 rounded-full bg-[var(--ud-surface-divider)] overflow-hidden">
                          <div className={`h-full rounded-full ${barColor}`} style={{ width: `${Math.min(100, pct)}%` }} />
                        </div>
                      </div>
                    )}
                    <div className="flex items-center justify-between text-[11.5px] text-[var(--ud-surface-muted)]">
                      <span>{saveOf(item.id) || !lastSync ? saveLine(saveOf(item.id)) : `Synced ${new Date(lastSync).toLocaleTimeString()}`}</span>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void handleCloudQuota(item)}
                        className="font-semibold text-[var(--ud-surface-ink)] hover:underline cursor-pointer"
                      >
                        Check space
                      </button>
                    </div>
                  </div>
                )}
              </div>
            );
          })}

          {/* Divider */}
          <hr className="border-0 border-t border-[var(--ud-surface-divider)] mx-2 my-2" />

          {/* Section label: Offline */}
          <div className="flex items-center justify-between px-2.5 pt-0.5 pb-0.5">
            <span className="text-[11px] font-bold uppercase tracking-[0.06em] text-[var(--ud-surface-muted)]">
              On this device
            </span>
            <span className="text-[11px] font-medium text-[var(--ud-surface-muted)] opacity-80">Unlimited · no account</span>
          </div>

          {/* Persistent Local Folder Sync */}
          {canPickFolder && (
            <div
              className={`rounded-2xl transition-colors ${
                localFolderName
                  ? 'bg-[var(--ud-surface-subtle)] border border-[var(--ud-surface-ring)] p-2.5 space-y-1.5'
                  : 'px-2.5 py-2 hover:bg-[var(--ud-surface-hover)]'
              }`}
            >
              <div className="flex items-center justify-between gap-2.5">
                <div className="min-w-0 flex items-center gap-3">
                  <ProviderBadge id="local_folder" />
                  <div className="min-w-0">
                    <p className="text-[14px] font-bold text-[var(--ud-surface-ink)] truncate">
                      {localFolderName ? localFolderName : 'Local Folder'}
                    </p>
                    <p className="text-[12px] text-[var(--ud-surface-muted)] truncate">
                      {localFolderName ? saveLine(saveOf('local_folder')) : 'iCloud, OneDrive, Dropbox, Obsidian or Syncthing'}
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
                        className="inline-flex items-center gap-1.5 px-3 h-8 rounded-full text-[12px] font-semibold bg-[var(--ud-surface-primary-bg)] text-[var(--ud-surface-primary-ink)] hover:bg-[var(--ud-surface-primary-hover)] disabled:opacity-50 cursor-pointer"
                      >
                        <RefreshCw className={`w-3 h-3 ${localFolderBusy ? 'animate-spin' : ''}`} />
                        {saveOf('local_folder')?.error?.code === 'auth_revoked' ? 'Allow' : 'Sync now'}
                      </button>
                      <button
                        type="button"
                        disabled={localFolderBusy}
                        onClick={() => void handleUnlinkFolder()}
                        title="Unlink folder"
                        aria-label="Unlink folder"
                        className="w-8 h-8 rounded-full grid place-items-center text-[var(--ud-surface-muted)] hover:text-[var(--ud-surface-danger)] hover:bg-[var(--ud-surface-danger-soft)] transition-colors cursor-pointer"
                      >
                        <Unlink className="w-3.5 h-3.5" />
                      </button>
                    </>
                  ) : (
                    <button
                      type="button"
                      disabled={localFolderBusy}
                      onClick={() => void handlePickAndSyncFolder()}
                      data-testid="btn-pick-local-folder"
                      className="inline-flex items-center gap-1.5 px-3.5 h-8 rounded-full text-[12.5px] font-semibold bg-[var(--ud-surface-subtle)] hover:bg-[var(--ud-surface-hover)] text-[var(--ud-surface-ink)] transition-colors disabled:opacity-50 cursor-pointer whitespace-nowrap"
                    >
                      {localFolderBusy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <HardDrive className="w-3.5 h-3.5" />}
                      Pick folder
                    </button>
                  )}
                </div>
              </div>
              {localFolderNote && (
                <p className="text-[11.5px] text-emerald-500 font-medium pl-12 leading-snug">{localFolderNote}</p>
              )}
            </div>
          )}

          {/* Portable JSON backup row — matches .ut-menu button directly */}
          {onExportBackup && (
            <button
              type="button"
              onClick={() => void onExportBackup()}
              className="flex w-full items-center gap-3 px-2.5 py-2.5 rounded-xl text-left text-[14px] font-bold text-[var(--ud-surface-ink)] hover:bg-[var(--ud-surface-hover)] transition-colors cursor-pointer"
            >
              <span className="w-9 h-9 rounded-xl bg-[var(--ud-surface-subtle)] border border-[var(--ud-surface-ring)] grid place-items-center shrink-0 text-[var(--ud-surface-muted)]">
                <Download className="w-[18px] h-[18px]" strokeWidth={1.9} />
              </span>
              <span className="flex-1 min-w-0">Download a backup</span>
              <em className="not-italic text-[12px] font-semibold text-[var(--ud-surface-muted)]">.json</em>
            </button>
          )}
        </div>

        {/* Footer note */}
        <div className="flex items-center justify-between gap-2 px-5 py-3 border-t border-[var(--ud-surface-divider)] bg-[var(--ud-surface-subtle)] text-[11.5px] text-[var(--ud-surface-muted)] shrink-0">
          <span className="inline-flex items-center gap-1.5">
            <Lock className="w-3 h-3 shrink-0" />
            Direct sync · encrypted with AES-256-GCM
          </span>
          <span className="text-[var(--ud-surface-muted)] font-medium hidden sm:inline">0 server storage</span>
        </div>
      </div>
    </div>
  );

  return typeof document !== 'undefined' ? createPortal(modalContent, document.body) : modalContent;
}
