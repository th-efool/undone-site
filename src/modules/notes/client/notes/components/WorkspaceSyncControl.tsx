'use client';

import React, { useState, useEffect, useCallback, useRef } from 'react';
import { Loader2, Settings } from 'lucide-react';
import { SyncStatusBadge } from '@/src/modules/notes/client/personal-workspace/ui/sync-status-badge';
import { ConnectGitHubModal, Github } from '@/src/modules/notes/client/personal-workspace/ui/connect-github-modal';
import { getLocalWorkspace } from '@/src/modules/notes/client/personal-workspace/local/facade';
import { SyncCoordinator } from '@/src/modules/notes/client/personal-workspace/sync/coordinator';
import { acquireSyncLeadership } from '@/src/modules/notes/client/personal-workspace/sync/leader';
import { describeConnectError, openGitHubConnectPopup } from '@/src/modules/notes/client/personal-workspace/github/connect-popup';
import type { SyncSummary } from '@/src/modules/notes/shared/personal-workspace/contracts';
import { ConflictPanel, type ConflictChoice } from '@/src/modules/notes/client/personal-workspace/ui/conflict-panel';
import type { RecoverableRecordConflict } from '@/src/modules/notes/client/personal-workspace/local/repository';
import { notesRepository } from '../repositories/notes.repository';
import type { NotesStateEntity } from '../models/notes.models';

interface GitHubStatusInfo {
  connected: boolean;
  unavailable?: boolean;
  /** Why a connection that is still saved is not used. */
  notice?: string;
  repoFullName?: string;
  defaultBranch?: string;
  isPrivate?: boolean;
  installationId?: string | null;
  manageUrl?: string | null;
  authType?: 'github_app' | 'pat' | 'oauth';
}

const DEFAULT_SYNC_SUMMARY: SyncSummary = {
  status: 'offline',
  pendingMutations: 0,
  lastSyncedAt: null,
  conflictCount: 0,
};

export function WorkspaceSyncControl({
  userId,
  isSavingLocal = false,
}: {
  userId?: string | null;
  isSavingLocal?: boolean;
}) {
  const activeUserId = userId || 'local-user';
  const [githubStatus, setGithubStatus] = useState<GitHubStatusInfo | null>(null);
  const githubStatusRef = useRef<GitHubStatusInfo | null>(null);
  githubStatusRef.current = githubStatus;
  const [syncSummary, setSyncSummary] = useState<SyncSummary>(DEFAULT_SYNC_SUMMARY);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [isOAuthLoading, setIsOAuthLoading] = useState(false);
  const [oauthError, setOauthError] = useState<string | null>(null);
  const coordinatorRef = useRef<SyncCoordinator | null>(null);
  const coordinatorUnsubscribeRef = useRef<(() => void) | null>(null);
  const localCommitUnsubscribeRef = useRef<(() => void) | null>(null);
  const commitSyncTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const bootstrapPromiseRef = useRef<Promise<void> | null>(null);
  const leadershipReleaseRef = useRef<(() => void) | null>(null);
  const [conflicts, setConflicts] = useState<RecoverableRecordConflict[]>([]);

  const handleResolveConflict = useCallback(
    async (conflictId: string, choice: ConflictChoice) => {
      const facade = getLocalWorkspace(activeUserId);
      await facade.resolveConflict(conflictId, choice);
      setConflicts(await facade.listConflicts());
    },
    [activeUserId],
  );

  // 1. Fetch remote GitHub connection status
  const fetchStatus = useCallback(async () => {
    try {
      const res = await fetch('/api/personal-workspace/github/status');
      if (res.ok) {
        const data = (await res.json()) as GitHubStatusInfo;
        setGithubStatus(data);
        if (data.notice) setOauthError(data.notice);
        return data;
      } else {
        const fallback: GitHubStatusInfo = { connected: false, unavailable: res.status >= 500 };
        setGithubStatus(fallback);
        return fallback;
      }
    } catch {
      const fallback: GitHubStatusInfo = { connected: false, unavailable: true };
      setGithubStatus(fallback);
      return fallback;
    }
  }, []);

  const bootstrapWorkspace = useCallback((facade: ReturnType<typeof getLocalWorkspace>) => {
    if (!bootstrapPromiseRef.current) {
      bootstrapPromiseRef.current = (async () => {
        // notesRepository.load() performs the one-time legacy import into IndexedDB.
        await facade.open({ userId: activeUserId });
      })().catch((error) => {
        bootstrapPromiseRef.current = null;
        throw error;
      });
    }
    return bootstrapPromiseRef.current;
  }, [activeUserId]);

  const startCoordinator = useCallback((facade: ReturnType<typeof getLocalWorkspace>) => {
    if (coordinatorRef.current) return coordinatorRef.current;
    const coordinator = new SyncCoordinator(facade.getRepository(), { autoSyncIntervalMs: 60000 });
    coordinatorRef.current = coordinator;
    coordinatorUnsubscribeRef.current = coordinator.subscribe((summary) => setSyncSummary(summary));
    // Only the leader tab syncs automatically (S9). Follower commits reach it through the
    // workspace channel as external changes.
    leadershipReleaseRef.current = acquireSyncLeadership(activeUserId, () => {
      const requestSync = () => {
        if (commitSyncTimerRef.current) clearTimeout(commitSyncTimerRef.current);
        commitSyncTimerRef.current = setTimeout(() => {
          commitSyncTimerRef.current = null;
          void coordinator.syncNow();
        }, 1500);
      };
      const unsubscribeSave = facade.getRepository().onSaveSuccess(requestSync);
      const unsubscribeExternal = facade.onExternalChange(requestSync);
      localCommitUnsubscribeRef.current = () => {
        unsubscribeSave();
        unsubscribeExternal();
      };
      coordinator.startAutoSync();
      void coordinator.syncNow();
    });
    return coordinator;
  }, [activeUserId]);

  const stopCoordinator = useCallback(() => {
    leadershipReleaseRef.current?.();
    leadershipReleaseRef.current = null;
    coordinatorUnsubscribeRef.current?.();
    coordinatorUnsubscribeRef.current = null;
    localCommitUnsubscribeRef.current?.();
    localCommitUnsubscribeRef.current = null;
    if (commitSyncTimerRef.current) clearTimeout(commitSyncTimerRef.current);
    commitSyncTimerRef.current = null;
    coordinatorRef.current?.dispose();
    coordinatorRef.current = null;
  }, []);

  const connectCoordinator = useCallback(async () => {
    const facade = getLocalWorkspace(activeUserId);
    await bootstrapWorkspace(facade);
    const remote = await fetchStatus();
    if (remote.connected || remote.unavailable) {
      startCoordinator(facade);
    } else {
      const localSummary = await facade.getSyncSummary();
      setSyncSummary({
        ...localSummary,
        status: localSummary.pendingMutations > 0 ? 'queued' : 'offline',
      });
    }
  }, [activeUserId, bootstrapWorkspace, fetchStatus, startCoordinator]);

  const handleNewGitHubConnection = useCallback(async (info: { repoFullName: string }) => {
    const facade = getLocalWorkspace(activeUserId);
    setGithubStatus({ connected: true, repoFullName: info.repoFullName });
    setIsOAuthLoading(true);
    setOauthError(null);
    let shouldDisconnectOnError = false;
    try {
      await bootstrapWorkspace(facade);

      // 1. Gracefully fetch legacy server notes if available (tolerate 401/500/offline)
      let legacyState: NotesStateEntity = {
        notebooks: [],
        notes: [],
        selectedNotebookId: null,
        selectedNoteId: null,
        notebookSort: 'manual',
        noteSort: 'manual',
        filter: 'all',
      };
      try {
        const legacyResponse = await fetch('/api/workspace/notes');
        if (legacyResponse.ok) {
          const rawLegacyState: unknown = await legacyResponse.json().catch(() => null);
          if (
            rawLegacyState &&
            typeof rawLegacyState === 'object' &&
            Array.isArray((rawLegacyState as NotesStateEntity).notes) &&
            Array.isArray((rawLegacyState as NotesStateEntity).notebooks)
          ) {
            legacyState = rawLegacyState as NotesStateEntity;
          }
        }
      } catch {
        // Non-fatal: continue with local IndexedDB state
      }

      // 2. Inspect remote GitHub repository state
      const response = await fetch('/api/personal-workspace/github/pull');
      const remote = (await response.json().catch(() => ({}))) as {
        manifest?: { workspaceId?: string } | null;
        notebooks?: unknown[];
        notes?: unknown[];
        assets?: unknown[];
        schedules?: unknown[];
        error?: string;
      };
      if (response.status === 409) {
        shouldDisconnectOnError = true;
        throw new Error(remote.error || 'That repository is already bound to a different Undone account. Your local notes were not synced.');
      }
      if (!response.ok) {
        throw new Error(remote.error || `Could not inspect ${info.repoFullName} (HTTP ${response.status})`);
      }

      // 3. Merge any legacy server records additively into LocalWorkspace before starting sync
      const legacyCounts = {
        notebooks: Array.isArray(legacyState.notebooks) ? legacyState.notebooks.length : 0,
        notes: Array.isArray(legacyState.notes) ? legacyState.notes.length : 0,
      };
      if (legacyCounts.notebooks || legacyCounts.notes) {
        try {
          await notesRepository.mergeLegacyServerState(legacyState, activeUserId);
        } catch (mergeErr) {
          console.warn('[WorkspaceSyncControl] Non-fatal legacy merge notice:', mergeErr);
        }
      }

      await fetchStatus();
      startCoordinator(facade);
    } catch (error) {
      if (shouldDisconnectOnError) {
        const undone = await fetch('/api/personal-workspace/github/disconnect', { method: 'POST' }).catch(() => null);
        if (undone?.ok) setGithubStatus({ connected: false });
      }
      setOauthError(error instanceof Error ? error.message : String(error));
    } finally {
      setIsOAuthLoading(false);
    }
  }, [activeUserId, bootstrapWorkspace, fetchStatus, startCoordinator]);

  // 2. Setup LocalWorkspace and SyncCoordinator
  useEffect(() => {
    let isMounted = true;
    const facade = getLocalWorkspace(activeUserId);

    void bootstrapWorkspace(facade)
      .then(async () => {
        if (!isMounted) return;

        const localSummary = await facade.getSyncSummary();
        const initialConflicts = await facade.listConflicts();
        if (isMounted) {
          setSyncSummary(localSummary);
          setConflicts(initialConflicts);
        }

        // Check remote GitHub status
        const remote = await fetchStatus();
        if (!isMounted) return;

        if (remote.connected || remote.unavailable) {
          startCoordinator(facade);
        } else {
          setSyncSummary((prev) => ({
            ...prev,
            status: prev.pendingMutations > 0 ? 'queued' : 'offline',
          }));
        }
      })
      .catch((err) => {
        console.warn('[WorkspaceSyncControl] Local workspace error:', err);
      });

    // Handle return from the full-page connect flow (?github_connected=true) or a GitHub
    // settings visit (?github=reconnect). Status is fetched on mount, so only tidy the URL.
    if (
      typeof window !== 'undefined' &&
      (window.location.search.includes('github_connected=true') || window.location.search.includes('github='))
    ) {
      const newUrl = window.location.pathname;
      window.history.replaceState({}, '', newUrl);
    }

    // Auto-resume & Focus re-verification when returning from external GitHub tab
    const handleWindowFocus = () => {
      if (typeof document !== 'undefined' && document.visibilityState === 'visible') {
        void fetchStatus();
      }
    };

    window.addEventListener('focus', handleWindowFocus);
    window.addEventListener('visibilitychange', handleWindowFocus);

    // Subscribe to local mutations
    const unsubscribe = facade.subscribe(async () => {
      if (!isMounted) return;
      try {
        const summary = coordinatorRef.current
          ? await coordinatorRef.current.getSummary()
          : await facade.getSyncSummary();
        const nextConflicts = await facade.listConflicts();
        if (isMounted) {
          setSyncSummary(summary);
          setConflicts(nextConflicts);
        }
      } catch {}
    });

    return () => {
      isMounted = false;
      window.removeEventListener('focus', handleWindowFocus);
      window.removeEventListener('visibilitychange', handleWindowFocus);
      unsubscribe();
      if (coordinatorRef.current) {
        stopCoordinator();
      }
      bootstrapPromiseRef.current = null;
    };
  }, [activeUserId, bootstrapWorkspace, fetchStatus, startCoordinator, stopCoordinator]);

  // GitHub App installation flow: opens GitHub's native repo picker popup.
  // GitHub renders: account selector → repo access selector → permission breakdown → "Install & Authorize"
  const handle1ClickConnect = useCallback(() => {
    setIsOAuthLoading(true);
    setOauthError(null);

    openGitHubConnectPopup('/api/personal-workspace/github/app/install', {
      onSuccess: (message) => {
        const resolvedRepo = message.repoFullName || 'undone-notes';
        setGithubStatus({ connected: true, repoFullName: resolvedRepo });
        setIsOAuthLoading(false);
        setOauthError(null);
        void handleNewGitHubConnection({ repoFullName: resolvedRepo });
      },
      onError: (message) => {
        setOauthError(describeConnectError(message.error));
        setIsOAuthLoading(false);
      },
      onClosedWithoutResult: () => {
        // The result message can be lost when GitHub severs window.opener. Ask the server:
        // if the connection was saved, finish the same post-connect steps as a success.
        void (async () => {
          const wasConnected = githubStatusRef.current?.connected === true;
          const status = await fetchStatus();
          setIsOAuthLoading(false);
          if (status.connected && !wasConnected && status.repoFullName) {
            void handleNewGitHubConnection({ repoFullName: status.repoFullName });
          }
        })();
      },
    });
  }, [fetchStatus, handleNewGitHubConnection]);

  // Export recovery backup bundle
  const handleExportRecovery = useCallback(async () => {
    const facade = getLocalWorkspace(activeUserId);
    const blob = await facade.exportRecoveryBundle();
    if (typeof window !== 'undefined' && typeof document !== 'undefined') {
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      const dateStr = new Date().toISOString().replace(/[:.]/g, '-');
      a.download = `undone-notes-backup-${dateStr}.json`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    }
  }, [activeUserId]);

  // Trigger manual sync
  const handleSyncNow = useCallback(async () => {
    if (coordinatorRef.current) {
      await coordinatorRef.current.syncNow();
    } else {
      await connectCoordinator();
    }
  }, [connectCoordinator]);

  const isConnected = Boolean(githubStatus?.connected);

  return (
    <div className="flex items-center gap-1.5">
      {/* 1. Connect GitHub Button: shown only when not connected */}
      {!isConnected && (
        <div className="inline-flex items-center rounded-[10px] hover:bg-[#f5f1ea]/6 transition-colors">
          <button
            type="button"
            onClick={handle1ClickConnect}
            disabled={isOAuthLoading}
            className="inline-flex items-center gap-1.5 h-8 px-2.5 text-[#9a978f] hover:text-[#f5f1ea] text-[13px] font-medium transition-all cursor-pointer disabled:opacity-60"
            title="Connect GitHub: 1-click authorize & select repository"
            data-testid="connect-github-btn"
          >
            {isOAuthLoading ? (
              <>
                <Loader2 className="w-3.5 h-3.5 animate-spin text-[#9a978f] shrink-0" />
                <span>Connecting...</span>
              </>
            ) : (
              <>
                <Github className="w-3.5 h-3.5 shrink-0" />
                <span>Connect GitHub</span>
              </>
            )}
          </button>
          <button
            type="button"
            onClick={() => setIsModalOpen(true)}
            className="h-8 px-2 text-[#9a978f] hover:text-[#f5f1ea] text-[13px] transition-colors cursor-pointer"
            title="Manual repository settings or personal access token"
            aria-label="GitHub settings & manual token setup"
            data-testid="github-settings-btn"
          >
            <Settings className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* 2. Unified Icon-Only Button:
          - When connected: Always rendered as a single pure icon button for GitHub + sync status.
          - When disconnected: Rendered as pure icon button if there are queued changes, saving activity, or errors.
      */}
      <ConflictPanel conflicts={conflicts} onResolve={handleResolveConflict} />

      {(isConnected || syncSummary.pendingMutations > 0 || isSavingLocal || syncSummary.status === 'saving_locally') && (
        <SyncStatusBadge
          summary={syncSummary}
          iconOnly={true}
          isSavingLocal={isSavingLocal}
          repoFullName={githubStatus?.repoFullName}
          installationId={githubStatus?.installationId}
          manageUrl={githubStatus?.manageUrl}
          authType={githubStatus?.authType}
          onSyncNow={handleSyncNow}
          onReconnect={() => setIsModalOpen(true)}
          onOpenSettings={() => setIsModalOpen(true)}
          onExportRecovery={handleExportRecovery}
          className="shrink-0"
        />
      )}

      {/* Error Toast if OAuth fails */}
      {oauthError && !isConnected && (
        <div
          role="alert"
          className="fixed bottom-4 right-4 z-50 p-3.5 rounded-2xl bg-[#1b1b1e] border border-[#f5f1ea]/8 text-[#ff8b80] text-[13px] shadow-2xl flex items-center gap-2.5 max-w-sm transition-opacity duration-200"
        >
          <span className="flex-1">{oauthError}</span>
          <button
            type="button"
            onClick={() => setOauthError(null)}
            className="p-1 text-[#ff8b80] hover:text-[#f5f1ea]"
            aria-label="Dismiss error"
          >
            ×
          </button>
        </div>
      )}

      {/* 3. GitHub Workspace Settings Modal */}
      <ConnectGitHubModal
        isOpen={isModalOpen}
        onClose={() => {
          setIsModalOpen(false);
          fetchStatus();
        }}
        isConnected={isConnected}
        initialRepo={githubStatus?.repoFullName || ''}
        manageUrl={githubStatus?.manageUrl}
        installationId={githubStatus?.installationId}
        authType={githubStatus?.authType}
        onCheckAccess={async () => {
          await fetchStatus();
        }}
        isSyncing={syncSummary.status === 'syncing'}
        lastSyncedAt={syncSummary.lastSyncedAt}
        onSyncNow={handleSyncNow}
        onExportBackup={handleExportRecovery}
        onConnected={({ repoFullName }) => {
          void handleNewGitHubConnection({ repoFullName });
        }}
        onDisconnected={() => {
          setGithubStatus({ connected: false });
          stopCoordinator();
          setSyncSummary((prev) => ({
            ...prev,
            status: 'offline',
          }));
        }}
      />
    </div>
  );
}
