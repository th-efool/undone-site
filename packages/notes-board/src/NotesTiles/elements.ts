/**
 * Tiles as plain drawing elements and back. Thumbnails, search and people a note is shared with only know elements,
 * so every tile is also written as a coloured box with its words, and carries itself along to be read back whole.
 */
import type { Asset, CanvasDoc, CanvasObject } from '@undone/canvas/core';
import { escapeHtml } from './richtext';
import { HUES, INK, TILE, flatten, readTile, writeTile, type Tile } from './tile';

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
  const { lesson } = (tile ?? {}) as Pick<Tile, 'lesson'>;
  const base = { angle: 0, opacity: 100, isDeleted: false, groupIds: lesson?.group ?? [], ...(lesson && { customData: lesson.data }), locked: false, version: fingerprint(object), strokeStyle: 'solid', strokeWidth: 1, roughness: 0 };
  const box = { ...base, id: object.id, x: object.x, y: object.y, width: object.w, height: object.h, backgroundColor: flat.fill, strokeColor: flat.fill, tile };
  const media = object.type === 'media' ? { fileId: object.assetId, assetMimeType: object.mime } : {};
  const arrow = tile as Tile;
  if (arrow?.k === 'arrow' && arrow.ends) {
    return [{ ...box, type: 'arrow', backgroundColor: 'transparent', strokeColor: arrow.paint === undefined ? INK : HUES[arrow.paint][1], strokeWidth: arrow.bold ?? 2, points: arrow.ends, startArrowhead: arrow.dir === 2 ? 'arrow' : null, endArrowhead: arrow.dir ? 'arrow' : null }];
  }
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

interface FromLesson { id: string; type: string; x: number; y: number; width: number; height: number; groupIds?: string[]; originalText?: string; text?: string; fileId?: string; assetMimeType?: string; link?: string | null; customData?: { capture?: { id: string; words?: string }; captureHead?: { key: string }; caption?: string } }

/** What a lesson put on a page of tiles, as tiles: each thing it kept is one, its picture, words and source together. */
export function lessonTiles(rest: Element[]): { tiles: { tile: Tile; h: number; mime?: string }[]; rest: Element[] } {
  const kept = new Map<string, FromLesson[]>();
  const left: Element[] = [];
  for (const one of rest as unknown as FromLesson[]) {
    const id = one.customData?.captureHead ? one.id : one.customData?.capture && one.groupIds?.includes(one.customData.capture.id) ? one.customData.capture.id : null;
    if (id) kept.set(id, [...(kept.get(id) ?? []), one]);
    else left.push(one as unknown as Element);
  }
  const tiles = [...kept.values()].map((parts) => {
    const [first] = parts;
    const words = (one?: FromLesson) => (one?.originalText ?? one?.text ?? '').trim();
    const media = parts.find((one) => one.fileId);
    const source = parts.find((one) => one.customData?.caption !== undefined);
    const said = words(parts.find((one) => one.type === 'text' && one !== source));
    const sound = media?.assetMimeType?.startsWith('audio/');
    const link = source?.link ?? undefined;
    const lesson = { data: first.customData as Record<string, unknown>, group: first.groupIds ?? [], ...(link && { link }) };
    const base = { id: first.id, x: first.x, y: first.y, w: Math.max(200, media?.width ?? first.width), hue: 4, tone: first.customData?.captureHead ? 0 : 2, p: null, at: 0, lesson };
    const from = link ? `<a href="${escapeHtml(link)}">${escapeHtml(words(source))}</a>` : escapeHtml(words(source));
    const tile: Tile = media
      ? sound
        ? { ...base, k: 'file', f: media.fileId, name: words(source) || 'Voice note', cap: said, size: 0, mime: media.assetMimeType }
        : { ...base, k: 'image', f: media.fileId, cap: said || words(source), ar: media.width / Math.max(1, media.height), iw: media.width }
      : { ...base, k: 'text', html: first.customData?.captureHead ? `<h2>${escapeHtml(words(first))}</h2>` : `<div>${escapeHtml(said).replace(/\n/g, '</div><div>')}</div><div>${from}</div>` };
    return { tile, h: Math.max(...parts.map((one) => one.y + one.height)) - first.y, mime: media?.assetMimeType };
  });
  return { tiles, rest: left };
}

/** Only tiles. A blank page counts, unless it is one lessons write to. */
export function isTilePage(doc: CanvasDoc, blankToo: boolean): boolean {
  const objects = Object.values(doc.objects);
  return objects.length ? objects.every((object) => tileElements(object)) : blankToo;
}
