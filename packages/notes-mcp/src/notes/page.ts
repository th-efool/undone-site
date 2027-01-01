/**
 * A page of notes, read and written with the app's own code: whatever leaves here opens in Undone as the same tiles a person would
 * have made there. Needs the DOM of `dom.ts`.
 */
import { randomUUID } from 'node:crypto';
import type { CanvasDoc, CanvasObject } from '@undone/canvas/core';
import { docToMarkdown } from '../../../canvas/src/blocks/textExport';
import { canvasDocToScene, sceneToCanvasDoc } from '../../../notes-board/src/NotesCanvas/sceneBridge';
import { isTilePage } from '../../../notes-board/src/NotesTiles/elements';
import { readPlot } from '../../../notes-board/src/NotesTiles/plot';
import { clean, fromMarkdown, linesOf, markedLines, toDom } from '../../../notes-board/src/NotesTiles/richtext';
import { readTable, type Head } from '../../../notes-board/src/NotesTiles/sheet';
import { cardsIn, type StudyCard } from '../../../notes-board/src/NotesTiles/study';
import { HUE_NAMES, readTile, tileMarkdown, tileTitle, tileWords, writeTile, type Side, type Tile } from '../../../notes-board/src/NotesTiles/tile';
import { NotesError, type CanvasData, type NoteRecord } from '../storage/types';

export type { Tile, StudyCard };
export const COLORS = HUE_NAMES.map((name) => name.toLowerCase()) as ['red', 'amber', 'teal', 'plum', 'blue'];
export const SHADES = ['deep', 'middle', 'pale'] as const;
export const SIDES = { right: 'r', left: 'l', below: 'b', above: 't' } as const;
const SIDE_NAMES = { r: 'right', l: 'left', b: 'below', t: 'above' } as const;
const GAP = 40;

export interface Box { x: number; y: number; w: number; h: number }
/** What Claude says a tile should hold. Only what is given changes. */
export interface Content {
  markdown?: string;
  title?: string;
  rows?: string[][];
  columns?: { kind?: Head['kind']; total?: Head['foot'] }[];
  chart?: boolean;
  lists?: { name: string; cards: string[]; color?: (typeof COLORS)[number]; limit?: number }[];
  formula?: string;
  url?: string;
  caption?: string;
  color?: (typeof COLORS)[number];
  shade?: (typeof SHADES)[number];
  width?: number;
}

const overlaps = (a: Box, b: Box, gap = 0) => a.x < b.x + b.w + gap && b.x < a.x + a.w + gap && a.y < b.y + b.h + gap && b.y < a.y + a.h + gap;
const around = (boxes: readonly Box[]): Box => {
  const [x, y] = [Math.min(...boxes.map((b) => b.x)), Math.min(...boxes.map((b) => b.y))];
  return { x, y, w: Math.max(...boxes.map((b) => b.x + b.w)) - x, h: Math.max(...boxes.map((b) => b.y + b.h)) - y };
};

/** About how big it will be. The app measures again as soon as the page is opened; this only keeps things from lying on each other. */
function guess(tile: Tile): { w: number; h: number } {
  const lines = (text: string, width: number, size = 16) => Math.max(1, Math.ceil((text.length * size * 0.54) / Math.max(40, width)));
  switch (tile.k) {
    case 'text': {
      const tall = [...toDom(tile.html ?? '').children].reduce((sum, el, index) => {
        const rows = /^(UL|OL)$/.test(el.tagName) ? [...el.children] : [el];
        const size = el.tagName === 'H1' ? 27 : el.tagName === 'H2' || index === 0 ? 22 : 16;
        return sum + 9 + rows.reduce((all, row) => all + lines(row.textContent ?? '', tile.w - (row === el ? 44 : 68), size) * size * 1.5 + (row === el ? 0 : 3), 0);
      }, 36);
      return { w: tile.w, h: Math.round(Math.max(60, tall)) };
    }
    case 'table': {
      const rows = tile.rows!;
      const w = rows[0]!.reduce((sum, _, x) => sum + Math.min(260, Math.max(80, ...rows.map((row) => (row[x] ?? '').length * 8.6 + 28))), 0);
      return { w: Math.round(Math.max(200, w)), h: 50 + rows.length * 38 + (tile.heads?.some((one) => one.foot) ? 38 : 0) };
    }
    case 'board':
      return { w: Math.max(1, tile.cols!.length) * 226 + 20, h: 110 + Math.max(0, ...tile.cols!.map((col) => col.cards.reduce((sum, card) => sum + 22 + lines(card.split('\n', 1)[0]!, 180) * 22, 0))) };
    case 'area':
    case 'arrow':
      return { w: tile.w, h: tile.h ?? 300 };
    case 'image':
    case 'draw':
    case 'plot':
      return { w: tile.w, h: Math.round(tile.w / (tile.ar || 1.5)) + (tile.k === 'plot' ? 60 : tile.cap ? 40 : 0) };
    default:
      return { w: tile.w, h: 100 };
  }
}

/** `[[Name]]` leads to the page with that name, when there is exactly one. */
export type FindPage = (name: string) => string | null;

function toHtml(markdown: string, findPage: FindPage, before = ''): string {
  // Links that were there keep where they led, also when that was one note on a page.
  const known = new Map([...toDom(before).querySelectorAll('a[href^="undone:page/"]')].map((a) => [a.textContent ?? '', a.getAttribute('href')!]));
  return clean(fromMarkdown(markdown).replace(/\[\[([^[\]<>]{1,200})\]\]/g, (whole, name: string) => {
    const plain = toDom(name).textContent ?? name;
    const href = known.get(plain) ?? (findPage(plain) && `undone:page/${findPage(plain)}`);
    return href ? `<a href="${href}">${name}</a>` : whole;
  }));
}

/** One after the other. A list goes on where it stopped. */
function joined(first: string, second: string): string {
  const [a, b] = [toDom(first), toDom(second)];
  const [last, next] = [a.lastElementChild, b.firstElementChild];
  if (last && next && /^(UL|OL)$/.test(last.tagName) && last.tagName === next.tagName && last.className === next.className) {
    [...next.children].forEach((item) => last.append(item));
    next.remove();
  }
  return clean(a.innerHTML + b.innerHTML);
}

export class Page {
  private readonly tiles = new Map<string, Tile>();
  private readonly boxes = new Map<string, Box>();
  private readonly touched = new Set<string>();
  private readonly gone = new Set<string>();
  /** A page from before tiles. It can be read, and is changed in the app only. */
  readonly drawing: boolean;
  private readonly doc: CanvasDoc;

  constructor(private readonly data: CanvasData | undefined, private readonly findPage: FindPage = () => null) {
    this.doc = sceneToCanvasDoc((data ?? null) as Parameters<typeof sceneToCanvasDoc>[0]);
    this.drawing = !isTilePage(this.doc, true);
    for (const object of Object.values(this.doc.objects)) {
      const tile = readTile(object);
      if (!tile) continue;
      this.tiles.set(tile.id, tile);
      this.boxes.set(tile.id, { x: object.x, y: object.y, w: object.w, h: object.h });
    }
  }

  /** From top to bottom, with what is joined kept together. */
  list(): Tile[] {
    const roots = [...this.tiles.values()].filter((tile) => !this.parent(tile));
    const place = (tile: Tile) => this.boxes.get(tile.id)!;
    const order = (a: Tile, b: Tile) => Math.round((place(a).y - place(b).y) / 60) || place(a).x - place(b).x || (a.id < b.id ? -1 : 1);
    const shape = (tile: Tile): Tile[] => [tile, ...this.children(tile.id).sort(order).flatMap(shape)];
    const listed = roots.sort(order).flatMap(shape);
    return [...listed, ...[...this.tiles.values()].filter((tile) => !listed.includes(tile))];
  }
  private parent = (tile: Tile) => (tile.p ? this.tiles.get(tile.p.id) : undefined);
  private children = (id: string) => [...this.tiles.values()].filter((tile) => tile.p?.id === id);
  private group(tile: Tile): Tile[] {
    const all = [tile];
    for (const one of all) for (const next of [this.parent(one), ...this.children(one.id)]) if (next && !all.includes(next)) all.push(next);
    return all;
  }

  get(id: string): Tile {
    const tile = this.tiles.get(id);
    if (!tile) throw new NotesError(`There is no tile "${id}" on this page. Read the note for its tiles.`);
    return tile;
  }

  markdown(): string {
    if (this.drawing) return docToMarkdown(this.doc, { includeMissingMediaNote: true });
    return this.list().map(tileMarkdown).filter(Boolean).join('\n\n');
  }

  describe(tile: Tile) {
    const picture = tile.k === 'image' || tile.k === 'draw';
    return {
      id: tile.id,
      kind: picture ? 'picture' : tile.k,
      color: COLORS[tile.hue],
      ...(tile.tone !== 1 && { shade: SHADES[tile.tone] }),
      ...(tile.p && this.parent(tile) && { joinedTo: tile.p.id, side: SIDE_NAMES[tile.p.s] }),
      ...(tile.links?.length && { links: tile.links.map(({ to, label, dir }) => ({ to, ...(label && { label }), ...(dir && { arrow: dir === 2 ? 'both' : 'to' }) })) }),
      ...(tile.lock && { locked: true }),
      ...(tile.k === 'table' ? { title: tile.title, rows: tile.rows, ...(tile.heads && { columns: tile.heads.map(({ kind, foot }) => ({ kind, total: foot })) }), ...(tile.chart && { chart: true }) }
        : tile.k === 'board' ? { title: tile.title, lists: tile.cols!.map(({ n, cards, hue, max }) => ({ name: n, cards, ...(hue !== undefined && { color: COLORS[hue] }), ...(max && { limit: max }) })) }
          : tile.k === 'area' ? { title: tile.title }
            : tile.k === 'arrow' ? { ...(tile.title && { title: tile.title }), ...(tile.on?.[0] && { from: tile.on[0].id }), ...(tile.on?.[1] && { to: tile.on[1].id }) }
            : tile.k === 'plot' ? { formula: tile.plot!.f }
              : tile.k === 'link' ? { url: tile.url, caption: tile.cap }
                : tile.k === 'text' ? { markdown: tileMarkdown(tile) }
                  : { caption: tile.cap, ...(tile.name && { name: tile.name }), ...(tile.ocr && { wordsInPicture: tile.ocr }) }),
    };
  }

  /** Every word in a tile, also those read from a picture. */
  words(tile: Tile): string {
    return [tileWords(tile), tile.ocr, tile.url].filter(Boolean).join('\n');
  }

  /** The cards to study in a tile, made from `Question :: Answer` and from ==marked== words. */
  cards(tile: Tile): StudyCard[] {
    return tile.html && /::|<mark>/.test(tile.html) ? cardsIn(markedLines(tile.html), tileTitle(tile)) : [];
  }

  private change(tile: Tile) {
    if (tile.lock) throw new NotesError(`Tile "${tile.id}" is locked. It can be unlocked in Undone.`);
    this.touched.add(tile.id);
  }
  /** What is remembered of its study cards, which a lock doesn't stop. */
  remember(id: string, sr: Tile['sr']) {
    this.get(id).sr = sr;
    this.touched.add(id);
  }

  private fill(tile: Tile, content: Content) {
    const wrong = (what: string) => new NotesError(`A ${tile.k} tile takes ${what}.`);
    const only = (...names: (keyof Content)[]) => {
      const extra = Object.keys(content).find((name) => content[name as keyof Content] !== undefined && ![...names, 'color', 'shade', 'width'].includes(name));
      if (extra) throw wrong(`${names.join(', ')}, not ${extra}`);
    };
    if (content.color) tile.hue = COLORS.indexOf(content.color);
    if (content.shade) tile.tone = SHADES.indexOf(content.shade);
    if (content.width) tile.w = content.width;
    switch (tile.k) {
      case 'text': {
        only('markdown');
        if (content.markdown === undefined) return;
        tile.html = toHtml(content.markdown, this.findPage, tile.html);
        if (!content.width && !tile.p && linesOf(tile.html).join('').length > 220) tile.w = Math.max(tile.w, 440);
        return;
      }
      case 'table': {
        only('title', 'rows', 'columns', 'chart');
        if (content.title !== undefined) tile.title = content.title;
        if (content.rows) {
          const width = Math.max(1, ...content.rows.map((row) => row.length));
          tile.rows = content.rows.map((row) => [...row, ...Array<string>(width - row.length).fill('')]);
          if (tile.heads) tile.heads = tile.heads.slice(0, width);
          delete tile.only;
        }
        if (content.columns) tile.heads = content.columns.slice(0, tile.rows![0]!.length).map(({ kind, total }, x) => ({ ...(tile.heads?.[x]?.w && { w: tile.heads[x]!.w }), ...(kind && { kind }), ...(total && { foot: total }) }));
        if (content.chart !== undefined) tile.chart = content.chart || undefined;
        return;
      }
      case 'board':
        only('title', 'lists');
        if (content.title !== undefined) tile.title = content.title;
        if (content.lists) tile.cols = content.lists.map(({ name, cards, color, limit }) => ({ n: name, cards, ...(color && { hue: COLORS.indexOf(color) }), ...(limit && { max: limit }) }));
        return;
      case 'plot': {
        only('formula');
        if (content.formula === undefined) return;
        const plot = readPlot(content.formula, tile.plot);
        if (!plot) throw new NotesError(`"${content.formula}" can't be drawn as a graph. Write it like x^2 + 3 or sin(x).`);
        tile.plot = plot;
        return;
      }
      case 'link':
        only('url', 'caption');
        if (content.url !== undefined) {
          const url = URL.canParse(content.url) ? new URL(content.url) : null;
          if (!url || !/^https?:$/.test(url.protocol)) throw new NotesError('A link needs an address that starts with https://.');
          Object.assign(tile, { url: url.href, host: url.hostname.replace(/^www\./, '') });
        }
        if (content.caption !== undefined) tile.cap = content.caption;
        tile.cap ||= tile.host;
        return;
      case 'area':
      case 'arrow':
        only('title');
        if (content.title !== undefined) tile.title = content.title;
        return;
      default:
        only('caption');
        if (content.caption !== undefined) tile.cap = content.caption;
    }
  }

  add(kind: 'text' | 'table' | 'board' | 'plot' | 'link' | 'area', content: Content, how: { id?: string; joinTo?: string; side?: Side; around?: string[] } = {}): Tile {
    const id = how.id ?? randomUUID();
    if (!/^[\w-]{1,80}$/.test(id)) throw new NotesError(`"${id}" can't be used as an id. Use letters, digits and hyphens.`);
    if (this.tiles.has(id)) throw new NotesError(`There already is a tile "${id}" on this page.`);
    const needs = { text: 'markdown', table: 'rows', board: 'lists', plot: 'formula', link: 'url', area: 'title' } as const;
    if (content[needs[kind]] === undefined) throw new NotesError(`A ${kind} tile needs ${needs[kind]}.`);
    const all = [...this.tiles.values()];
    const tile: Tile = {
      id, k: kind, x: 0, y: 0, w: kind === 'plot' ? 360 : 300, tone: kind === 'area' ? 2 : 1, p: null,
      hue: how.joinTo ? this.get(how.joinTo).hue : all.filter((one) => !one.p).length % COLORS.length,
      at: Math.max(Date.now(), ...all.map((one) => one.at + 1)),
      ...(kind === 'text' && { html: '' }), ...(kind === 'plot' && { ar: 1.5 }), ...((kind === 'table' || kind === 'board') && { title: '' }), ...(kind === 'link' && { cap: '', host: '' }),
    };
    this.fill(tile, content);
    this.tiles.set(id, tile);
    if (how.joinTo) this.join(id, how.joinTo, how.side ?? 'b');
    this.touched.add(id);
    const size = guess(tile);
    if (kind === 'area') {
      const inside = (how.around ?? []).flatMap((one) => this.group(this.get(one)));
      const b = inside.length ? around(inside.map((one) => this.boxes.get(one.id)!)) : { ...this.free(400, 300), w: 340, h: 200 };
      const box = { x: b.x - 30, y: b.y - 60, w: b.w + 60, h: b.h + 90 };
      Object.assign(tile, { x: box.x, y: box.y, w: box.w, h: box.h });
      this.boxes.set(id, box);
    } else this.boxes.set(id, tile.p ? { x: 0, y: 0, ...size } : { ...this.free(size.w, size.h), ...size });
    this.settle();
    return tile;
  }

  update(id: string, content: Content, append?: string) {
    const tile = this.get(id);
    this.change(tile);
    this.fill(tile, content);
    if (append !== undefined) {
      if (tile.k !== 'text') throw new NotesError('Only text can be added to the end of a text tile. For a table or a board, send all of it.');
      tile.html = joined(tile.html ?? '', toHtml(append, this.findPage));
    }
    this.resize(tile);
  }

  /** Changes words where they stand and leaves everything around them as it is. */
  replaceText(id: string, find: string, replace: string) {
    const tile = this.get(id);
    this.change(tile);
    const swap = (text: string) => {
      const count = text.split(find).length - 1;
      return { count, text: count === 1 ? text.replace(find, () => replace) : text };
    };
    let count = 0;
    if (tile.k === 'text') {
      const dom = toDom(tile.html ?? '');
      const walk = (node: globalThis.Node) => {
        if (node.nodeType === 3) {
          const done = swap((node as Text).data);
          count += done.count;
          if (done.count === 1) (node as Text).data = done.text;
        } else node.childNodes.forEach(walk);
      };
      walk(dom);
      if (count === 1) tile.html = clean(dom.innerHTML);
    } else if (tile.k === 'table' || tile.k === 'board') {
      const each = (text: string) => { const done = swap(text); count += done.count; return done.text; };
      const next = tile.k === 'table' ? { rows: tile.rows!.map((row) => row.map(each)) } : { cols: tile.cols!.map((col) => ({ ...col, n: each(col.n), cards: col.cards.map(each) })) };
      if (count === 1) Object.assign(tile, next);
    } else throw new NotesError('replace-text works on text, tables and boards.');
    if (count !== 1) throw new NotesError(count ? `"${find.slice(0, 80)}" is there ${count} times. Give more of the words around it.` : `"${find.slice(0, 80)}" isn't in that tile, or its words are styled differently. Leave out signs such as ** and ==.`);
    this.resize(tile);
  }

  join(id: string, to: string, side: Side) {
    const [tile, other] = [this.get(id), this.get(to)];
    if ([tile.k, other.k].some((k) => k === 'area' || k === 'arrow')) throw new NotesError('Areas and arrows are never joined to other tiles.');
    for (let up: Tile | undefined = other; up; up = this.parent(up)) if (up === tile) throw new NotesError(`"${to}" already hangs on "${id}", so it can't be joined the other way round.`);
    this.change(tile);
    tile.p = { id: to, s: side, o: 0 };
    // At the end of the edge, after what is already there.
    const there = this.children(to).filter((one) => one !== tile && one.p!.s === side);
    if (there.length) tile.p.o = Math.max(...there.map((one) => one.p!.o)) + 1;
    if (this.boxes.has(id)) this.settle();
  }

  unjoin(id: string) {
    const tile = this.get(id);
    if (!tile.p) return;
    this.change(tile);
    tile.p = null;
    const b = around(this.shapeBelow(tile).map((one) => this.boxes.get(one.id)!));
    Object.assign(this.boxes.get(id)!, this.free(b.w, b.h, new Set(this.shapeBelow(tile).map((one) => one.id))));
    this.settle();
  }
  private shapeBelow = (tile: Tile): Tile[] => [tile, ...this.children(tile.id).flatMap((one) => this.shapeBelow(one))];

  link(id: string, to: string, how: { label?: string; arrow?: 'none' | 'to' | 'both' } | null) {
    const tile = this.get(id);
    this.get(to);
    if (id === to) throw new NotesError('A tile can\'t be linked to itself.');
    this.change(tile);
    const rest = (tile.links ?? []).filter((link) => link.to !== to);
    const dir = how?.arrow === 'both' ? 2 : how?.arrow === 'to' ? 1 : undefined;
    const links = how ? [...rest, { to, ...(how.label && { label: how.label.slice(0, 80) }), ...(dir && { dir: dir as 1 | 2 }) }] : rest;
    if (links.length) tile.links = links;
    else delete tile.links;
  }

  /** Takes a tile off the page. What hung on it hangs on what it hung on, or stands alone. */
  remove(id: string) {
    const tile = this.get(id);
    this.change(tile);
    for (const child of this.children(id)) {
      child.p = tile.p ? { ...child.p!, id: tile.p.id } : null;
      this.touched.add(child.id);
    }
    for (const other of this.tiles.values()) {
      if (!other.links?.some((link) => link.to === id)) continue;
      other.links = other.links.filter((link) => link.to !== id);
      if (!other.links.length) delete other.links;
      this.touched.add(other.id);
    }
    this.tiles.delete(id);
    this.boxes.delete(id);
    this.touched.delete(id);
    this.gone.add(id);
    this.settle();
  }

  /** The first free place, right of what is there and then below it. */
  private free(w: number, h: number, without: ReadonlySet<string> = new Set()): { x: number; y: number } {
    const boxes = [...this.boxes].filter(([id]) => !without.has(id) && !['area', 'arrow'].includes(this.tiles.get(id)?.k ?? '')).map(([, box]) => box);
    if (!boxes.length) return { x: 0, y: 0 };
    const all = around(boxes);
    const wide = Math.max(1400, all.w);
    let [x, y] = [all.x, all.y];
    for (let n = 0; n < 4000; n += 1) {
      const other = boxes.find((box) => overlaps({ x, y, w, h }, box, GAP - 1));
      if (!other) return { x, y };
      x = other.x + other.w + GAP;
      if (x + w > all.x + wide) [x, y] = [all.x, y + 40];
    }
    return { x: all.x, y: all.y + all.h + GAP };
  }

  private resize(tile: Tile) {
    if (tile.k !== 'area' && tile.k !== 'arrow') Object.assign(this.boxes.get(tile.id)!, guess(tile));
    this.settle();
  }

  /** Puts what is joined against what it is joined to, the way the app does, and moves whole shapes out of each other's way. */
  private settle() {
    const done: { top: Tile; box: Box }[] = [];
    const tops = [...this.tiles.values()].filter((tile) => !this.parent(tile) && tile.k !== 'area' && tile.k !== 'arrow').sort((a, b) => this.boxes.get(a.id)!.y - this.boxes.get(b.id)!.y);
    for (const top of tops) {
      const placed = [this.boxes.get(top.id)!];
      const queue = [top];
      for (const parent of queue) {
        const A = this.boxes.get(parent.id)!;
        for (const child of this.children(parent.id).sort((a, b) => a.p!.o - b.p!.o)) {
          const B = this.boxes.get(child.id)!;
          const { s, o } = child.p!;
          const level = s === 'r' || s === 'l';
          if (level) Object.assign(B, { x: s === 'r' ? A.x + A.w : A.x - B.w, y: A.y + Math.max(24 - B.h, Math.min(o, A.h - 24)) });
          else Object.assign(B, { x: A.x + Math.max(24 - B.w, Math.min(o, A.w - 24)), y: s === 'b' ? A.y + A.h : A.y - B.h });
          for (let n = 0; n < 60; n += 1) {
            const other = placed.find((box) => overlaps({ x: B.x + 1, y: B.y + 1, w: B.w - 2, h: B.h - 2 }, box));
            if (!other) break;
            if (s === 'r') B.x = other.x + other.w;
            else if (s === 'l') B.x = other.x - B.w;
            else if (s === 'b') B.y = other.y + other.h;
            else B.y = other.y - B.h;
          }
          placed.push(B);
          queue.push(child);
        }
      }
      let box = around(placed);
      for (let n = 0; n < 200; n += 1) {
        const other = done.find((one) => overlaps(box, one.box, 12));
        if (!other) break;
        const down = other.box.y + other.box.h + GAP - box.y;
        placed.forEach((one) => { one.y += down; });
        box = { ...box, y: box.y + down };
      }
      done.push({ top, box });
    }
  }

  /** Whole shapes side by side, in the order they are read. */
  tidy() {
    const shapes = this.list().filter((tile) => !this.parent(tile) && tile.k !== 'area' && tile.k !== 'arrow').map((top) => { const tiles = this.shapeBelow(top); return { tiles, b: around(tiles.map((one) => this.boxes.get(one.id)!)) }; });
    if (!shapes.length) return;
    const wide = Math.max(1100, ...shapes.map(({ b }) => b.w), Math.sqrt(shapes.reduce((sum, { b }) => sum + (b.w + GAP) * (b.h + GAP), 0) * 1.7));
    const placed: Box[] = [];
    for (const { tiles, b } of shapes) {
      let best: { x: number; y: number } | null = null;
      for (const x of [0, ...placed.map((p) => p.x + p.w + GAP)]) {
        if (x + b.w > wide + 1) continue;
        let y = 0;
        for (let other = placed.find((p) => overlaps({ x, y, w: b.w, h: b.h }, p, GAP - 1)); other; other = placed.find((p) => overlaps({ x, y, w: b.w, h: b.h }, p, GAP - 1))) y = other.y + other.h + GAP;
        if (!best || y < best.y || (y === best.y && x < best.x)) best = { x, y };
      }
      placed.push({ ...best!, w: b.w, h: b.h });
      this.moveBy(tiles, best!.x - b.x, best!.y - b.y);
    }
  }
  private moveBy(tiles: readonly Tile[], x: number, y: number) {
    for (const tile of tiles) { const box = this.boxes.get(tile.id)!; box.x += x; box.y += y; }
  }

  /** A map: one tile in the middle, what it is linked to on both sides, what those are linked to further out. */
  map(center: string) {
    const top = (id: string) => { let tile = this.get(id); for (let up = this.parent(tile); up; up = this.parent(tile)) tile = up; return tile.id; };
    const near = new Map<string, Set<string>>();
    const tie = (a: string, b: string) => { if (a !== b) near.set(a, (near.get(a) ?? new Set()).add(b)); };
    for (const tile of this.tiles.values()) for (const { to } of tile.links ?? []) if (this.tiles.has(to)) { tie(top(tile.id), top(to)); tie(top(to), top(tile.id)); }
    const seen = new Set([top(center)]);
    const under = new Map<string, string[]>();
    const queue = [top(center)];
    for (const id of queue) {
      const next = [...(near.get(id) ?? [])].filter((one) => !seen.has(one));
      next.forEach((one) => { seen.add(one); queue.push(one); });
      under.set(id, next);
    }
    if (seen.size < 2) throw new NotesError('Nothing is linked to that tile yet. Add links first.');
    const shape = (id: string) => this.shapeBelow(this.get(id));
    const box = (id: string) => around(shape(id).map((one) => this.boxes.get(one.id)!));
    const tall = (id: string): number => Math.max(box(id).h, under.get(id)!.reduce((sum, one) => sum + tall(one) + GAP, -GAP));
    const put = (id: string, x: number, y: number) => { const b = box(id); this.moveBy(shape(id), x - b.x, y - b.y); };
    const SPACE = 130;
    const grow = (ids: string[], edge: number, middle: number, way: 1 | -1) => {
      let y = middle - (ids.reduce((sum, id) => sum + tall(id) + GAP, -GAP)) / 2;
      for (const id of ids) {
        const [b, all] = [box(id), tall(id)];
        put(id, way > 0 ? edge + SPACE : edge - SPACE - b.w, y + (all - b.h) / 2);
        grow(under.get(id)!, way > 0 ? edge + SPACE + b.w : edge - SPACE - b.w, y + all / 2, way);
        y += all + GAP;
      }
    };
    const root = top(center);
    put(root, 0, 0);
    const b = box(root);
    // Whichever side is shorter takes the next one.
    const sides: [string[], string[]] = [[], []];
    const sizes = [0, 0];
    for (const id of under.get(root)!) { const side = sizes[0]! <= sizes[1]! ? 0 : 1; sides[side].push(id); sizes[side]! += tall(id) + GAP; }
    grow(sides[0], b.w, b.h / 2, 1);
    grow(sides[1], 0, b.h / 2, -1);
    // What has nothing to do with it goes below.
    const rest = this.list().filter((tile) => !this.parent(tile) && tile.k !== 'area' && tile.k !== 'arrow' && !seen.has(tile.id));
    const all = around([...seen].map(box));
    let x = all.x;
    for (const tile of rest) { const size = box(tile.id); put(tile.id, x, all.y + all.h + 2 * GAP); x += size.w + GAP; }
  }

  /** Markdown as tiles: a tile for each part under a heading, and tables as tables joined to theirs. `one` keeps the words together. */
  addMarkdown(markdown: string, one = false): string[] {
    type Part = { text: string } | { rows: string[][]; title?: string };
    const sections: Part[][] = [];
    let section: Part[] = [];
    let words: string[] = [];
    let code = false;
    const endWords = () => { const text = words.join('\n').trim(); if (text) section.push({ text }); words = []; };
    const endSection = () => { endWords(); if (section.length) sections.push(section); section = []; };
    const lines = markdown.replace(/\r/g, '').split('\n');
    for (let n = 0; n < lines.length; n += 1) {
      const line = lines[n]!;
      if (/^\s*```/.test(line)) code = !code;
      if (!code && !one && /^#{1,2}\s/.test(line)) endSection();
      if (!code && line.trim().startsWith('|')) {
        let end = n;
        while (end < lines.length && lines[end]!.trim().startsWith('|')) end += 1;
        const rows = readTable(lines.slice(n, end).join('\n'));
        if (rows) {
          endWords();
          // A heading with nothing but a table under it is the table's title.
          const last = section.at(-1);
          const title = last && 'text' in last ? /^#{1,3} ([^\n]+)$/.exec(last.text)?.[1] : undefined;
          if (title) section.pop();
          section.push({ rows, ...(title && { title: title.replace(/[*_=`]/g, '') }) });
          n = end - 1;
          continue;
        }
      }
      words.push(line);
    }
    endSection();
    return sections.flatMap((parts) => {
      let last: string | undefined;
      return parts.map((part) => {
        const tile = 'rows' in part ? this.add('table', { rows: part.rows, title: part.title }, { joinTo: last }) : this.add('text', { markdown: part.text }, { joinTo: last });
        last = tile.id;
        return tile.id;
      });
    });
  }

  /** The page as the app stores it, with everything that wasn't changed exactly as it was. */
  save(): CanvasData {
    if (this.drawing) throw new NotesError('This page is a drawing from before tiles. It can be read here, and changed in Undone only. Put new things on a new note.');
    const objects = { ...this.doc.objects };
    for (const id of this.gone) delete objects[id];
    for (const [id, tile] of this.tiles) {
      const old = this.doc.objects[id];
      const box = this.boxes.get(id)!;
      [box.x, box.y] = [Math.round(box.x), Math.round(box.y)];
      if (old && !this.touched.has(id) && old.x === box.x && old.y === box.y) continue;
      Object.assign(tile, { x: box.x, y: box.y });
      const next = writeTile(tile, box, old?.type === 'media' ? old.mime : undefined);
      objects[id] = old ? ({ ...next, ...(old.type === 'media' && next.type === 'media' && { meta: { ...old.meta, ...next.meta } }) } as CanvasObject) : next;
    }
    const used = new Set(Object.values(objects).flatMap((object) => (object.type === 'media' ? [object.assetId] : [])));
    const mine = <T>(of: Record<string, T> | undefined) => Object.fromEntries(Object.entries(of ?? {}).filter(([id]) => used.has(id)));
    const doc: CanvasDoc = { ...this.doc, objects, assets: mine(this.doc.assets) };
    const { elements, appState } = canvasDocToScene(doc);
    const assetHashes = mine(this.data?.assetHashes);
    return {
      ...this.data,
      doc: doc as unknown as Record<string, unknown>,
      elements: elements as Record<string, unknown>[],
      appState: { ...appState, ...this.data?.appState },
      assetHashes,
      assetFileIds: Object.keys(assetHashes),
      schemaVersion: 2,
    };
  }
}

/** Every word of a note, for reading and searching. */
export function wordsOf(note: NoteRecord): string {
  if (note.contentType === 'markdown') return note.markdownData?.markdown ?? '';
  if (note.contentType === 'kanban') {
    const { columns = [], cards = [] } = note.kanbanData ?? {};
    const ordered = <T extends { order: number }>(all: T[]) => [...all].sort((a, b) => a.order - b.order);
    return ordered(columns).map((column) => [
      `## ${column.title}`,
      ...ordered(cards.filter((card) => card.columnId === column.id && !card.archivedAt)).map((card) => [
        `- ${card.title}${card.dueDate ?? card.deadline ? ` (due ${(card.dueDate ?? card.deadline)!.slice(0, 10)})` : ''}`,
        ...(card.description?.trim() ? card.description.trim().split('\n').map((line) => `  ${line}`) : []),
        ...(card.checklists ?? []).map((item) => `  - [${item.completed ? 'x' : ' '}] ${item.text}`),
      ].join('\n')),
    ].join('\n')).join('\n\n');
  }
  return new Page(note.canvasData).markdown();
}
