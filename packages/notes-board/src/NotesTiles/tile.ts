/** What one thing on the page is, and how it is stored in the canvas document. Synced data is checked on the way in. */
import type { BlockObject, CanvasObject, MediaObject } from '@undone/canvas/core';

import { readLook, type Border, type Corner, type Shading } from './areas';
import { readArrow, readLineLook, type Hold, type LineLook } from './arrows';
import { goodLine } from './pen';
import { readPlot, type Plot } from './plot';
import { cellValue, footRow, KINDS as COLUMN_KINDS, type Head, type Rows } from './sheet';
import { readLinks, type Link, type Point } from './links';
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
export type Kind = 'text' | 'image' | 'draw' | 'table' | 'board' | 'link' | 'file' | 'plot' | 'area' | 'arrow';
export type Spot = [number, number, number, number];

export interface Tile extends LineLook {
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
  /** What is known of each column, in the same order as the columns. */
  heads?: Head[];
  /** Only rows with this in that column are shown. */
  only?: { c: number; v: string };
  /** A table shown as a chart. */
  chart?: boolean;
  plot?: Plot;
  /** `hue` when it has a colour of its own, `max` when it should not hold more cards than that. */
  cols?: { n: string; cards: string[]; hue?: number; max?: number }[];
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
  cover?: Spot[];
  /** The words of a page from a document, and where they stand on it. */
  said?: [number, number, number, number, string][];
  /** Which page of a document it was. */
  page?: number;
  /** Only its title shows, and everything joined to it waits behind it. */
  fold?: boolean;
  /** How tall an area is, or how tall a note is at least. */
  h?: number;
  /** The corners of an area that is no plain rectangle, as parts of its width and height. */
  pts?: Corner[];
  /** How an area is filled and edged, when not softly and with a line. */
  shade?: Shading;
  edge?: Border;
  sharp?: boolean;
  /** A colour of its own, outside the usual ones. */
  col?: string;
  /** Both ends of an arrow, from its corner, and what holds them. */
  ends?: [Point, Point];
  on?: [Hold | null, Hold | null];
  /** Notes it relates to without being joined. */
  links?: Link[];
  /** What lessons know it by, kept as it came. */
  lesson?: { data: Record<string, unknown>; group: string[]; link?: string };
}

const text = (value: unknown, max = 20_000) => (typeof value === 'string' ? value.slice(0, max) : '');
const number = (value: unknown, fallback: number) => (typeof value === 'number' && Number.isFinite(value) ? value : fallback);
const between = (value: unknown, low: number, high: number, fallback: number) => Math.min(high, Math.max(low, number(value, fallback)));
const list = (value: unknown): unknown[] => (Array.isArray(value) ? value : []);
const KINDS: Kind[] = ['text', 'image', 'draw', 'table', 'board', 'link', 'file', 'plot', 'area', 'arrow'];
const part = (n: unknown): n is number => typeof n === 'number' && n >= 0 && n <= 1;
const spot = (one: unknown): one is Spot => Array.isArray(one) && one.length >= 4 && one.slice(0, 4).every(part);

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
  if (raw.fold === true) tile.fold = true;
  if (k === 'area') {
    tile.title = text(raw.title, 200);
    tile.h = between(raw.h, 80, 20_000, 300);
    tile.w = between(raw.w, 120, 20_000, 300);
    tile.p = null;
    Object.assign(tile, readLook(raw));
  }
  if (k === 'arrow') {
    const ends = readArrow(raw);
    if (!ends) return null;
    Object.assign(tile, ends, readLineLook(raw), { title: text(raw.title, 200), w: between(raw.w, 1, 1e6, 1), h: between(raw.h, 1, 1e6, 1), p: null });
  }
  if (k === 'plot') {
    const kept = (raw.plot ?? {}) as Partial<Plot>;
    const v = Object.fromEntries(Object.entries(kept.v ?? {}).filter(([name, n]) => /^[a-z]+$/i.test(name) && Number.isFinite(n)));
    tile.plot = readPlot(text(kept.f, 200), { f: '', v, r: between(kept.r, 0.01, 1e6, 6) }) ?? { f: 'x^2', v: {}, r: 6 };
    tile.ar = 1.5;
  }
  const lesson = raw.lesson as Tile['lesson'] | undefined;
  if (lesson?.data && typeof lesson.data === 'object' && JSON.stringify(lesson.data).length < 8000) {
    tile.lesson = {
      data: lesson.data, group: list(lesson.group).filter((id): id is string => typeof id === 'string').slice(0, 4),
      ...(/^https?:\/\//i.test(text(lesson.link)) && { link: text(lesson.link) }),
    };
  }
  const links = readLinks(raw.links, object.id);
  if (links) tile.links = links;
  if (k === 'text') tile.html = clean(text(raw.html, 400_000));
  if (k === 'text' && typeof raw.h === 'number') tile.h = between(raw.h, 40, 4000, 64);
  if (k === 'table') {
    const rows = list(raw.rows).map((row) => list(row).map((cell) => text(cell)));
    const width = Math.max(1, ...rows.map((row) => row.length));
    tile.title = text(raw.title);
    tile.rows = (rows.length ? rows : [['']]).map((row) => [...row, ...Array<string>(width - row.length).fill('')]);
    const heads = list(raw.heads).slice(0, width).map((one): Head => {
      const { w, kind, foot } = (one ?? {}) as Record<string, unknown>;
      return { ...(typeof w === 'number' && { w: between(w, 50, 800, 120) }), ...(COLUMN_KINDS.includes(kind as never) && { kind: kind as Head['kind'] }), ...((foot === 'sum' || foot === 'mean' || foot === 'count') && { foot }) };
    });
    if (heads.some((one) => Object.keys(one).length)) tile.heads = heads;
    const only = raw.only as Tile['only'] | undefined;
    if (only && Number.isInteger(only.c) && only.c >= 0 && only.c < width && typeof only.v === 'string') tile.only = { c: only.c, v: only.v };
    if (raw.chart === true) tile.chart = true;
  }
  if (k === 'board') {
    const cols = list(raw.cols).map((col) => {
      const { n, cards, hue, max } = (col ?? {}) as Record<string, unknown>;
      return { n: text(n), cards: list(cards).map((card) => text(card)), ...(typeof hue === 'number' && { hue: Math.round(between(hue, 0, 4, 0)) }), ...(typeof max === 'number' && { max: Math.round(between(max, 1, 999, 3)) }) };
    });
    tile.title = text(raw.title);
    tile.cols = cols.length ? cols : [{ n: 'To do', cards: [] }];
  }
  if (k === 'image' || k === 'draw') {
    tile.ar = between(raw.ar, 0.02, 50, 1.5);
    tile.iw = between(raw.iw, 1, 20_000, tile.w);
    const ink = list(raw.ink).filter(goodLine);
    if (ink.length) tile.ink = ink;
  }
  if (k === 'image') {
    const cover = list(raw.cover).filter(spot).slice(0, 60);
    if (cover.length) tile.cover = cover;
    const said = list(raw.said).filter((one): one is NonNullable<Tile['said']>[number] => spot(one) && typeof one[4 as never] === 'string').slice(0, 400);
    if (said.length) tile.said = said.map(([x, y, w, h, words]) => [x, y, w, h, words.slice(0, 500)]);
    if (typeof raw.page === 'number') tile.page = Math.round(between(raw.page, 1, 99_999, 1));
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

const plotName = (tile: Tile) => `y = ${tile.plot!.f.replace(/^\s*(y|f\s*\(x\))\s*=\s*/i, '')}`;
export const tileTitle = (tile: Tile): string =>
  (tile.k === 'text' ? linesOf(tile.html ?? '')[0] : tile.k === 'plot' ? plotName(tile) : tile.k === 'table' || tile.k === 'board' || tile.k === 'area' || tile.k === 'arrow' ? tile.title : tile.cap || tile.name) || '';

/** Every word of it, for finding and for study. */
export function tileWords(tile: Tile): string {
  if (tile.k === 'text') return linesOf(tile.html ?? '').join('\n');
  if (tile.k === 'plot' || tile.k === 'area' || tile.k === 'arrow') return tileTitle(tile);
  if (tile.k === 'table') return [tile.title, ...tile.rows!.map((row, y) => row.map((_, x) => cellValue(tile.rows!, y, x)).join('\t'))].join('\n');
  if (tile.k === 'board') return [tile.title, ...tile.cols!.flatMap((col) => [col.n, ...col.cards])].join('\n');
  return [tile.cap, tile.page && `Page ${tile.page}`, tile.host, tile.name].filter(Boolean).join('\n');
}

export function tileMarkdown(tile: Tile): string {
  const cell = (value: string) => value.replace(/\|/g, '\\|');
  switch (tile.k) {
    case 'text':
      return toMarkdown(tile.html ?? '');
    case 'table': {
      const rows = [...tile.rows!.map((row, y) => row.map((_, x) => cellValue(tile.rows!, y, x))), ...footRow(tile.rows!, tile.heads)].map((row) => `| ${row.map(cell).join(' | ')} |`);
      rows.splice(1, 0, `|${tile.rows![0].map(() => ' --- |').join('')}`);
      return [tile.title && `## ${tile.title}`, rows.join('\n')].filter(Boolean).join('\n\n');
    }
    case 'board': {
      const last = tile.cols!.length - 1;
      return [tile.title && `## ${tile.title}`, ...tile.cols!.map((col, x) => `### ${col.n}\n\n${col.cards.map((card) => `- [${x === last && x ? 'x' : ' '}] ${card.replace(/\n/g, '\n  ')}`).join('\n')}`)]
        .filter(Boolean).join('\n\n');
    }
    case 'link':
      return `[${tile.cap || tile.url}](${tile.url})`;
    case 'plot':
      return `$${plotName(tile)}$`;
    case 'arrow':
      return '';
    case 'area':
      return tile.title ? `# ${tile.title}` : '';
    default:
      return tile.cap ? `*${tile.k === 'file' ? 'File' : 'Picture'}: ${tile.cap}*` : '';
  }
}

/** `size` is what it measures on screen, so thumbnails and readers can draw it without this editor. */
export function writeTile(tile: Tile, size: { w: number; h: number }, mime?: string): CanvasObject {
  const { id, x, y, f, ...rest } = tile;
  const base = {
    id, x: Math.round(x), y: Math.round(y), w: Math.round(size.w), h: Math.round(size.h),
    rotation: 0, z: tile.k === 'area' ? -1 : 0, parentId: null, locked: false, opacity: 1,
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
  // An area lets what is behind it through.
  if (tile.k === 'area') return { fill: `${tile.col ?? HUES[tile.hue][tile.tone]}55`, color: INK, lines: lines.slice(0, 1), fontSize };
  return { fill: HUES[tile.hue][tile.tone], color: textOn(tile.hue, tile.tone), lines: lines.slice(0, room), fontSize };
}
