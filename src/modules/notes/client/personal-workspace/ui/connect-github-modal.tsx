'use client';

import { useFailureToast } from '@/src/client/hooks/useFailureToast';
import { describeConnectError, openGitHubConnectPopup } from '../github/connect-popup';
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
} from 'lucide-react';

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
  const [localFolderNote, setLocalFolderNote] = useState<string | null>(null);
  const canPickFolder = typeof window !== 'undefined' && 'showDirectoryPicker' in window;

  const handleSaveToLocalFolder = async () => {
    try {
      const picker = (window as unknown as {
        showDirectoryPicker: (opts?: { mode?: string }) => Promise<{
          name: string;
          getFileHandle: (name: string, opts?: { create?: boolean }) => Promise<{
            createWritable: () => Promise<{ write: (data: Blob) => Promise<void>; close: () => Promise<void> }>;
          }>;
        }>;
      }).showDirectoryPicker;
      const dir = await picker({ mode: 'readwrite' });
      const { LocalWorkspace } = await import('../local/facade');
      const ws = new LocalWorkspace(userId || 'local-user');
      const blob = await ws.exportRecoveryBundle();
      const file = await dir.getFileHandle('undone-notes-backup.json', { create: true });
      const writable = await file.createWritable();
      await writable.write(blob);
      await writable.close();
      setLocalFolderNote(`Saved to “${dir.name}/undone-notes-backup.json”.`);
    } catch (err) {
      if ((err as { name?: string })?.name === 'AbortError') return;
      setLocalFolderNote('Could not write to that folder — use Download a backup instead.');
    }
  };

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

  if (!isOpen) {
    return null;
  }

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
        className="w-full max-w-[440px] overflow-hidden rounded-3xl bg-[#17171a] border border-[#f5f1ea]/8 shadow-2xl text-[#f5f1ea]"
      >
        {/* Header */}
        <div className="flex items-center justify-between px-6 pt-5">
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

        {/* VIEW 1: Already Connected Dashboard */}
        {connected ? (
          <div className="p-6 space-y-5">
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

              <div className="flex items-center justify-between p-2.5 rounded-lg bg-[#17171a] border border-[#f5f1ea]/8 text-[13px]">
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

            {/* Security Note */}
            <div className="flex items-center gap-1.5 text-xs text-[#9a978f]">
              <Lock className="w-3 h-3 shrink-0" />
              <span>Tokens and session data are encrypted at rest with AES-GCM.</span>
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
          /* VIEW 2: Connect through the GitHub App (the only supported connection method). */
          <div className="p-6 space-y-4">
            <p className="text-sm text-[#9a978f] leading-relaxed">
              Your notes go into a private GitHub repository that you pick. Anybody who can open it can read them.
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
            {onExportBackup && (
              <div className="pt-3 mt-1 border-t border-[#f5f1ea]/8 space-y-2">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-[#9a978f]">
                  Local offline backup
                </p>
                <div className="flex flex-col gap-2">
                  <button
                    type="button"
                    onClick={() => void onExportBackup()}
                    className="w-full h-10 px-4 text-sm font-medium text-[#f5f1ea] bg-[#f5f1ea]/6 hover:bg-[#f5f1ea]/10 rounded-full transition-colors flex items-center justify-center gap-2 cursor-pointer"
                  >
                    <Download className="w-4 h-4" />
                    <span>Download a backup</span>
                  </button>
                  {canPickFolder && (
                    <button
                      type="button"
                      onClick={() => void handleSaveToLocalFolder()}
                      className="w-full h-10 px-4 text-sm font-medium text-[#d8d5ce] border border-[#f5f1ea]/10 hover:bg-[#f5f1ea]/8 rounded-full transition-colors flex items-center justify-center gap-2 cursor-pointer"
                    >
                      <FolderOpen className="w-4 h-4" />
                      <span>Save to a local folder</span>
                    </button>
                  )}
                  {localFolderNote && (
                    <p className="text-xs text-[#9a968e] text-center">{localFolderNote}</p>
                  )}
                </div>
              </div>
            )}
            <div className="pt-3 mt-1 border-t border-[#f5f1ea]/8 space-y-1.5">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-[#9a978f]">
                Bring your own media storage (soon)
              </p>
              <div className="flex items-center justify-between text-xs text-[#9a968e] py-1">
                <span className="inline-flex items-center gap-1.5"><HardDrive className="w-3.5 h-3.5" /> Google Drive (drive.file · 15 GB free)</span>
                <span className="px-2 py-0.5 rounded-full bg-[#f5f1ea]/6 text-[10.5px]">Planned</span>
              </div>
              <div className="flex items-center justify-between text-xs text-[#9a968e] py-1">
                <span className="inline-flex items-center gap-1.5"><HardDrive className="w-3.5 h-3.5" /> Cloudflare R2 / S3 bucket (10 GB free)</span>
                <span className="px-2 py-0.5 rounded-full bg-[#f5f1ea]/6 text-[10.5px]">Planned</span>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
