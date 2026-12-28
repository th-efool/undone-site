/**
 * Every change to a document is a list of ops. Applying ops is pure and returns the ops that undo them,
 * so undo, redo, sync and remote merges all speak the same language.
 */
import type { Asset, CanvasDoc, CanvasObject, Id, Page } from './types.js';

export type Op =
  | { op: 'put'; object: CanvasObject }
  | { op: 'patch'; id: Id; set: Readonly<Record<string, unknown>> }
  | { op: 'remove'; id: Id }
  | { op: 'putAsset'; asset: Asset }
  | { op: 'removeAsset'; id: Id }
  | { op: 'page'; set: Partial<Page> };

export interface Applied {
  doc: CanvasDoc;
  /** Ops that changed something, in the order given. */
  applied: Op[];
  /** Ops that undo `applied` when applied to `doc`. */
  inverse: Op[];
}

const FIXED_KEYS = new Set(['id', 'type']);

/**
 * Applies ops in order without touching `doc`. A patch or remove whose target is missing changes nothing
 * and is left out of `applied`. A patch value of `undefined` deletes that key.
 */
export function applyOps(doc: CanvasDoc, ops: readonly Op[]): Applied {
  let objects = doc.objects;
  let assets = doc.assets;
  let page = doc.page;
  let ownObjects = false;
  let ownAssets = false;
  const writableObjects = () => {
    if (!ownObjects) {
      objects = { ...objects };
      ownObjects = true;
    }
    return objects;
  };
  const writableAssets = () => {
    if (!ownAssets) {
      assets = { ...assets };
      ownAssets = true;
    }
    return assets;
  };

  const applied: Op[] = [];
  const inverse: Op[] = [];

  for (const op of ops) {
    switch (op.op) {
      case 'put': {
        const prev = objects[op.object.id];
        writableObjects()[op.object.id] = op.object;
        inverse.push(prev ? { op: 'put', object: prev } : { op: 'remove', id: op.object.id });
        applied.push(op);
        break;
      }
      case 'patch': {
        const prev = objects[op.id] as (CanvasObject & Record<string, unknown>) | undefined;
        if (!prev) break;
        const before: Record<string, unknown> = {};
        const next: Record<string, unknown> = { ...prev };
        let changed = false;
        for (const [key, value] of Object.entries(op.set)) {
          if (FIXED_KEYS.has(key)) throw new Error(`A patch cannot change "${key}".`);
          if (Object.is(prev[key], value)) continue;
          before[key] = prev[key];
          if (value === undefined) delete next[key];
          else next[key] = value;
          changed = true;
        }
        if (!changed) break;
        writableObjects()[op.id] = next as unknown as CanvasObject;
        inverse.push({ op: 'patch', id: op.id, set: before });
        applied.push(op);
        break;
      }
      case 'remove': {
        const prev = objects[op.id];
        if (!prev) break;
        delete writableObjects()[op.id];
        inverse.push({ op: 'put', object: prev });
        applied.push(op);
        break;
      }
      case 'putAsset': {
        const prev = assets[op.asset.id];
        writableAssets()[op.asset.id] = op.asset;
        inverse.push(prev ? { op: 'putAsset', asset: prev } : { op: 'removeAsset', id: op.asset.id });
        applied.push(op);
        break;
      }
      case 'removeAsset': {
        const prev = assets[op.id];
        if (!prev) break;
        delete writableAssets()[op.id];
        inverse.push({ op: 'putAsset', asset: prev });
        applied.push(op);
        break;
      }
      case 'page': {
        const before: Partial<Page> = {};
        let changed = false;
        for (const key of Object.keys(op.set) as Array<keyof Page>) {
          if (Object.is(page[key], op.set[key])) continue;
          (before as Record<string, unknown>)[key] = page[key];
          changed = true;
        }
        if (!changed) break;
        page = { ...page, ...op.set };
        inverse.push({ op: 'page', set: before });
        applied.push(op);
        break;
      }
    }
  }

  inverse.reverse();
  if (applied.length === 0) return { doc, applied, inverse };
  return { doc: { ...doc, objects, assets, page }, applied, inverse };
}

/** Ids of the objects an op list touches. */
export function touchedIds(ops: readonly Op[]): Set<Id> {
  const ids = new Set<Id>();
  for (const op of ops) {
    if (op.op === 'put') ids.add(op.object.id);
    else if (op.op === 'patch' || op.op === 'remove') ids.add(op.id);
  }
  return ids;
}
