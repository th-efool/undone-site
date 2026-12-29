/** What one thing on the page is, and how it is stored in the canvas document. Synced data is checked on the way in. */
import type { BlockObject, CanvasObject, MediaObject } from '@undone/canvas/core';
import { cellValue, type Rows } from './sheet';
import { readLinks, type Link } from './links';
import type { Memory } from './study';
import { clean, linesOf, toMarkdown } from './richtext';

export const TILE = 'undone:tile';
export const INK = '#241326';
/** Deep, middle and pale of each colour. */
export const HUES = [
  ['#A92A1C', '#F0826C', '#F7C3B5'], ['#98490A', '#F2A02E', '#FBDDA6'], ['#17646B', '#4FAFAA', '#B5DEDA'],
  ['#4A1636', '#8E2A4F', '#E9BCCB'], ['#23527A', '#6FA9CF', '#C6DFEF'],
] as const;
export const HUE_NAMES = ['Red', 'Amber', 'Teal', 'Plum', 'Blue'];
export const textOn = (hue: number, tone: number) => (tone === 0 || (hue === 3 && tone === 1) ? '#fff' : INK);

export type Side = 'r' | 'l' | 'b' | 't';
export type Kind = 'text' | 'image' | 'draw' | 'table' | 'board' | 'link' | 'file';

export interface Tile {
  id: string;
  k: Kind;
  x: number;
  y: number;
  w: number;
  hue: number;
  tone: number;
  /** What it is joined to, on which side, and how far along. */
  p: { id: string; s: Side; o: number } | null;
  at: number;
  html?: string;
  title?: string;
  rows?: Rows;
  cols?: { n: string; cards: string[] }[];
  /** The id of its picture or file. */
  f?: string;
  cap?: string;
  ar?: number;
  ink?: string[];
  iw?: number;
  url?: string;
  host?: string;
  name?: string;
  size?: number;
  mime?: string;
  /** Words read from a picture. */
  ocr?: string;
  /** How each study card in it is remembered. */
  sr?: Record<string, Memory>;
  /** Stays where it is until it is unlocked. */
  lock?: boolean;
  /** Parts of a picture that are hidden when studying: x, y, width, height, as parts of the whole. */
  cover?: [number, number, number, number][];
  /** Notes it relates to without being joined. */
  links?: Link[];
}

const text = (value: unknown, max = 20_000) => (typeof value === 'string' ? value.slice(0, max) : '');
const number = (value: unknown, fallback: number) => (typeof value === 'number' && Number.isFinite(value) ? value : fallback);
const between = (value: unknown, low: number, high: number, fallback: number) => Math.min(high, Math.max(low, number(value, fallback)));
const list = (value: unknown): unknown[] => (Array.isArray(value) ? value : []);
const KINDS: Kind[] = ['text', 'image', 'draw', 'table', 'board', 'link', 'file'];

const readMemory = (value: unknown): Record<string, Memory> | undefined => {
  if (!value || typeof value !== 'object') return undefined;
  const entries = Object.entries(value as Record<string, Memory>)
    .filter(([, m]) => m && typeof m.due === 'string')
    .map(([key, m]): [string, Memory] => [key, { step: Math.round(between(m.step, 0, 7, 0)), due: m.due.slice(0, 10) }]);
  return entries.length ? Object.fromEntries(entries) : undefined;
};

/** A stored object as a tile, or null when it is something else. */
export function readTile(object: CanvasObject): Tile | null {
  const raw = (object.type === 'block' && object.blockType === TILE ? object.props.tile : object.type === 'media' ? object.meta?.tile : null) as
    | Record<string, unknown>
    | null
    | undefined;
  if (!raw || typeof raw !== 'object') return null;
  const k = object.type === 'media' && raw.k !== 'file' ? 'image' : (raw.k as Kind);
  if (!KINDS.includes(k)) return null;
  const p = raw.p as Tile['p'] | undefined;
  const tile: Tile = {
    id: object.id,
    k,
    x: object.x,
    y: object.y,
    w: between(raw.w, 120, 4000, 300),
    hue: Math.round(between(raw.hue, 0, 4, 0)),
    tone: Math.round(between(raw.tone, 0, 2, 1)),
    p: p && typeof p.id === 'string' && ['r', 'l', 'b', 't'].includes(p.s) ? { id: p.id, s: p.s, o: number(p.o, 0) } : null,
    at: number(raw.at, 0),
  };
  if (raw.lock === true) tile.lock = true;
  const links = readLinks(raw.links, object.id);
  if (links) tile.links = links;
  if (k === 'text') tile.html = clean(text(raw.html, 400_000));
  if (k === 'table') {
    const rows = list(raw.rows).map((row) => list(row).map((cell) => text(cell)));
    const width = Math.max(1, ...rows.map((row) => row.length));
    tile.title = text(raw.title);
    tile.rows = (rows.length ? rows : [['']]).map((row) => [...row, ...Array<string>(width - row.length).fill('')]);
  }
  if (k === 'board') {
    const cols = list(raw.cols).map((col) => {
      const { n, cards } = (col ?? {}) as { n?: unknown; cards?: unknown };
      return { n: text(n), cards: list(cards).map((card) => text(card)) };
    });
    tile.title = text(raw.title);
    tile.cols = cols.length ? cols : [{ n: 'To do', cards: [] }];
  }
  if (k === 'image' || k === 'draw') {
    tile.ar = between(raw.ar, 0.02, 50, 1.5);
    tile.iw = between(raw.iw, 1, 20_000, tile.w);
    const ink = list(raw.ink).filter((path): path is string => typeof path === 'string' && /^[MLQh\d\s.,-]+$/.test(path));
    if (ink.length) tile.ink = ink;
  }
  if (k === 'image') {
    const cover = list(raw.cover).filter((one): one is [number, number, number, number] => Array.isArray(one) && one.length === 4 && one.every((n) => typeof n === 'number' && n >= 0 && n <= 1)).slice(0, 60);
    if (cover.length) tile.cover = cover;
  }
  if (k === 'image' && object.type === 'media') tile.f = object.assetId;
  if (k === 'image' && raw.ocr !== undefined) tile.ocr = text(raw.ocr);
  if (k === 'image' || k === 'link' || k === 'file' || k === 'draw') tile.cap = text(raw.cap);
  if (k === 'link') {
    tile.url = /^https?:\/\//i.test(text(raw.url)) ? text(raw.url) : '';
    tile.host = text(raw.host);
  }
  if (k === 'file' && object.type === 'media') Object.assign(tile, { f: object.assetId, name: text(raw.name), size: number(raw.size, 0), mime: text(raw.mime) });
  const sr = readMemory(raw.sr);
  if (sr) tile.sr = sr;
  return tile;
}

export const tileTitle = (tile: Tile): string =>
  (tile.k === 'text' ? linesOf(tile.html ?? '')[0] : tile.k === 'table' || tile.k === 'board' ? tile.title : tile.cap || tile.name) || '';

/** Every word of it, for finding and for study. */
export function tileWords(tile: Tile): string {
  if (tile.k === 'text') return linesOf(tile.html ?? '').join('\n');
  if (tile.k === 'table') return [tile.title, ...tile.rows!.map((row, y) => row.map((_, x) => cellValue(tile.rows!, y, x)).join('\t'))].join('\n');
  if (tile.k === 'board') return [tile.title, ...tile.cols!.flatMap((col) => [col.n, ...col.cards])].join('\n');
  return [tile.cap, tile.host, tile.name].filter(Boolean).join('\n');
}

export function tileMarkdown(tile: Tile): string {
  const cell = (value: string) => value.replace(/\|/g, '\\|');
  switch (tile.k) {
    case 'text':
      return toMarkdown(tile.html ?? '');
    case 'table': {
      const rows = tile.rows!.map((row, y) => `| ${row.map((_, x) => cell(cellValue(tile.rows!, y, x))).join(' | ')} |`);
      rows.splice(1, 0, `|${tile.rows![0].map(() => ' --- |').join('')}`);
      return [tile.title && `## ${tile.title}`, rows.join('\n')].filter(Boolean).join('\n\n');
    }
    case 'board': {
      const last = tile.cols!.length - 1;
      return [tile.title && `## ${tile.title}`, ...tile.cols!.map((col, x) => `### ${col.n}\n\n${col.cards.map((card) => `- [${x === last && x ? 'x' : ' '}] ${card}`).join('\n')}`)]
        .filter(Boolean).join('\n\n');
    }
    case 'link':
      return `[${tile.cap || tile.url}](${tile.url})`;
    default:
      return tile.cap ? `*${tile.k === 'file' ? 'File' : 'Picture'}: ${tile.cap}*` : '';
  }
}

/** `size` is what it measures on screen, so thumbnails and readers can draw it without this editor. */
export function writeTile(tile: Tile, size: { w: number; h: number }, mime?: string): CanvasObject {
  const { id, x, y, f, ...rest } = tile;
  const base = {
    id, x: Math.round(x), y: Math.round(y), w: Math.round(size.w), h: Math.round(size.h),
    rotation: 0, z: 0, parentId: null, locked: false, opacity: 1,
  };
  // Its bytes are only kept and backed up when a media object points at them.
  if (tile.k === 'image' || tile.k === 'file') return { ...base, type: 'media', assetId: f!, mime: mime || tile.mime || 'image/png', alt: tile.cap ?? '', meta: { tile: rest } } as MediaObject;
  return {
    ...base, type: 'block', blockType: TILE, meta: {},
    props: { tile: rest, markdown: tileMarkdown(tile) },
  } as BlockObject;
}

export interface FlatTile {
  fill: string;
  color: string;
  lines: string[];
  fontSize: number;
}

/** A tile without this editor: a coloured box and its words. For thumbnails and for people it is shared with. */
export function flatten(object: CanvasObject): FlatTile | null {
  const tile = readTile(object);
  if (!tile) return null;
  const fontSize = 16;
  const perLine = Math.max(8, Math.floor((object.w - 40) / (fontSize * 0.55)));
  const room = Math.max(1, Math.floor((object.h - 24) / (fontSize * 1.25)));
  const lines = tileWords(tile).replace(/\t/g, '   ').split('\n').flatMap((line) => {
    const out: string[] = [];
    let row = '';
    for (const word of line.split(' ')) {
      if (row && `${row} ${word}`.length > perLine) {
        out.push(row);
        row = word;
      } else row = row ? `${row} ${word}` : word;
    }
    return [...out, row];
  });
  return { fill: HUES[tile.hue][tile.tone], color: textOn(tile.hue, tile.tone), lines: lines.slice(0, room), fontSize };
}
