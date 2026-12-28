/**
 * Deterministic 3-way per-object merge for local-first CanvasDoc synchronization.
 */
import {
  SCHEMA_VERSION,
  type Asset,
  type CanvasDoc,
  type CanvasObject,
  type Id,
  type Page,
} from '../core/types.js';

export interface MergeResult {
  doc: CanvasDoc;
  conflicts: Id[];
  autoMerged: Id[];
}

function canonical(value: unknown): string {
  if (value === null || typeof value !== 'object') return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map(canonical).join(',')}]`;
  const obj = value as Record<string, unknown>;
  const keys = Object.keys(obj).sort();
  return `{${keys.map((k) => `${JSON.stringify(k)}:${canonical(obj[k])}`).join(',')}}`;
}

export function mergeCanvasDocs(base: CanvasDoc, local: CanvasDoc, remote: CanvasDoc): MergeResult {
  const allIds = new Set<Id>([
    ...Object.keys(base.objects),
    ...Object.keys(local.objects),
    ...Object.keys(remote.objects),
  ]);

  const objects: Record<Id, CanvasObject> = {};
  const conflicts: Id[] = [];
  const autoMerged: Id[] = [];

  for (const id of [...allIds].sort()) {
    const b = base.objects[id];
    const l = local.objects[id];
    const r = remote.objects[id];

    const bKey = b ? canonical(b) : null;
    const lKey = l ? canonical(l) : null;
    const rKey = r ? canonical(r) : null;

    if (lKey === rKey) {
      if (l) objects[id] = l;
      continue;
    }

    if (lKey === bKey) {
      if (r) objects[id] = r;
      autoMerged.push(id);
      continue;
    }

    if (rKey === bKey) {
      if (l) objects[id] = l;
      autoMerged.push(id);
      continue;
    }

    // Both local and remote diverged from base: keep local (non-destructive) and record conflict.
    if (l) objects[id] = l;
    else if (r) objects[id] = r;
    conflicts.push(id);
  }

  const assetIds = new Set<Id>([
    ...Object.keys(local.assets),
    ...Object.keys(remote.assets),
  ]);
  const assets: Record<Id, Asset> = {};
  for (const id of assetIds) {
    const l = local.assets[id];
    const r = remote.assets[id];
    if (l && r) {
      assets[id] = {
        ...r,
        ...l,
        dataUrl: l.dataUrl ?? r.dataUrl,
        hash: l.hash ?? r.hash,
      };
    } else if (l) {
      assets[id] = l;
    } else if (r) {
      assets[id] = r;
    }
  }

  const page: Page = {
    background:
      local.page.background !== base.page.background
        ? local.page.background
        : remote.page.background,
    grid:
      canonical(local.page.grid) !== canonical(base.page.grid)
        ? local.page.grid
        : remote.page.grid,
  };

  return {
    doc: {
      schemaVersion: SCHEMA_VERSION,
      objects,
      assets,
      page,
    },
    conflicts,
    autoMerged,
  };
}
