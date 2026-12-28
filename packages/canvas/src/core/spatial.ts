/**
 * A uniform grid over the page, so viewport culling and hit testing look at nearby objects only.
 */
import { boundsOf, intersects } from './geometry.js';
import { touchedIds, type Op } from './ops.js';
import type { Box, CanvasDoc, Id } from './types.js';

/** A box covering more cells than this is kept aside and checked on every query. */
const MAX_CELLS_PER_BOX = 1024;

export class SpatialIndex {
  private readonly cells = new Map<string, Set<Id>>();
  private readonly boxes = new Map<Id, Box>();
  private readonly oversized = new Set<Id>();

  constructor(readonly cellSize = 512) {}

  get size(): number {
    return this.boxes.size;
  }

  has(id: Id): boolean {
    return this.boxes.has(id);
  }

  set(id: Id, box: Box): void {
    this.delete(id);
    this.boxes.set(id, box);
    const cells = this.cellsOf(box);
    if (cells === null) {
      this.oversized.add(id);
      return;
    }
    for (const key of cells) {
      let ids = this.cells.get(key);
      if (!ids) this.cells.set(key, (ids = new Set()));
      ids.add(id);
    }
  }

  delete(id: Id): void {
    const box = this.boxes.get(id);
    if (!box) return;
    this.boxes.delete(id);
    if (this.oversized.delete(id)) return;
    for (const key of this.cellsOf(box) ?? []) {
      const ids = this.cells.get(key);
      if (!ids) continue;
      ids.delete(id);
      if (ids.size === 0) this.cells.delete(key);
    }
  }

  clear(): void {
    this.cells.clear();
    this.boxes.clear();
    this.oversized.clear();
  }

  /** Ids whose boxes touch `area`, each once, in no particular order. */
  query(area: Box): Id[] {
    const found = new Set<Id>();
    const consider = (id: Id) => {
      const box = this.boxes.get(id);
      if (box && intersects(box, area)) found.add(id);
    };
    const cells = this.cellsOf(area);
    if (cells === null) {
      for (const id of this.boxes.keys()) consider(id);
      return [...found];
    }
    for (const key of cells) for (const id of this.cells.get(key) ?? []) consider(id);
    for (const id of this.oversized) consider(id);
    return [...found];
  }

  private cellsOf(box: Box): string[] | null {
    const x0 = Math.floor(box.x / this.cellSize);
    const y0 = Math.floor(box.y / this.cellSize);
    const x1 = Math.floor((box.x + box.w) / this.cellSize);
    const y1 = Math.floor((box.y + box.h) / this.cellSize);
    if ((x1 - x0 + 1) * (y1 - y0 + 1) > MAX_CELLS_PER_BOX) return null;
    const keys: string[] = [];
    for (let i = x0; i <= x1; i += 1) for (let j = y0; j <= y1; j += 1) keys.push(`${i}:${j}`);
    return keys;
  }
}

/** Fills `index` with every object in `doc`. */
export function indexDoc(doc: CanvasDoc, index = new SpatialIndex()): SpatialIndex {
  index.clear();
  for (const object of Object.values(doc.objects)) index.set(object.id, boundsOf(object));
  return index;
}

/** Brings `index` up to date after `ops` produced `doc`. */
export function updateIndex(index: SpatialIndex, doc: CanvasDoc, ops: readonly Op[]): void {
  for (const id of touchedIds(ops)) {
    const object = doc.objects[id];
    if (object) index.set(id, boundsOf(object));
    else index.delete(id);
  }
}
