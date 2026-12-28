import { parseCanvasDoc } from '@undone/canvas/core';
import { mergeCanvasDocs } from '@undone/canvas/collab';
import type { CanvasNoteData } from './contracts';

export interface CanvasV2MergeResult {
  merged: CanvasNoteData;
  conflicts: string[];
  autoMerged: string[];
  usedV2Merge: boolean;
}

/**
 * Deterministic per-object 3-way merge for v2 canvas notes.
 * Falls back to keeping `local` if any side lacks a valid v2 `doc`.
 */
export function mergeCanvasV2Note(
  base: CanvasNoteData,
  local: CanvasNoteData,
  remote: CanvasNoteData,
): CanvasV2MergeResult {
  const bParsed = base.doc ? parseCanvasDoc(base.doc) : null;
  const lParsed = local.doc ? parseCanvasDoc(local.doc) : null;
  const rParsed = remote.doc ? parseCanvasDoc(remote.doc) : null;

  if (!bParsed?.ok || !lParsed?.ok || !rParsed?.ok) {
    return { merged: local, conflicts: [], autoMerged: [], usedV2Merge: false };
  }

  const res = mergeCanvasDocs(bParsed.doc, lParsed.doc, rParsed.doc);
  const assetHashes: Record<string, string> = {
    ...(remote.assetHashes ?? {}),
    ...(local.assetHashes ?? {}),
  };
  const assetFileIds = [...new Set([...(local.assetFileIds ?? []), ...(remote.assetFileIds ?? [])])];

  return {
    merged: {
      ...local,
      doc: res.doc as unknown as Record<string, unknown>,
      assetHashes,
      assetFileIds,
      schemaVersion: 2,
    },
    conflicts: res.conflicts,
    autoMerged: res.autoMerged,
    usedV2Merge: true,
  };
}
