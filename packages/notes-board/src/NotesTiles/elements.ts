/**
 * Tiles as plain drawing elements and back. Thumbnails, search and people a note is shared with only know elements,
 * so every tile is also written as a coloured box with its words, and carries itself along to be read back whole.
 */
import type { Asset, CanvasDoc, CanvasObject } from '@undone/canvas/core';
import { TILE, flatten, readTile, writeTile } from './tile';

type Element = Record<string, unknown>;

const done = new WeakMap<CanvasObject, Element[] | null>();

/** Changes whenever the tile does, which is how a change from another device is noticed. */
function fingerprint(object: CanvasObject): number {
  let hash = 5381;
  for (const letter of JSON.stringify(object)) hash = (hash * 33 + letter.charCodeAt(0)) >>> 0;
  return hash;
}

function make(object: CanvasObject): Element[] | null {
  const flat = flatten(object);
  if (!flat) return null;
  const tile = object.type === 'media' ? object.meta.tile : object.type === 'block' ? object.props.tile : null;
  const picture = object.type === 'media' && (tile as { k?: string }).k !== 'file';
  const base = { angle: 0, opacity: 100, isDeleted: false, groupIds: [], locked: false, version: fingerprint(object), strokeStyle: 'solid', strokeWidth: 1, roughness: 0 };
  const box = { ...base, id: object.id, x: object.x, y: object.y, width: object.w, height: object.h, backgroundColor: flat.fill, strokeColor: flat.fill, tile };
  const media = object.type === 'media' ? { fileId: object.assetId, assetMimeType: object.mime } : {};
  const words = flat.lines.join('\n');
  const height = flat.lines.length * flat.fontSize * 1.25;
  return [
    { ...box, ...media, type: picture ? 'image' : 'rectangle' },
    ...(words.trim()
      ? [{
          ...base, id: `${object.id}:words`, tileOf: object.id, type: 'text', text: words, originalText: words, fontSize: flat.fontSize, fontFamily: 2, textAlign: 'left', strokeColor: flat.color,
          x: object.x + 20, y: picture ? object.y + object.h - height - 14 : object.y + 14, width: Math.max(20, object.w - 40), height,
        }]
      : []),
  ];
}

export function tileElements(object: CanvasObject): Element[] | null {
  if (!done.has(object)) done.set(object, make(object));
  return done.get(object)!;
}

export const hasTiles = (elements: readonly unknown[]) => (elements as Element[]).some((element) => element && !element.isDeleted && element.tile);

/** The tiles among drawing elements, checked, and the elements that are something else. */
export function readElements(elements: readonly unknown[], files: Record<string, unknown>) {
  const objects: Record<string, CanvasObject> = {};
  const assets: Record<string, Asset> = {};
  const rest: Element[] = [];
  for (const element of elements as Element[]) {
    if (!element || element.isDeleted || element.tileOf) continue;
    if (!element.tile) {
      rest.push(element);
      continue;
    }
    const { id, x, y, width: w, height: h, tile, fileId, assetMimeType } = element as { id: string; x: number; y: number; width: number; height: number; tile: unknown; fileId?: string; assetMimeType?: string };
    const file = (fileId ? files[fileId] : undefined) as { dataURL?: string; mimeType?: string; assetHash?: string } | undefined;
    const mime = file?.mimeType ?? assetMimeType;
    const base = { id, x, y, w, h, rotation: 0, z: 0, parentId: null, locked: false, opacity: 1 };
    const read = readTile((fileId ? { ...base, type: 'media', assetId: fileId, mime: mime ?? '', alt: '', meta: { tile } } : { ...base, type: 'block', blockType: TILE, meta: {}, props: { tile } }) as CanvasObject);
    if (!read) continue;
    objects[id] = writeTile(read, { w, h }, mime);
    if (fileId && file) assets[fileId] = { id: fileId, mime: mime ?? 'image/png', ...(file.dataURL && !file.dataURL.startsWith('asset:') && { dataUrl: file.dataURL }), ...(file.assetHash && { hash: file.assetHash }) } as Asset;
  }
  return { objects, assets, rest };
}

/** Only tiles. A blank page counts, unless it is one lessons write to. */
export function isTilePage(doc: CanvasDoc, blankToo: boolean): boolean {
  const objects = Object.values(doc.objects);
  return objects.length ? objects.every((object) => tileElements(object)) : blankToo;
}
