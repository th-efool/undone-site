'use client';

import React, { useState, useRef, useEffect, useId } from 'react';
import clsx from 'clsx';
import {
  Loader2,
  Check,
  CloudUpload,
  Cloud,
  CloudCheck,
  CloudOff,
  AlertTriangle,
  Key,
  AlertCircle,
  X,
  Download,
  RefreshCw,
  ExternalLink,
  Settings,
} from 'lucide-react';
import type { SyncSummary } from '@/src/modules/notes/shared/personal-workspace/contracts';

export interface SyncStatusBadgeProps {
  summary: SyncSummary;
  onExportRecovery?: () => void;
  onReconnect?: () => void;
  onResolveConflict?: () => void;
  isDirty?: boolean;
  hasUnsavedBuffer?: boolean;
  className?: string;
  repoFullName?: string | null;
  installationId?: string | null;
  manageUrl?: string | null;
  authType?: 'github_app' | 'pat' | 'oauth';
  onSyncNow?: () => void | Promise<void>;
  onDisconnect?: () => void | Promise<void>;
  iconOnly?: boolean;
  /** Shown beside the icon when there is only an icon. */
  words?: string;
  isSavingLocal?: boolean;
  onOpenSettings?: () => void;
}

export function formatLastSyncedAt(iso: string | null | undefined): string {
  if (!iso) return 'Never';
  const date = new Date(iso);
  if (isNaN(date.getTime())) return 'Never';

  const now = Date.now();
  const diffMs = now - date.getTime();
  if (diffMs < 0) return 'Just now';
  const diffSec = Math.floor(diffMs / 1000);
  if (diffSec < 5) return 'Just now';
  if (diffSec < 60) return `${diffSec}s ago`;
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHours = Math.floor(diffMin / 60);
  if (diffHours < 24) return `${diffHours}h ago`;
  const diffDays = Math.floor(diffHours / 24);
  if (diffDays < 7) return `${diffDays}d ago`;

  return date.toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

interface StatusConfig {
  label: string;
  description: string;
  icon: React.ReactNode;
  badgeClass: string;
  dotClass?: string;
  roleIconClass?: string;
}

export function getStatusConfig(summary: SyncSummary): StatusConfig {
  const { status, pendingMutations } = summary;

  switch (status) {
    case 'saving_locally':
      return {
        label: 'Saving locally...',
        description: 'Saving changes to local IndexedDB storage on this device.',
        icon: (
          <div className="flex items-center gap-1">
            <span
              className="inline-block w-1.5 h-1.5 rounded-full bg-[#9a978f] animate-pulse"
              data-testid="status-dot"
            />
            <Loader2
              className="w-3.5 h-3.5 animate-spin text-[#9a978f]"
              data-testid="icon-saving_locally"
            />
          </div>
        ),
        badgeClass:
          'text-amber-300 bg-[#f5f1ea]/6 border-[#f5f1ea]/8',
      };

    case 'saved_locally':
      return {
        label: 'Saved on this device',
        description: 'All changes are committed to local IndexedDB storage.',
        icon: (
          <Check
            className="w-3.5 h-3.5 text-[#c9c5bc]"
            data-testid="icon-saved_locally"
          />
        ),
        badgeClass:
          'text-[#9a978f] bg-transparent border-transparent hover:border-[#f5f1ea]/8 hover:bg-[#f5f1ea]/12 hover:text-[#f5f1ea]',
      };

    case 'queued':
      return {
        label: `Changes queued (${pendingMutations ?? 0})`,
        description: 'Local changes are committed and queued for GitHub sync.',
        icon: (
          <CloudUpload
            className="w-3.5 h-3.5 text-[#f5f1ea]"
            data-testid="icon-queued"
          />
        ),
        badgeClass:
          'text-[#f5f1ea] bg-[#f5f1ea]/6 border-[#f5f1ea]/8',
      };

    case 'syncing':
      return {
        label: 'Syncing with GitHub...',
        description: 'Syncing committed local changes with your GitHub repository.',
        icon: (
          <Cloud
            className="w-3.5 h-3.5 text-[#f5f1ea] animate-pulse"
            data-testid="icon-syncing"
          />
        ),
        badgeClass:
          'text-[#f5f1ea] bg-[#f5f1ea] border-[#f5f1ea]/8',
      };

    case 'synced':
      return {
        label: 'Synced',
        description: 'All notes and assets are fully synchronized with GitHub.',
        icon: (
          <CloudCheck
            className="w-3.5 h-3.5 text-[#f5f1ea]"
            data-testid="icon-synced"
          />
        ),
        badgeClass:
          'text-[#9a978f] bg-transparent border-transparent hover:border-[#f5f1ea]/8 hover:bg-[#f5f1ea]/12 hover:text-[#f5f1ea]',
      };

    case 'offline':
      return {
        label: 'Offline (saved locally)',
        description: 'Working offline. Your notes are safely stored on this device.',
        icon: (
          <CloudOff
            className="w-3.5 h-3.5 text-[#9a978f]"
            data-testid="icon-offline"
          />
        ),
        badgeClass:
          'text-[#9a978f] bg-transparent border-transparent hover:border-[#f5f1ea]/8 hover:bg-[#f5f1ea]/12 hover:text-[#f5f1ea]',
      };

    case 'conflict':
      return {
        label: 'Conflict detected',
        description: 'Remote GitHub changes conflict with local edits. Action required.',
        icon: (
          <AlertTriangle
            className="w-3.5 h-3.5 text-orange-400"
            data-testid="icon-conflict"
          />
        ),
        badgeClass:
          'text-orange-300 bg-[#f5f1ea]/6 border-[#f5f1ea]/8',
      };

    case 'reconnect_required':
      return {
        label: 'Reconnect required',
        description: 'GitHub credentials expired or revoked. Please reconnect.',
        icon: (
          <Key
            className="w-3.5 h-3.5 text-amber-400"
            data-testid="icon-reconnect_required"
          />
        ),
        badgeClass:
          'text-amber-300 bg-[#f5f1ea]/6 border-[#f5f1ea]/8',
      };

    case 'reconnecting':
      return {
        label: 'Reconnecting...',
        description: 'Attempting to reconnect to GitHub repository...',
        icon: (
          <Loader2
            className="w-3.5 h-3.5 animate-spin text-[#9a978f]"
            data-testid="icon-reconnecting"
          />
        ),
        badgeClass:
          'text-amber-300 bg-[#f5f1ea]/6 border-[#f5f1ea]/8',
      };

    case 'error': {
      const isRemoteSyncError =
        typeof summary.errorMessage === 'string' &&
        /remote|github|http \d+|status check|manifest|publish|pull|network/i.test(
          summary.errorMessage,
        );
      return {
        label: isRemoteSyncError ? 'Sync delayed (saved locally)' : 'Local save failed',
        description: isRemoteSyncError
          ? 'Local changes are committed on this device. GitHub sync will retry automatically.'
          : 'Failed to write changes to local storage. Working buffer is preserved.',
        icon: (
          <AlertCircle
            className="w-3.5 h-3.5 text-[#ff8b80]"
            data-testid="icon-error"
          />
        ),
        badgeClass:
          'text-[#ff8b80] bg-[#f5f1ea]/6 border-[#f5f1ea]/8',
      };
    }

    case 'idle':
    default:
      if (pendingMutations > 0) {
        return {
          label: `Changes queued (${pendingMutations})`,
          description: 'Local changes are committed and queued for GitHub sync.',
          icon: (
            <CloudUpload
              className="w-3.5 h-3.5 text-[#f5f1ea]"
              data-testid="icon-queued"
            />
          ),
          badgeClass:
            'text-[#f5f1ea] bg-[#f5f1ea]/6 border-[#f5f1ea]/8',
        };
      }
      return {
        label: 'Idle',
        description: 'Ready to edit notes. All local changes are up to date.',
        icon: (
          <Check
            className="w-3.5 h-3.5 text-[#9a978f]"
            data-testid="icon-idle"
          />
        ),
        badgeClass:
          'text-[#9a978f] bg-[#f5f1ea]/6 border-[#f5f1ea]/8',
      };
  }
}

export function SyncStatusBadge({
  summary,
  onExportRecovery,
  onReconnect,
  onResolveConflict,
  isDirty = false,
  hasUnsavedBuffer = false,
  className,
  repoFullName,
  installationId,
  manageUrl,
  authType,
  onSyncNow,
  onDisconnect,
  iconOnly = false,
  words,
  isSavingLocal = false,
  onOpenSettings,
}: SyncStatusBadgeProps) {
  const [isOpen, setIsOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const popoverId = useId();

  const dirty = isDirty || hasUnsavedBuffer;
  const config = getStatusConfig(summary);
  const effectiveManageUrl =
    manageUrl ||
    (installationId ? `https://github.com/settings/installations/${installationId}` : null);
  const effectiveIcon = isSavingLocal ? (
    <Loader2
      className="w-3.5 h-3.5 animate-spin text-[#9a978f]"
      data-testid="icon-saving_locally"
    />
  ) : (
    config.icon
  );
  const effectiveLabel = isSavingLocal ? 'Saving locally...' : config.label;
  const tooltipText = repoFullName ? `${effectiveLabel} · ${repoFullName}` : effectiveLabel;


  // Close popover on outside click or escape key
  useEffect(() => {
    if (!isOpen) return;

    const handleClickOutside = (event: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setIsOpen(false);
      }
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setIsOpen(false);
      }
    };

    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleKeyDown);

    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen]);

  const togglePopover = () => {
    setIsOpen((prev) => !prev);
  };

  const handleBadgeKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      togglePopover();
    }
  };

  return (
    <div
      ref={containerRef}
      className={clsx('relative inline-flex items-center text-[13px] font-medium', className)}
    >
      <div
        role="button"
        tabIndex={0}
        aria-expanded={isOpen}
        aria-haspopup="dialog"
        aria-controls={isOpen ? popoverId : undefined}
        aria-label={`Sync status: ${effectiveLabel}`}
        title={tooltipText}
        onClick={togglePopover}
        onKeyDown={handleBadgeKeyDown}
        className={clsx(
          iconOnly
            ? 'relative inline-flex items-center justify-center h-8 rounded-[10px] border border-transparent hover:border-[#f5f1ea]/8 bg-transparent hover:bg-[#f5f1ea]/12 text-[#9a978f] hover:text-[#f5f1ea] transition-colors cursor-pointer select-none'
            : 'group inline-flex items-center gap-1.5 h-[30px] px-2.5 rounded-[10px] border text-xs transition-all duration-150 cursor-pointer select-none',
          iconOnly && (words ? 'gap-1.5 px-2.5' : 'w-8 p-0'),
          !iconOnly && config.badgeClass,
        )}
        data-testid="sync-status-badge"
      >
        {effectiveIcon}
        {iconOnly && words && <span className="min-w-[58px] text-left">{words}</span>}
        {iconOnly && !words && summary.status === 'queued' && (summary.pendingMutations ?? 0) > 0 && (
          <span
            className="absolute top-1 right-1 w-1.5 h-1.5 rounded-full bg-[#f5f1ea] ring-2 ring-[#08090c]"
            data-testid="queued-mutation-dot"
          />
        )}
        {!iconOnly && <span className="font-medium tracking-tight">{config.label}</span>}

        {/* Status-specific direct trigger buttons on the badge (hidden in 30x30 iconOnly mode; available in popover) */}
        {!iconOnly && summary.status === 'error' && onExportRecovery && (
          <button
            type="button"
            data-testid="export-backup-btn"
            onClick={(e) => {
              e.stopPropagation();
              onExportRecovery();
            }}
            className="ml-1 px-1.5 py-0.5 rounded text-xs font-semibold bg-[#ff8b80] hover:bg-[#ff9f96] text-[#08090c] transition-colors cursor-pointer"
          >
            Export backup
          </button>
        )}

        {!iconOnly && summary.status === 'reconnect_required' && onReconnect && (
          <button
            type="button"
            data-testid="reconnect-trigger"
            onClick={(e) => {
              e.stopPropagation();
              onReconnect();
            }}
            className="ml-1 px-1.5 py-0.5 rounded text-xs font-semibold bg-amber-600 hover:bg-amber-700 text-[#f5f1ea] transition-colors cursor-pointer"
          >
            Reconnect
          </button>
        )}

        {!iconOnly && summary.status === 'conflict' && onResolveConflict && (
          <button
            type="button"
            data-testid="resolve-conflict-trigger"
            onClick={(e) => {
              e.stopPropagation();
              onResolveConflict();
            }}
            className="ml-1 px-1.5 py-0.5 rounded text-xs font-semibold bg-orange-600 hover:bg-orange-700 text-[#f5f1ea] transition-colors cursor-pointer"
          >
            Resolve
          </button>
        )}
      </div>

      {/* Interactive popover showing sync details */}
      {isOpen && (
        <div
          id={popoverId}
          role="dialog"
          aria-label="Sync details"
          data-testid="sync-status-popover"
          className="absolute right-0 top-full mt-2 w-80 p-4 bg-[var(--ud-surface-bg)] text-[var(--ud-surface-ink)] rounded-[18px] shadow-[var(--ud-surface-shadow)] z-50 text-[13px] space-y-3"
        >
          {/* Header */}
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              {config.icon}
              <span className="font-semibold text-[var(--ud-surface-ink)]">{config.label}</span>
            </div>
            <button
              type="button"
              aria-label="Close sync details"
              data-testid="close-popover-btn"
              onClick={() => setIsOpen(false)}
              className="p-1 rounded-[10px] text-[var(--ud-surface-muted)] hover:text-[var(--ud-surface-ink)] hover:bg-[var(--ud-surface-hover)] transition-colors"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>

          {/* Current State Description */}
          <p
            className="text-[var(--ud-surface-muted)] text-[13px] leading-relaxed"
            data-testid="status-description"
          >
            {config.description}
          </p>

          {/* Error Message if present */}
          {summary.errorMessage && (
            <div
              className="p-2.5 rounded-lg bg-[var(--ud-surface-danger-soft)] text-[var(--ud-surface-danger)] text-[13px] space-y-1"
              data-testid="error-message-box"
            >
              <span className="font-semibold">Error message:</span>
              <p className="text-xs break-words">{summary.errorMessage}</p>
            </div>
          )}

          {/* Sync Stats: Last Synced & Pending Mutations */}
          <div className="space-y-1.5 pt-1 text-[var(--ud-surface-muted)]">
            <div className="flex items-center justify-between">
              <span>Last synced:</span>
              <span
                className="font-semibold text-[var(--ud-surface-ink)]"
                data-testid="last-synced-time"
              >
                {formatLastSyncedAt(summary.lastSyncedAt)}
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span>Waiting to sync:</span>
              <span
                className="font-semibold text-[var(--ud-surface-ink)]"
                data-testid="pending-mutations-count"
              >
                {summary.pendingMutations}
              </span>
            </div>
            {summary.conflictCount > 0 && (
              <div className="flex items-center justify-between text-orange-400">
                <span>Conflicts:</span>
                <span
                  className="font-semibold"
                  data-testid="conflict-count"
                >
                  {summary.conflictCount}
                </span>
              </div>
            )}
          </div>

          {/* Unsaved Buffer Warning if dirty */}
          {dirty && (
            <div
              className="flex items-start gap-2 p-2.5 rounded-lg bg-[#f5f1ea]/6 border border-[#f5f1ea]/8 text-amber-300"
              data-testid="unsaved-buffer-warning"
            >
              <AlertTriangle className="w-4 h-4 mt-0.5 shrink-0 text-amber-400" />
              <div className="space-y-0.5">
                <p className="font-semibold text-xs">Unsaved buffer warning</p>
                <p className="text-xs text-amber-400 leading-normal">
                  Active editor contains uncommitted changes. Working buffers are not crash-safe
                  until committed locally.
                </p>
              </div>
            </div>
          )}

          {/* Connected Repo & Manage Access Info */}
          {(repoFullName || effectiveManageUrl || authType === 'pat') && (
            <div
              className="p-2.5 rounded-lg bg-[var(--ud-surface-subtle)] space-y-1.5"
              data-testid="popover-repo-info"
            >
              {repoFullName && (
                <div className="flex items-center justify-between">
                  <span className="text-[var(--ud-surface-muted)]">Repository:</span>
                  <a
                    href={`https://github.com/${repoFullName}`}
                    target="_blank"
                    rel="noreferrer noopener"
                    className="text-xs font-medium text-[var(--ud-surface-ink)] hover:underline flex items-center gap-1"
                    data-testid="popover-repo-link"
                  >
                    <span className="truncate max-w-[140px]">{repoFullName}</span>
                    <ExternalLink className="w-2.5 h-2.5 shrink-0" />
                  </a>
                </div>
              )}
              {effectiveManageUrl ? (
                <div className="flex items-center justify-between pt-1 border-t border-[var(--ud-surface-divider)]">
                  <span className="text-[var(--ud-surface-muted)]">Permissions:</span>
                  <a
                    href={effectiveManageUrl}
                    target="_blank"
                    rel="noreferrer noopener"
                    className="text-xs font-medium text-[var(--ud-surface-ink)] hover:underline flex items-center gap-1"
                    data-testid="popover-manage-link"
                  >
                    <span>Configure on GitHub</span>
                    <ExternalLink className="w-2.5 h-2.5 shrink-0" />
                  </a>
                </div>
              ) : authType === 'pat' ? (
                <div className="flex items-center justify-between pt-1 border-t border-[var(--ud-surface-divider)]">
                  <span className="text-[var(--ud-surface-muted)]">Auth:</span>
                  <a
                    href="https://github.com/settings/tokens"
                    target="_blank"
                    rel="noreferrer noopener"
                    className="text-xs font-medium text-[var(--ud-surface-ink)] hover:underline flex items-center gap-1"
                    data-testid="popover-pat-link"
                  >
                    <span>Personal Access Token</span>
                    <ExternalLink className="w-2.5 h-2.5 shrink-0" />
                  </a>
                </div>
              ) : null}
            </div>
          )}

          {/* Actions in popover */}
          <div className="flex flex-col gap-1.5 pt-1">
            {onOpenSettings && (
              <button
                type="button"
                data-testid="popover-settings-btn"
                onClick={() => {
                  setIsOpen(false);
                  onOpenSettings();
                }}
                className="w-full flex items-center justify-center gap-2 px-3 h-9 rounded-full font-medium text-[13px] bg-[var(--ud-surface-subtle)] hover:bg-[var(--ud-surface-hover)] text-[var(--ud-surface-ink)] transition-colors cursor-pointer"
              >
                <Settings className="w-3.5 h-3.5" />
                Cloud Sync settings
              </button>
            )}
            {onSyncNow && (
              <button
                type="button"
                data-testid="popover-sync-now-btn"
                onClick={async () => {
                  setIsOpen(false);
                  await onSyncNow();
                }}
                className="w-full flex items-center justify-center gap-2 px-3 h-9 rounded-full font-medium text-[13px] bg-[var(--ud-surface-primary-bg)] hover:bg-[var(--ud-surface-primary-hover)] text-[var(--ud-surface-primary-ink)] transition-colors cursor-pointer"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                Sync with GitHub now
              </button>
            )}
            {onExportRecovery && (
              <button
                type="button"
                data-testid="popover-export-backup-btn"
                onClick={() => {
                  setIsOpen(false);
                  onExportRecovery();
                }}
                className="w-full flex items-center justify-center gap-2 px-3 h-9 rounded-full font-medium text-[13px] bg-[var(--ud-surface-subtle)] hover:bg-[var(--ud-surface-hover)] text-[var(--ud-surface-ink)] transition-colors cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                Export recovery backup
              </button>
            )}

            {summary.status === 'reconnect_required' && onReconnect && (
              <button
                type="button"
                data-testid="popover-reconnect-btn"
                onClick={() => {
                  setIsOpen(false);
                  onReconnect();
                }}
                className="w-full flex items-center justify-center gap-2 px-3 h-9 rounded-full font-medium text-[13px] bg-amber-600 hover:bg-amber-700 text-[#f5f1ea] transition-colors cursor-pointer"
              >
                <Key className="w-3.5 h-3.5" />
                Reconnect GitHub
              </button>
            )}

            {summary.status === 'conflict' && onResolveConflict && (
              <button
                type="button"
                data-testid="popover-resolve-conflict-btn"
                onClick={() => {
                  setIsOpen(false);
                  onResolveConflict();
                }}
                className="w-full flex items-center justify-center gap-2 px-3 h-9 rounded-full font-medium text-[13px] bg-orange-600 hover:bg-orange-700 text-[#f5f1ea] transition-colors cursor-pointer"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                Resolve conflict
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
