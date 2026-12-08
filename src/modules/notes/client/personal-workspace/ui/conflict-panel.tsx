'use client';

import React, { useState } from 'react';
import { GitMerge } from 'lucide-react';
import type { RecoverableRecordConflict } from '../local/repository';

export type ConflictChoice = 'keep_local' | 'keep_remote' | 'keep_both';

interface ConflictPanelProps {
  conflicts: RecoverableRecordConflict[];
  onResolve: (conflictId: string, choice: ConflictChoice) => Promise<void>;
}

const describe = (conflict: RecoverableRecordConflict): string => {
  const version = (conflict.localVersion ?? conflict.remoteVersion) as { title?: string } | null;
  const title = version?.title?.trim();
  return title ? `${conflict.entityType} “${title}”` : `${conflict.entityType} ${conflict.entityId}`;
};

/**
 * S10: shows records edited on this device and another device since the last sync.
 * Local edits stay active until the user picks a version.
 */
export function ConflictPanel({ conflicts, onResolve }: ConflictPanelProps) {
  const [open, setOpen] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  if (conflicts.length === 0) return null;

  const resolve = async (id: string, choice: ConflictChoice) => {
    setBusyId(id);
    try {
      await onResolve(id, choice);
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="relative shrink-0">
      <button
        type="button"
        onClick={() => setOpen((value) => !value)}
        className="h-[30px] px-2 flex items-center gap-1 rounded-md text-amber-300 hover:bg-zinc-800 text-xs cursor-pointer"
        aria-expanded={open}
        data-testid="conflict-panel-trigger"
        title="Edited on two devices — choose which version to keep"
      >
        <GitMerge size={14} />
        {conflicts.length}
      </button>
      {open && (
        <div
          role="dialog"
          aria-label="Sync conflicts"
          className="absolute right-0 top-9 z-50 w-80 rounded-lg border border-zinc-800 bg-[#111215] p-3 shadow-xl"
          data-testid="conflict-panel"
        >
          <p className="mb-2 text-xs text-zinc-400">
            These were changed here and on another device. Your version is kept until you choose.
          </p>
          <ul className="flex max-h-72 flex-col gap-2 overflow-y-auto">
            {conflicts.map((conflict) => {
              const busy = busyId === conflict.id;
              const remoteDeleted = conflict.remoteVersion == null;
              return (
                <li key={conflict.id} className="rounded-md border border-zinc-800 p-2">
                  <div className="mb-2 truncate text-xs text-zinc-200">{describe(conflict)}</div>
                  {remoteDeleted && <div className="mb-2 text-[11px] text-zinc-500">Deleted on the other device.</div>}
                  <div className="flex flex-wrap gap-1">
                    <button type="button" disabled={busy} onClick={() => resolve(conflict.id, 'keep_local')}
                      className="rounded px-2 py-1 text-[11px] text-zinc-200 bg-zinc-800 hover:bg-zinc-700 disabled:opacity-50">
                      Keep mine
                    </button>
                    <button type="button" disabled={busy} onClick={() => resolve(conflict.id, 'keep_remote')}
                      className="rounded px-2 py-1 text-[11px] text-zinc-200 bg-zinc-800 hover:bg-zinc-700 disabled:opacity-50">
                      {remoteDeleted ? 'Delete it' : 'Take other'}
                    </button>
                    {conflict.entityType === 'note' && !remoteDeleted && (
                      <button type="button" disabled={busy} onClick={() => resolve(conflict.id, 'keep_both')}
                        className="rounded px-2 py-1 text-[11px] text-zinc-200 bg-zinc-800 hover:bg-zinc-700 disabled:opacity-50">
                        Keep both
                      </button>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </div>
  );
}
