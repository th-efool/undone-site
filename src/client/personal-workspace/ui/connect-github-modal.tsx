'use client';

import { useFailureToast } from '@/src/client/hooks/useFailureToast';
import { describeConnectError, openGitHubConnectPopup } from '../github/connect-popup';
import React, { useState, useEffect, useCallback } from 'react';
import {
  Lock,
  Loader2,
  X,
  ExternalLink,
  RefreshCw,
  Download,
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
  isSyncing?: boolean;
  lastSyncedAt?: number | string | null;
  manageUrl?: string | null;
  installationId?: string | null;
  authType?: 'github_app' | 'pat' | 'oauth';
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
  isSyncing = false,
  lastSyncedAt,
  manageUrl,
  installationId,
  authType,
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
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm transition-opacity duration-200"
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
        className="w-full max-w-md overflow-hidden rounded-2xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 shadow-2xl text-zinc-900 dark:text-zinc-100 transition-all"
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-zinc-100 dark:border-zinc-800/80 px-6 py-4">
          <div className="flex items-center gap-2.5">
            <div className="p-2 rounded-lg bg-zinc-100 dark:bg-zinc-800 text-zinc-800 dark:text-zinc-200">
              <Github className="w-5 h-5" />
            </div>
            <div>
              <h2 id="connect-github-title" className="text-base font-semibold leading-none">
                {connected ? 'GitHub Sync Settings' : 'Connect GitHub'}
              </h2>
              <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-1">
                {connected
                  ? 'Manage versioned synchronization'
                  : 'Local-first backup and version control'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={isLoading}
            aria-label="Close dialog"
            className="rounded-lg p-1.5 text-zinc-400 hover:text-zinc-600 dark:hover:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors disabled:opacity-50 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* VIEW 1: Already Connected Dashboard */}
        {connected ? (
          <div className="p-6 space-y-5">
            {/* Connected Banner / Account Card */}
            <div
              className="p-4 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800/60 text-emerald-900 dark:text-emerald-200 space-y-3"
              data-testid="connected-banner"
            >
              <div className="flex items-start justify-between">
                <div className="flex items-center gap-2.5">
                  <div className="p-2 rounded-lg bg-emerald-100 dark:bg-emerald-900/60 text-emerald-700 dark:text-emerald-300">
                    <ShieldCheck className="w-5 h-5" />
                  </div>
                  <div>
                    <h3 className="text-sm font-semibold">Repository Connected</h3>
                    <p className="text-xs text-emerald-700 dark:text-emerald-400">
                      Private snapshot repository linked
                    </p>
                  </div>
                </div>
                <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[11px] font-medium bg-emerald-100 dark:bg-emerald-900/80 text-emerald-800 dark:text-emerald-300">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
                  Active
                </span>
              </div>

              <div className="flex items-center justify-between p-2.5 rounded-lg bg-white/70 dark:bg-zinc-900/80 border border-emerald-200/60 dark:border-emerald-800/40 font-mono text-xs">
                <span className="truncate font-medium">{connectedRepo || repoFullName}</span>
                <div className="flex items-center gap-2 shrink-0 ml-2">
                  <a
                    href={`https://github.com/${connectedRepo || repoFullName}`}
                    target="_blank"
                    rel="noreferrer noopener"
                    className="inline-flex items-center gap-1 text-[11px] text-emerald-600 dark:text-emerald-400 hover:underline"
                  >
                    <span>View</span>
                    <ExternalLink className="w-3 h-3" />
                  </a>
                </div>
              </div>

              {/* Distinct "Manage Repository Access on GitHub" Action Card */}
              {effectiveManageUrl ? (
                <div className="p-3 rounded-lg bg-zinc-100/70 dark:bg-zinc-800/50 border border-zinc-200/70 dark:border-zinc-700/60 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-zinc-800 dark:text-zinc-200 flex items-center gap-1.5">
                      <Settings className="w-3.5 h-3.5 text-zinc-500" />
                      GitHub App Access
                    </span>
                    <a
                      href={effectiveManageUrl}
                      target="_blank"
                      rel="noreferrer noopener"
                      className="inline-flex items-center gap-1 text-xs font-medium text-indigo-600 dark:text-indigo-400 hover:underline"
                      data-testid="link-manage-access"
                    >
                      <span>Configure on GitHub</span>
                      <ExternalLink className="w-3 h-3" />
                    </a>
                  </div>
                  <p className="text-[11px] text-zinc-500 dark:text-zinc-400 leading-snug">
                    Add or remove repositories granted to Undone in your GitHub App installation settings.
                  </p>
                </div>
              ) : authType === 'pat' ? (
                <div className="p-2.5 rounded-lg bg-zinc-100/60 dark:bg-zinc-800/40 border border-zinc-200/60 dark:border-zinc-700/40 text-[11px] text-zinc-600 dark:text-zinc-400">
                  Connected via Personal Access Token.{' '}
                  <a
                    href="https://github.com/settings/tokens"
                    target="_blank"
                    rel="noreferrer noopener"
                    className="text-indigo-600 dark:text-indigo-400 hover:underline inline-flex items-center gap-0.5"
                  >
                    Manage PATs <ExternalLink className="w-2.5 h-2.5" />
                  </a>
                </div>
              ) : null}

              {lastSyncedAt ? (
                <p className="text-[11px] text-emerald-700/80 dark:text-emerald-400/80">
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
                className="flex items-center justify-center gap-2 p-3 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-800/50 hover:bg-zinc-100 dark:hover:bg-zinc-800 text-zinc-800 dark:text-zinc-200 text-xs font-medium transition-colors disabled:opacity-50 cursor-pointer shadow-xs"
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
                className="flex items-center justify-center gap-2 p-3 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-800/50 hover:bg-zinc-100 dark:hover:bg-zinc-800 text-zinc-800 dark:text-zinc-200 text-xs font-medium transition-colors cursor-pointer shadow-xs"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Export Backup</span>
              </button>
            </div>

            {/* Security Note */}
            <div className="flex items-center gap-1.5 text-[11px] text-zinc-400 dark:text-zinc-500">
              <Lock className="w-3 h-3 shrink-0" />
              <span>Tokens and session data are encrypted at rest with AES-GCM.</span>
            </div>

            {/* Bottom Actions with Disconnect Confirmation */}
            <div className="flex items-center justify-between pt-3 border-t border-zinc-100 dark:border-zinc-800">
              {isConfirmingDisconnect ? (
                <div className="flex items-center gap-2">
                  <span className="text-xs text-rose-600 dark:text-rose-400 font-medium">
                    Disconnect sync?
                  </span>
                  <button
                    type="button"
                    onClick={handleDisconnect}
                    disabled={isLoading}
                    data-testid="btn-disconnect-confirm"
                    className="px-2.5 py-1 text-xs font-medium text-white bg-rose-600 hover:bg-rose-700 rounded-md transition-colors cursor-pointer"
                  >
                    Yes, Disconnect
                  </button>
                  <button
                    type="button"
                    onClick={() => setIsConfirmingDisconnect(false)}
                    className="px-2 py-1 text-xs text-zinc-600 dark:text-zinc-400 hover:underline cursor-pointer"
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
                  className="px-3.5 py-2 text-xs font-medium text-rose-600 dark:text-rose-400 bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-900/50 hover:bg-rose-100 dark:hover:bg-rose-900/50 rounded-lg transition-colors disabled:opacity-50 flex items-center gap-1.5 cursor-pointer"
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
                    className="px-3 py-2 text-xs font-medium text-zinc-700 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800 rounded-lg transition-colors cursor-pointer flex items-center gap-1"
                  >
                    <RefreshCw className={`w-3 h-3 ${isCheckingAccess ? 'animate-spin' : ''}`} />
                    Check Access
                  </button>
                ) : null}

                <button
                  type="button"
                  onClick={onClose}
                  disabled={isLoading}
                  data-testid="btn-close"
                  className="px-4 py-2 text-xs font-medium text-zinc-700 dark:text-zinc-300 bg-zinc-100 dark:bg-zinc-800 hover:bg-zinc-200 dark:hover:bg-zinc-700 rounded-lg transition-colors cursor-pointer"
                >
                  Close
                </button>
              </div>
            </div>
          </div>
        ) : (
          /* VIEW 2: Connect through the GitHub App (the only supported connection method). */
          <div className="p-6 space-y-4">
            <div className="p-4 rounded-xl bg-gradient-to-br from-indigo-50/70 via-zinc-50 to-zinc-100 dark:from-indigo-950/30 dark:via-zinc-800/60 dark:to-zinc-800/30 border border-indigo-200/60 dark:border-indigo-800/40 space-y-3.5 shadow-xs">
              <div className="flex items-start gap-3">
                <div className="p-2.5 rounded-xl bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-900 shrink-0 shadow-xs">
                  <Github className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">Connect with GitHub</h3>
                  <p className="text-xs text-zinc-600 dark:text-zinc-400 mt-1 leading-relaxed">
                    Install the Undone GitHub App on one private repository. Your notes sync there; no tokens to copy.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={handleOAuthConnect}
                disabled={isOAuthLoading}
                data-testid="btn-oauth-connect"
                className="w-full py-2.5 px-4 text-xs font-semibold text-white bg-zinc-900 hover:bg-zinc-800 dark:bg-zinc-100 dark:text-zinc-900 dark:hover:bg-white rounded-xl shadow-sm transition-all flex items-center justify-center gap-2 disabled:opacity-50 cursor-pointer"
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
            </div>
            <div className="flex items-center justify-end pt-3 border-t border-zinc-100 dark:border-zinc-800">
              <button
                type="button"
                onClick={onClose}
                data-testid="btn-close"
                className="px-3.5 py-2 text-xs font-medium text-zinc-700 dark:text-zinc-300 bg-zinc-100 dark:bg-zinc-800 hover:bg-zinc-200 dark:hover:bg-zinc-700 rounded-lg transition-colors cursor-pointer"
              >
                Close
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
