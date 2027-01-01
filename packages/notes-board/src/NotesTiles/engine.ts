/**
 * The page where things are put side by side. Two things pushed together become one shape, and that is the link.
 * Draws straight into the DOM, keeps its content in a canvas store (undo, sync, sharing), and knows nothing of React.
 */
import type { CanvasObject, CanvasStore, Op } from '@undone/canvas/core';
import { download, groupsToMarkdown, inkSvg, mathHtml, printPage, toHtml, toPicture, withMaths, type Box } from './exporting';
import { icon, type IconName } from './icons';
import { areaBox, cornersOf, holds, outline } from './areas';
import { areaColour, mountAreas } from './areaTool';
import { drawn, mountArrows, type Picked } from './arrowTool';
import { shapeOf } from './arrows';
import { curveBetween, type Link } from './links';
import { sumBefore } from './maths';
import { cardMore, cardTitle, withTitle, writeCard, type CardMore } from './cards';
import { findSource, readDoi } from './cite';
import { colourCode } from './code';
import { drawLine, MARKER_COLOURS, movePath, PEN_COLOURS, PEN_NAMES, straighten, toPath, touches, writeLine, type Pen, type Point } from './pen';
import { chartSvg, plotSvg, readPlot } from './plot';
import { mergeHtml } from '../merge';
import { clean, escapeHtml as esc, foldLines, fromMarkdown, PAGE_LINK, inline, isTitle, linesOf, markedLines, toDom } from './richtext';
import { cellValue, FOOT, footValue, isNumber, readTable, sortRows, toCsv, type Head } from './sheet';
import { coast, hang, pace, play, shaken, sparks, SPRING, still } from '../feel';
import { keepSettings, readSettings, type Settings } from './settings';
import { cardsIn, daysUntil, isDue, remember, sameAnswer, today, turned, type Grade, type Memory, type StudyCard } from './study';
import { HUES, HUE_NAMES, INK, readTile, textOn, tileTitle, tileWords, writeTile, type Side, type Spot as Part, type Tile } from './tile';
import {
  DEFAULT_NOTE_SURFACE,
  GRID_SIZES,
  GRID_STYLES,
  NOTE_SURFACES,
  buildGridSvgPattern,
  pickTileHueTone,
  surfaceTokens,
  toCoreGridMode,
  type GridStyleId,
  type ItemColorMode,
  type NotebookStyleRules,
} from '../surfaces';
import { dueIn, lengthLabel, nextDay, readTask, stamp, stampAll } from './when';

/** A task on the page that has a day, for the app's own task list. */
/** Somebody else who has this page open. */
export interface PagePerson { id: string; name: string; color: string; at: string | null; writing: boolean }
export interface PageTask { title: string; year: number; month: number; day: number; time: string | null; minutes: number | null; repeat?: string; done: boolean }
/** Another page that Find may look in. */
export interface OtherPage {
  id: string;
  name: string;
  tiles: Tile[];
  /** In the same notebook. */
  near?: boolean;
  picture?: (tile: Tile) => string;
}
export interface PageName {
  id: string;
  name: string;
  /** Can be linked to, but notes cannot be put on it: a board, or a lesson's drawing. */
  fixed?: boolean;
}

export interface PdfPage { n: number; image: Blob; ar: number; said: NonNullable<Tile['said']> }

export interface TilesOptions {
  store: CanvasStore;
  noteId: string;
  name: () => string;
  readOnly?: boolean;
  onTasks?: (tasks: PageTask[]) => void;
  /** Starts the app's timer for a task written here. */
  focusOn?: (title: string, minutes: number | null) => void;
  /** Reads the words in a picture, on this device. */
  readPicture?: (dataUrl: string) => Promise<string>;
  /** Where the words in a picture stand, as parts of its width and height. */
  findWords?: (dataUrl: string) => Promise<[number, number, number, number][]>;
  /** The pages of a PDF as pictures with their words, one by one. */
  readPdf?: (file: Blob, most: number, onPage: (page: PdfPage) => Promise<void>) => Promise<number>;
  otherPages?: () => Promise<OtherPage[]>;
  /** Keeps how cards on another page were remembered. */
  remember?: (page: string, how: Record<string, Record<string, Memory>>) => Promise<void>;
  /** The day these notes are studied for, as `YYYY-MM-DD`. */
  examOn?: () => string | null;
  openPage?: (id: string, tile?: string) => void;
  /** The names of the other pages, for `[[`. */
  pages?: () => PageName[];
  newPage?: (name: string) => Promise<string>;
  /** Puts notes on another page, under what is there. */
  send?: (page: string, objects: CanvasObject[]) => Promise<void>;
  /** The address of this page, or of one note on it. */
  address?: (tile?: string) => string;
  /** Letting other people read this page. `on` when somebody already can. */
  share?: () => { on: boolean; open: () => void } | null;
  onWhere?: (tile: string | null, writing: boolean) => void;
  /** The note a link pointed at, once. */
  goTo?: () => string | null;
  /** A place in the app's own bar for Find, Export and the rest. Without one they float on the page. */
  toolbar?: HTMLElement | null;
  notebookStyle?: () => NotebookStyleRules | undefined;
  onOpenNotebookStyle?: () => void;
  defaultPage?: { background?: string; gridStyle?: GridStyleId; gridSize?: number };
}
export interface TilesHandle { destroy: () => void; setTasksDone: (done: ReadonlyMap<string, boolean | string>) => void; refreshTools: () => void; setPeople: (people: readonly PagePerson[]) => void }

type Live = HTMLElement;
interface MenuItem { icon?: IconName; label: string; hint?: string; danger?: boolean; words?: string; swatch?: number; more?: () => Menu; run: () => void }
type Menu = (MenuItem | '-')[];

const MAX_BYTES = 5 * 1024 * 1024 - 1024;
/** There, Ctrl and a click is the right button. */
const MAC = typeof navigator !== 'undefined' && /Mac/.test(navigator.platform);
const uid = () => (crypto.randomUUID ? crypto.randomUUID() : `t${Math.random().toString(36).slice(2)}${Date.now().toString(36)}`);
const overlaps = (a: Box, b: Box, gap = 0) => a.x < b.x + b.w + gap && b.x < a.x + a.w + gap && a.y < b.y + b.h + gap && b.y < a.y + a.h + gap;
const OPPOSITE: Record<Side, Side> = { r: 'l', l: 'r', t: 'b', b: 't' };
const STOP = new Set('about after again also because been before being between both could does each from have into just like more most much must need only other over same should some such than that their them then there these they this those through very want were what when where which while will with would your'.split(' '));
const stem = (word: string) => word.toLowerCase().replace(/ies$/, 'y').replace(/(ing|ed|es|s)$/, '');
const keywords = (text: string) => [...(text.match(/[\p{L}\d]{4,}/gu) ?? [])].filter((w) => !STOP.has(w.toLowerCase())).map(stem).filter((w) => w.length > 2);

/** A task or a card, with its day shown as a chip. */
const rich = (text: string) => withMaths(inline(text));
function chip(text: string): string {
  const due = dueIn(text);
  return due ? `${rich(text.replace(due.raw, '').replace(/\s+/g, ' ').trim())} <span class="ut-due${due.late ? ' late' : ''}">${esc(due.label)}</span>` : rich(text);
}

/** A card: its first line, and small marks for what is inside. */
function cardFace(card: string): string {
  const { steps, notes } = cardMore(card);
  const inside = `${steps.length ? `<span class="ut-in">${icon('tasks', 13)}${steps.filter((s) => s.done).length}/${steps.length}</span>` : ''}${notes ? `<span class="ut-in" title="Has notes">${icon('text', 13)}</span>` : ''}`;
  return chip(cardTitle(card)) + inside;
}

const PAGE = `
<div class="ut-stage" data-el="stage"><svg class="ut-grid" data-el="grid" aria-hidden="true"></svg><div class="ut-world" data-el="world"><div class="ut-areas" data-el="areas"></div><svg class="ut-links" data-el="links" width="1" height="1"></svg><svg class="ut-links ut-arrows" data-el="arrows" width="1" height="1"></svg><div class="ut-from" data-el="from"></div></div></div><svg class="ut-inkl" data-el="ink"></svg>
<div class="ut-hello" data-el="hello"><b>Paste, type or drop anything</b></div>
<div class="ut-pill ut-tools" data-el="tools"></div>
<div class="ut-pill ut-dock" data-el="dock"></div>
<div class="ut-bin" data-el="bin" aria-hidden="true">${icon('bin', 20)}<b>Delete</b></div>
<div class="ut-pill ut-zoom" data-el="zoom"><button data-z="out" aria-label="Zoom out" title="Zoom out">${icon('zoomOut', 17)}</button><button data-z="in" aria-label="Zoom in" title="Zoom in">${icon('zoomIn', 17)}</button><button data-z="fit" aria-label="Fit everything on the screen" title="Fit everything">${icon('fit', 17)}</button><button class="ut-mapb" data-z="map" data-el="mapb" aria-label="Map of the page" title="Map of the page">${icon('map', 17)}</button></div>
<div class="ut-map" data-el="map" role="img" aria-label="Map of the page" title="Drag the frame to move, or press to go there"><svg aria-hidden="true"><g data-el="mapin"></g><rect class="here" data-el="maphere" rx="6" vector-effect="non-scaling-stroke"/></svg></div>
<div class="ut-corners" data-el="corners"></div><div class="ut-corners ut-ends" data-el="ends"><button class="ut-corner" data-end="0" aria-label="Where it starts" title="Drag to move this end"></button><button class="ut-corner" data-end="1" aria-label="Where it points" title="Drag to move this end"></button></div><div class="ut-pill ut-bar" data-el="bar"></div><div class="ut-pill ut-fmt" data-el="fmt" role="toolbar" aria-label="Text style"></div>
<div class="ut-seam" data-el="seam"><button data-el="cut" aria-label="Separate these two" title="Separate">${icon('cut', 15)}</button><button data-el="slip" aria-label="Add a note between these two" title="Add between">${icon('plus', 15)}</button></div><button class="ut-grip" data-el="gripc" aria-label="This column" title="Drag to move, press for more"></button><button class="ut-grip row" data-el="gripr" aria-label="This row" title="Drag to move, press for more"></button><div class="ut-ghost" data-el="add"><i>${icon('plus', 15)}</i></div><div class="ut-edge" data-el="edge"></div><div class="ut-pack" data-el="pack"></div><div class="ut-size" data-el="size"></div><div class="ut-size" data-el="sizel"></div><div class="ut-frame" data-el="frame">${['tl', 'tr', 'bl', 'br'].map((one) => `<button data-corner="${one}" tabindex="-1" aria-label="Drag to resize" title="Drag to resize"></button>`).join('')}${['t', 'r', 'b', 'l'].map((one) => `<button data-pull="${one}" tabindex="-1" aria-label="Drag to draw an arrow, press for a note it points to" title="Drag to draw an arrow"></button>`).join('')}</div><button class="ut-snip" data-el="snip" aria-label="Remove this link" title="Remove this link">${icon('cut', 15)}</button><div class="ut-pill ut-bar" data-el="lbar" role="toolbar" aria-label="Link"></div><button class="ut-pill ut-lost" data-el="lost">Back to your notes</button><div class="ut-fly ut-card" data-el="fly"></div>
<div class="ut-over ut-find" data-el="find"><button class="ut-x" aria-label="Close">${icon('close')}</button><input class="ut-q" data-el="q" aria-label="Find anything" autocomplete="off"><div class="ut-find2" data-el="more"></div><div class="ut-fm" data-el="fm"></div><div class="ut-res" data-el="res"></div></div>
<div class="ut-over ut-read" data-el="read"><button class="ut-x" aria-label="Close">${icon('close')}</button><div class="ut-page" data-el="page"></div></div>
<div class="ut-over ut-sheet" data-el="sheet"><section data-el="paper" role="dialog" aria-label="Card"></section></div>
<button class="ut-pill ut-quote" data-el="quote">Make a note of it</button>
<div class="ut-over ut-study" data-el="study"><button class="ut-x" aria-label="Close">${icon('close')}</button><section data-el="card"></section></div>
<div class="ut-mx" data-el="mx"><div><input data-el="mi" placeholder="Type it like x^2/2" aria-label="Formula" autocomplete="off" spellcheck="false"><button class="done">Done</button></div><div class="ut-mk" data-el="mk"></div></div>
<div class="ut-menu" data-el="menu" role="menu"></div><div class="ut-style-pop" data-el="stylePop" role="dialog" aria-label="Page style"></div><div class="ut-peek" data-el="peek"></div><div class="ut-toast" data-el="toast" role="status"></div><input type="file" multiple hidden data-el="file">`;

/** Where each page was looked at last, for as long as the app is open. */
const lastViews = new Map<string, { x: number; y: number; z: number; w: number }>();

export function mountTiles(root: HTMLElement, options: TilesOptions): TilesHandle {
  const { store, readOnly = false } = options;
  root.classList.add('ut');
  root.innerHTML = PAGE;
  const at = Object.fromEntries([...root.querySelectorAll<HTMLElement>('[data-el]')].map((el) => [el.dataset.el!, el])) as Record<string, HTMLElement>;
  const { toolbar } = options;
  if (toolbar) {
    at.tools.className = 'ut-inbar';
    toolbar.append(at.tools);
  }
  const query = at.q as HTMLInputElement;
  const formula = at.mi as HTMLInputElement;
  const off = new AbortController();
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- each listener names the event it gets.
  const listen = (target: EventTarget, type: string, run: (event: any) => void, extra: AddEventListenerOptions = {}) =>
    target.addEventListener(type, run, { signal: off.signal, ...extra });
  const W = () => root.clientWidth;
  const H = () => root.clientHeight;
  const local = (e: { clientX: number; clientY: number }): [number, number] => {
    const box = root.getBoundingClientRect();
    return [e.clientX - box.left, e.clientY - box.top];
  };
  const inPage = (rect: DOMRect): Box => {
    const box = root.getBoundingClientRect();
    return { x: rect.left - box.left, y: rect.top - box.top, w: rect.width, h: rect.height };
  };

  /* ---------- what is on the page ---------- */
  let items: Tile[] = [];
  let hue = 0;
  let selected = new Set<string>();
  const saved = new Map<string, string>();
  const boxes = new Map<string, Box>();
  const tileEls = new Map<string, HTMLElement>();
  const drawnAs = new Map<string, string>();
  const fitted = new Map<string, string>();
  /** The element being typed in, if any. */
  let live: Live | null = null;
  let captionFor: string | null = null;

  const gridPatternId = `ut-grid-${options.noteId.replace(/[^a-zA-Z0-9_-]/g, '') || 'p'}`;
  type StoredPage = { background: string; grid: { mode: 'none' | 'dots' | 'lines'; size: number; style?: GridStyleId; snap?: boolean }; surfaceSet?: boolean; itemColorMode?: ItemColorMode };
  function readPageStyle(): { bg: string; gridStyle: GridStyleId; gridSize: number; snap: boolean; itemColorMode?: ItemColorMode } {
    const pg = store.getDoc().page as StoredPage;
    const explicit = Boolean(pg.surfaceSet);
    const bg = explicit ? pg.background : (pg.background && pg.background !== '#000000' ? pg.background : (options.defaultPage?.background ?? DEFAULT_NOTE_SURFACE));
    const gridStyle: GridStyleId = pg.grid.style ?? (pg.grid.mode === 'dots' ? 'dots' : pg.grid.mode === 'lines' ? 'graph' : (options.defaultPage?.gridStyle ?? 'none'));
    const gridSize = pg.grid.size || options.defaultPage?.gridSize || 24;
    return { bg, gridStyle, gridSize, snap: Boolean(pg.grid.snap), itemColorMode: pg.itemColorMode };
  }
  function drawGrid() {
    const { bg, gridStyle, gridSize } = readPageStyle();
    if (gridStyle === 'none') {
      at.grid.innerHTML = '';
      return;
    }
    const tokens = surfaceTokens(bg);
    let step = gridSize * view.z;
    while (step < 14) step *= 2;
    while (step > 88) step /= 2;
    const ox = ((view.x % step) + step) % step;
    const oy = ((view.y % step) + step) % step;
    at.grid.innerHTML = buildGridSvgPattern(gridPatternId, gridStyle, step, ox, oy, tokens.grid, tokens.gridMajor);
  }
  function applyPageSurface() {
    const { bg } = readPageStyle();
    const t = surfaceTokens(bg);
    root.style.setProperty('--mist', t.bg);
    root.style.setProperty('--ink', t.ink);
    root.style.setProperty('--line', t.line);
    root.style.setProperty('--soft', t.soft);
    root.style.setProperty('--note-pill-bg', t.pillBg);
    root.style.setProperty('--note-pill-ink', t.pillInk);
    root.style.setProperty('--note-pill-shadow', t.pillShadow);
    root.style.setProperty('--note-danger', t.danger);
    root.dataset.noteBg = t.bg;
    root.dataset.noteDark = String(t.dark);
    const ws = toolbar?.closest<HTMLElement>('[data-notes-workspace]');
    if (ws) {
      ws.style.setProperty('--bar-bg', t.bg);
      ws.style.setProperty('--bar-ink', t.ink);
      ws.style.setProperty('--bar-soft', t.soft);
      ws.style.setProperty('--note-pill-bg', t.pillBg);
      ws.style.setProperty('--note-pill-ink', t.pillInk);
      ws.style.setProperty('--note-pill-shadow', t.pillShadow);
    }
    drawGrid();
    tools();
  }
  function setPageStyle(patch: { bg?: string; gridStyle?: GridStyleId; gridSize?: number; snap?: boolean; itemColorMode?: ItemColorMode }) {
    const cur = readPageStyle();
    const nextBg = patch.bg ?? cur.bg;
    const nextStyle = patch.gridStyle ?? cur.gridStyle;
    const nextSize = patch.gridSize ?? cur.gridSize;
    const nextSnap = patch.snap ?? cur.snap;
    const nextColorMode = patch.itemColorMode ?? cur.itemColorMode;
    applying = true;
    try {
      store.apply([{
        op: 'page',
        set: {
          background: nextBg,
          surfaceSet: true,
          ...(nextColorMode !== undefined && { itemColorMode: nextColorMode }),
          grid: { mode: toCoreGridMode(nextStyle), size: nextSize, style: nextStyle, snap: nextSnap },
        } as unknown as Partial<CanvasStore['getDoc'] extends () => infer D ? D extends { page: infer P } ? P : never : never>,
      }]);
    } finally {
      applying = false;
    }
    applyPageSurface();
    if (at.stylePop.style.display === 'block') renderStylePop();
  }
  function recolorAllTiles() {
    const { bg, itemColorMode } = readPageStyle();
    const rules = itemColorMode ? { ...options.notebookStyle?.(), itemColorMode } : options.notebookStyle?.();
    const recent: { hue: number; tone: number }[] = [];
    for (const tile of items) {
      if (tile.p) {
        const parent = get(tile.p.id);
        if (parent) {
          tile.hue = parent.hue;
          tile.tone = parent.tone;
          continue;
        }
      }
      const picked = pickTileHueTone(rules, bg, tile.k, recent, HUES);
      tile.hue = picked.hue;
      tile.tone = picked.tone;
      recent.push(picked);
    }
    commit();
  }
  const areas = mountAreas({
    root, layer: at.areas, handles: at.corners, ink: at.ink, bar: at.bar, pop: at.stylePop, readOnly,
    coarse: Boolean(window.matchMedia?.('(pointer: coarse)').matches),
    listen, size: () => [W(), H()], zoom: () => view.z, toScreen: (x, y) => toScreen(x, y), toWorld: (x, y) => toWorld(x, y), local,
    follow: (e, move, end) => follow(e, move, end), onEsc: (run) => { undoDrag = run; }, pushEdge: (b, moved) => pushEdge(b, moved),
    items: () => items, group: (tile) => group(tile), boxOf: (tile) => boxOf(tile)!,
    arrowsIn: (corners) => arrows.inside((point) => holds(corners, point)).filter((i) => !i.lock), arrow: (id) => arrows.find(id),
    clear: () => { stopTyping(); selected.clear(); pickedLink = null; },
    render: () => render(), layout: () => layout(), commit: (step) => commit(step), undo: () => undo(),
    pickNotes: (list) => { selected = new Set(list.map((i) => i.id)); render(); },
    copyNotes: (list, x, y) => duplicate(list, [x, y]), dropNotes: (list) => remove(list.map((i) => i.id)),
    closeMenu: () => closeMenu(), openMenu: (menu, where) => openMenu(menu, where), toast: (words_, back) => toast(words_, back), tell: (key, words_) => hintOnce(key, words_),
    dock: () => dock(), show: (area) => bringIn(area), id: uid, clock: () => clock(),
  });
  const arrows = mountArrows({
    root, layer: at.arrows as unknown as SVGElement, handles: at.ends, ink: at.ink, pop: at.stylePop, readOnly,
    listen, zoom: () => view.z, toScreen: (x, y) => toScreen(x, y), toWorld: (x, y) => toWorld(x, y), local,
    follow: (e, move, end) => follow(e, move, end), onEsc: (run) => { undoDrag = run; }, pushEdge: (b, moved) => pushEdge(b, moved),
    boxOf: (id) => boxes.get(id), noteAt: (x, y) => items.findLast((i) => overlaps({ x, y, w: 0, h: 0 }, boxes.get(i.id)!)),
    joined: (a, b) => group(get(a)!).includes(get(b)!),
    link: (from, to, look) => {
      const [a, b] = [get(from)!, get(to)!];
      const old = linkOf(`${to}|${from}`) ?? linkOf(`${from}|${to}`);
      if (old) Object.assign(old.link, look);
      else a.links = [...(a.links ?? []), { to: b.id, ...look }];
      pickedLink = old ? `${old.from.id}|${old.to.id}` : `${from}|${to}`;
      commit();
    },
    picked: () => pickedLink, pick: (key) => { pickedLink = key; },
    clear: () => { stopTyping(); selected.clear(); areas.choose(null); pickedLink = null; },
    render: () => render(), commit: (step) => commit(step), dock: () => dock(), toast: (words_, back) => toast(words_, back), tell: (key, words_) => hintOnce(key, words_), id: uid, clock: () => clock(),
  });
  /** What is on the page beside notes. */
  const beyond = () => [...areas.list(), ...arrows.list()];
  const settings: Settings = readSettings();
  /** Answers and gaps are covered, on the page itself. */
  let testing = false;
  /** The picture whose parts are being covered. */
  let covering: string | null = null;
  /** The other pages, once something asked for them. */
  let others: OtherPage[] | null = null;
  let reading: string | null = null;
  let cell: { id: string; r: number; c: number } | null = null;
  let drawing: { strokes: { points: Point[]; pen: Pen }[] } | null = null;
  let pen: Pen = { colour: 0, width: 4, marker: false };
  let rubber = false;
  /** A pen has touched the screen, so a finger or palm moves the page. */
  let penSeen = false;
  /** The picture that is being cut to size. */
  let cropping: string | null = null;
  /** The joined note that was chosen with a press: dragging moves it, not the shape it is part of. */
  let chosen: string | null = null;
  let slidAt = 0;
  /** Areas that were taken in with a box around everything, for as long as these notes are selected. */
  let taken: { ids: string[]; of: string } | null = null;
  const pickedNow = () => [...selected].sort().join();
  const alongAreas = (): Tile[] => (taken && taken.of === pickedNow() ? taken.ids.flatMap((id) => areas.find(id) ?? arrows.find(id) ?? []) : []);
  /** A finger adds to what is selected, until it says it is done. */
  let several = false;
  /** The joined note that came unstuck and can be dragged away. */
  let unstuck: string | null = null;
  let mathsAt: { span: HTMLElement; doc: HTMLElement; update: () => void } | null = null;
  let applying = false;
  /** Ticks from the app's task list that came while somebody was typing. */
  let waiting: ReadonlyMap<string, boolean | string> | null = null;
  const get = (id: string) => items.find((i) => i.id === id);
  const only = () => (selected.size === 1 ? get([...selected][0]) : undefined);
  const picture = (tile: Tile) => (tile.f ? (store.getDoc().assets[tile.f]?.dataUrl ?? '') : '');

  const viewKey = `undone_notes_view:${options.noteId}`;
  // The app may make the same page again at any time; then it stays exactly where it was.
  const before_ = lastViews.get(options.noteId);
  const sameView = Boolean(before_ && before_.w < 600 === root.clientWidth < 600);
  let view = sameView ? { x: before_!.x, y: before_!.y, z: before_!.z } : { x: 60, y: 70, z: 1 };
  let hadView = sameView;
  if (!sameView) try {
    const kept = JSON.parse(localStorage.getItem(viewKey) ?? 'null');
    if (kept && [kept.x, kept.y, kept.z].every(Number.isFinite) && kept.z >= 0.08 && kept.z <= 2.5 && (!kept.w || kept.w < 600 === root.clientWidth < 600)) {
      view = kept;
      hadView = true;
    }
  } catch { /* Private windows may refuse; the page then opens showing everything. */ }
  let viewTimer = 0;
  const keepView = () => {
    clearTimeout(viewTimer);
    viewTimer = window.setTimeout(() => {
      try {
        localStorage.setItem(viewKey, JSON.stringify({ ...view, w: root.clientWidth }));
      } catch { /* Same as above. */ }
    }, 300);
  };

  const written = (tile: Tile): CanvasObject =>
    writeTile(tile, boxes.get(tile.id) ?? { w: tile.w, h: tile.h ?? 100 }, tile.f ? store.getDoc().assets[tile.f]?.mime : undefined);

  function load() {
    const typing = live ? own(live) : undefined;
    const all = Object.values(store.getDoc().objects).flatMap((object) => readTile(object) ?? []);
    if (typing?.k === 'text' && live && isDoc(live)) {
      const was = saved.get(typing.id);
      const base = was && readTile(JSON.parse(was) as CanvasObject)?.html;
      const theirs = all.find((i) => i.id === typing.id)?.html;
      if (base !== undefined && theirs !== undefined && theirs !== base) {
        forks.push({ base: base as string, theirs });
        saved.set(typing.id, JSON.stringify(store.getDoc().objects[typing.id]));
      }
    }
    areas.load(all.filter((i) => i.k === 'area'));
    arrows.load(all.filter((i) => i.k === 'arrow'));
    items = all.filter((i) => i.k !== 'area' && i.k !== 'arrow');
    if (typing) items = [...items.filter((i) => i.id !== typing.id), typing];
    items.sort((a, b) => a.at - b.at || (a.id < b.id ? -1 : 1));
    selected = new Set([...selected].filter(get));
    applyPageSurface();
    render();
    const typed_ = typing && saved.get(typing.id);
    saved.clear();
    if (typing && typed_) saved.set(typing.id, typed_);
    for (const tile of [...items, ...beyond()]) if (tile !== typing) saved.set(tile.id, JSON.stringify(written(tile)));
    homes = areas.homes();
  }

  /** Which notes stood in which area when the page was last saved. */
  let homes: ReturnType<typeof areas.homes> = [];
  /** One step to undo. `skip` is for what the page finds out by itself. */
  function commit(history: 'push' | 'merge' | 'skip' = 'push') {
    render();
    if (readOnly) return;
    arrows.settle();
    const ops: Op[] = [];
    const left = new Set(saved.keys());
    for (const tile of [...items, ...beyond()]) {
      left.delete(tile.id);
      if (tile.k === 'text' && !tileWords(tile).trim() && live && own(live) === tile) continue; // Nothing written yet.
      const object = written(forks.length && live && own(live) === tile ? { ...tile, html: withTheirs(tile.html ?? '') } : tile);
      const text = JSON.stringify(object);
      if (saved.get(tile.id) === text) continue;
      saved.set(tile.id, text);
      ops.push({ op: 'put', object });
    }
    for (const id of left) {
      saved.delete(id);
      ops.push({ op: 'remove', id });
    }
    const used = new Set(items.map((i) => i.f));
    for (const id of Object.keys(store.getDoc().assets)) if (!used.has(id)) ops.push({ op: 'removeAsset', id } as Op);
    if (ops.length) {
      applying = true;
      try {
        store.apply(ops, { history });
      } finally {
        applying = false;
      }
    }
    homes = areas.homes();
    if (waiting && !live) {
      const ticks = waiting;
      waiting = null;
      setTasksDone(ticks);
    }
    tellTasks();
    void readPictures();
  }
  function pickAll() {
    areas.choose(null);
    selected = new Set(items.map((i) => i.id));
    taken = { ids: beyond().map((i) => i.id), of: pickedNow() };
    render();
  }
  const undo = () => flow(() => store.undo());
  const redo = () => flow(() => store.redo());

  /* ---------- how things move ---------- */
  /** Everything this changes is seen to move there: what goes somewhere else slides, what is new pops up, what is gone shrinks away. */
  function flow<T>(run: () => T, how: { time?: number; from?: ReadonlyMap<string, Box> } = {}): T {
    if (still() || document.hidden) return run();
    const was = new Map(how.from ?? [...boxes].map(([id, b]) => [id, { ...b }]));
    const had = new Map(tileEls);
    const stood = areas.spots();
    const result = run();
    const time = how.time ?? 300;
    areas.slide(stood, time);
    for (const [id, el] of tileEls) {
      const [a, b] = [was.get(id), boxes.get(id)];
      if (!b || el.contains(live)) continue;
      if (!a) play(el, [{ transform: 'scale(0.86)', opacity: 0 }, { transform: 'none', opacity: 1 }], 220, SPRING);
      else if (Math.abs(a.x - b.x) + Math.abs(a.y - b.y) > 1) {
        const away = [{ transform: `translate(${a.x - b.x}px, ${a.y - b.y}px)` }, { transform: 'none' }];
        play(el, away, time);
        at.world.querySelectorAll(`.ut-fil[data-of="${id}"]`).forEach((one) => play(one, away, time));
      }
    }
    for (const [id, el] of had) if (!tileEls.has(id) && !el.isConnected) vanish(el);
    return result;
  }
  function vanish(el: HTMLElement) {
    const copy = el.cloneNode(true) as HTMLElement;
    copy.removeAttribute('data-id');
    copy.classList.remove('sel', 'drag');
    copy.style.pointerEvents = 'none';
    const small = `${copy.style.transform} scale(0.7)`;
    at.world.append(copy);
    const gone = play(copy, [{ transform: copy.style.transform || 'none', opacity: 1 }, { transform: small, opacity: 0 }], 200, 'ease-in');
    if (gone) gone.onfinish = gone.oncancel = () => copy.remove();
    else copy.remove();
  }
  /** Something touched it from this side: it gives a little. */
  function bump(tile: Tile, s: Side, far_ = 5) {
    const [dx, dy] = { r: [-far_, 0], l: [far_, 0], b: [0, -far_], t: [0, far_] }[s];
    const give = [{ transform: 'none' }, { transform: `translate(${dx}px, ${dy}px)`, offset: 0.3 }, { transform: 'none' }];
    for (const i of group(tile)) {
      play(tileEls.get(i.id), give, 260);
      at.world.querySelectorAll(`.ut-fil[data-of="${i.id}"]`).forEach((one) => play(one, give, 260));
    }
  }
  /** Turns and shrinks what is held around the point where it is held. */
  function lean(ids: ReadonlySet<string>, [x, y]: [number, number], angle: number, size = 1) {
    const how = Math.abs(angle) < 0.02 && size === 1 ? '' : `rotate(${angle.toFixed(2)}deg) scale(${size})`;
    const set = (el: HTMLElement | SVGElement, left: number, top: number) => {
      el.style.transform = how;
      el.style.transformOrigin = how ? `${x - left}px ${y - top}px` : '';
    };
    for (const id of ids) {
      const [el, b] = [tileEls.get(id), boxes.get(id)];
      if (el && b) set(el, b.x, b.y);
      at.world.querySelectorAll<SVGElement>(`.ut-fil[data-of="${id}"]`).forEach((one) => set(one, parseFloat(one.style.left), parseFloat(one.style.top)));
    }
  }
  /** Says something that helps, right when it does, and no more than twice on this device. */
  function hintOnce(key: string, words: string) {
    try {
      const all = JSON.parse(localStorage.getItem('undone_notes_told') ?? '{}') as Record<string, number>;
      if ((all[key] ?? 0) >= 2) return;
      localStorage.setItem('undone_notes_told', JSON.stringify({ ...all, [key]: (all[key] ?? 0) + 1 }));
    } catch {
      return;
    }
    toast(words);
  }

  /* ---------- groups and looks ---------- */
  const kids = (id: string) => items.filter((i) => i.p?.id === id);
  const beside = (tile: Tile) => [...(tile.p ? [get(tile.p.id)] : []), ...kids(tile.id)].filter((i): i is Tile => Boolean(i));
  function group(tile: Tile): Tile[] {
    const seen = new Set([tile]);
    const queue = [tile];
    while (queue.length) for (const next of beside(queue.pop()!)) if (!seen.has(next)) { seen.add(next); queue.push(next); }
    return [...seen];
  }
  const rootOf = (tile: Tile) => {
    let top = tile;
    for (let n = 0; top.p && get(top.p.id) && n < 999; n += 1) top = get(top.p.id)!;
    return top;
  };
  /** Long and busy things get the pale tone; neighbours never share one. Nobody has to pick. */
  function dress(tile: Tile) {
    const pale = tile.k === 'table' || tile.k === 'board' || tile.k === 'draw' || (tile.k === 'text' && tileWords(tile).length > 90);
    const allowed = pale ? [2] : [1, 2, 0];
    const used = beside(tile).map((i) => i.tone);
    if (allowed.includes(tile.tone) && !used.includes(tile.tone)) return;
    tile.tone = allowed.find((tone) => !used.includes(tone)) ?? allowed[0];
  }

  /* ---------- links to other pages ---------- */
  const pageNames = () => options.pages?.() ?? [];
  /** A link always says what the page is called now. */
  const withPages = (html: string) => (html.includes('undone:page/') ? html.replace(/<a href="undone:page\/([\w-]+)(#[\w-]+)?">([^<]*)<\/a>/g, (_, id: string, tile: string | undefined, words: string) => {
    const page = pageNames().find((one) => one.id === id);
    return `<a href="undone:page/${id}${tile ?? ''}" class="ut-to${page || !options.pages ? '' : ' gone'}">${page && !tile ? esc(page.name) : words}</a>`;
  }) : html);
  /** Follows a link in a note. */
  function follow_(link: HTMLAnchorElement) {
    const page = (link.getAttribute('href') ?? '').match(PAGE_LINK);
    if (!page) return void window.open(link.href, '_blank', 'noopener');
    if (page[1] === options.noteId) return page[2] && get(page[2]) ? jump([get(page[2])!]) : undefined;
    if (options.pages && !pageNames().some((one) => one.id === page[1])) return toast('That page is gone');
    options.openPage?.(page[1], page[2]);
  }
  /** `[[` finds a page, or makes one. */
  function pageMenu(wanted: string, put: (id: string, name: string) => void): Menu {
    const say = wanted.trim();
    const found = pageNames().filter((one) => one.name.toLowerCase().includes(say.toLowerCase())).slice(0, 7);
    return [
      ...found.map((one): MenuItem => ({ icon: 'page', label: one.name, run: () => put(one.id, one.name) })),
      ...(say && options.newPage && !found.some((one) => one.name.toLowerCase() === say.toLowerCase()) ? [{ icon: 'plus' as const, label: `New page “${say}”`, run: () => {
        void options.newPage!(say).then((id) => put(id, say)).catch(() => toast('That page could not be made'));
      } }] : []),
    ];
  }
  async function sendTo(list: Tile[], page: PageName | null, move: boolean) {
    try {
      const name = page?.name ?? (tileTitle(inOrder(list)[0][0]).slice(0, 80) || 'Untitled Note');
      const id = page?.id ?? await options.newPage!(name);
      const objects = list.map(written);
      const assets = Object.fromEntries(list.flatMap((i) => (i.f && store.getDoc().assets[i.f] ? [[i.f, store.getDoc().assets[i.f]]] : [])));
      await options.send!(id, objects.map((object) => (object.type === 'media' ? { ...object, meta: { ...object.meta, asset: assets[object.assetId] } } : object)));
      others = null;
      if (move) {
        // Only what is still here goes, and only once it is safe over there.
        for (const one of list) if (get(one.id)) pull(get(one.id)!);
        items = items.filter((i) => !list.some((one) => one.id === i.id));
        selected.clear();
        commit();
      }
      toast(`${move ? 'Moved' : 'Copied'} to ${name}`, { label: 'Open it', run: () => options.openPage?.(id) });
    } catch {
      toast('That did not work. Nothing was moved');
    }
  }
  const toPages = (list: () => Tile[], move: boolean): Menu => [
    ...(options.newPage ? [{ icon: 'plus' as const, label: 'A page of its own', run: () => void sendTo(list(), null, move) }, '-' as const] : []),
    ...pageNames().filter((one) => !one.fixed).slice(0, 12).map((one): MenuItem => ({ icon: 'page', label: one.name, run: () => void sendTo(list(), one, move) })),
  ];
  async function copyAddress(tile?: string) {
    try {
      await navigator.clipboard.writeText(options.address!(tile));
      toast('Link copied');
    } catch {
      toast('This browser did not allow copying');
    }
  }
  /** An address of this very app, as a link between pages. */
  function ownAddress(text: string): { id: string; tile?: string } | null {
    if (!options.address) return null;
    try {
      const [mine_, url] = [new URL(options.address()), new URL(text)];
      const id = url.searchParams.get('note');
      return url.origin === mine_.origin && url.pathname === mine_.pathname && id && /^[\w-]+$/.test(id) ? { id, tile: url.searchParams.get('at')?.match(/^[\w-]+$/)?.[0] } : null;
    } catch {
      return null;
    }
  }
  const pageAnchor = (id: string, name: string, tile?: string) => `<a href="undone:page/${id}${tile ? `#${tile}` : ''}">${esc(name)}</a>`;
  /** The pages that point here, under everything. */
  let pointing: PageName[] = [];
  function drawPointing() {
    at.from.style.display = pointing.length && items.length ? 'flex' : 'none';
    if (!pointing.length || !items.length) return;
    const b = around(items);
    Object.assign(at.from.style, { left: `${b.x}px`, top: `${b.y + b.h + 36}px` });
    const html = `<span>Linked from</span>${pointing.map((one) => `<button data-page="${esc(one.id)}">${esc(one.name)}</button>`).join('')}`;
    if (at.from.innerHTML !== html) at.from.innerHTML = html;
  }
  const loadOthers = async () => {
    others ??= (await options.otherPages?.().catch(() => null)) ?? null;
    const here = `undone:page/${options.noteId}`;
    pointing = (others ?? []).filter((page) => page.tiles.some((i) => i.html?.includes(`${here}"`) || i.html?.includes(`${here}#`))).map(({ id, name }) => ({ id, name }));
    if (!off.signal.aborted) drawPointing();
  };

  /* ---------- drawing ---------- */
  /** Everything there is to recall, under a cover that a press takes off. */
  function covered(html: string): string {
    const dom = toDom(html);
    dom.querySelectorAll('mark:not(.hot, .ask)').forEach((mark) => mark.classList.add('ut-cov'));
    dom.querySelectorAll('div, li').forEach((line) => {
      if (line.querySelector('div, li')) return;
      const text = [...line.childNodes].find((node): node is Text => node.nodeType === Node.TEXT_NODE && /::/.test((node as Text).data));
      if (!text || !line.textContent!.split('::')[1]?.trim()) return;
      const rest = text.splitText(text.data.indexOf('::') + 2);
      const cover = document.createElement('span');
      cover.className = 'ut-cov';
      rest.before(cover);
      while (cover.nextSibling) cover.append(cover.nextSibling);
    });
    return dom.innerHTML;
  }
  const masks = (tile: Tile) => (tile.cover ?? []).map(([x, y, w, h], n) => `<div class="ut-mask" data-mask="${n}" style="left:${x * 100}%;top:${y * 100}%;width:${w * 100}%;height:${h * 100}%"></div>`).join('');
  function body(tile: Tile): string {
    const strip = () => `<div class="ut-strip ut-fld" data-f="title" data-ph="Name it">${esc(tile.title)}</div>`;
    switch (tile.k) {
      case 'text': {
        const html = withPages(withMaths(foldLines((testing ? covered(tile.html ?? '') : tile.html) || '<div><br></div>').replace(/<div><code>([^<]*)<\/code><\/div>/g, (_, line: string) => `<div><code>${colourCode(toDom(line).textContent ?? '')}</code></div>`))).replace(/@\d{1,2} (?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)\b(?: \d{1,2}(?::\d\d)?[ap]m)?(?: \d+h(?:\d+m)?| \d+m)?/g, '<span class="ut-due">$&</span>');
        return `<div class="ut-doc${isTitle(linesOf(tile.html ?? '')[0] ?? '') ? ' titled' : ''}" data-ph="Write, or press / for more">${html}</div>`;
      }
      case 'image':
      case 'draw': {
        const height = tile.w / tile.ar!;
        const drawn = tile.ink?.length ? inkSvg(tile.ink, `0 0 ${tile.iw} ${tile.iw! / tile.ar!}`, tile.k === 'draw' ? 4 : (4 * tile.iw!) / tile.w) : '';
        return `<div class="ut-pic" style="height:${height}px${tile.k === 'draw' ? ';background:var(--bg)' : ''}">${tile.k === 'image' ? `<img src="${esc(picture(tile))}" alt="${esc(tile.cap)}">` : ''}${drawn}${masks(tile)}</div>${tile.cap || captionFor === tile.id ? `<div class="ut-cap ut-fld" data-f="cap" data-ph="Say what it is">${rich(tile.cap ?? '')}</div>` : ''}`;
      }
      case 'link':
        return `<div class="ut-linkb"><b class="ut-fld" data-f="cap">${esc(tile.cap)}</b><span>${esc(tile.host)}</span></div>`;
      case 'file':
        return `<div class="ut-linkb"><b class="ut-fld" data-f="cap">${esc(tile.cap)}</b><span>${esc(tile.name)}, ${tile.size! > 1e6 ? `${(tile.size! / 1e6).toFixed(1)} MB` : `${Math.ceil(tile.size! / 1e3)} KB`}</span></div>`;
      case 'table': {
        const rows = tile.rows!;
        const drawn = tile.chart && chartSvg(rows, 420);
        if (drawn) return `${strip()}<div class="ut-chart">${drawn}</div>`;
        const heads = tile.heads ?? [];
        const numeric = rows[0].map((_, x) => {
          const values = rows.slice(1).map((__, y) => cellValue(rows, y + 1, x)).filter(Boolean);
          return values.length > 0 && values.every(isNumber);
        });
        const wide = (x: number) => (heads[x]?.w ? ` style="min-width:${heads[x].w}px;width:${heads[x].w}px;max-width:${heads[x].w}px"` : '');
        const shownRow = (y: number) => !y || !tile.only || cellValue(rows, y, tile.only.c).trim() === tile.only.v;
        const only_ = tile.only && !readOnly ? `<button class="ut-only" data-act="showAll">Only ${esc(tile.only.v || 'empty')} ${icon('close', 13)}</button>` : '';
        const foot = heads.some((one) => one.foot) ? `<tr class="foot">${rows[0].map((_, x) => `<td${numeric[x] ? ' class="n"' : ''}${wide(x)}>${heads[x]?.foot ? `<small>${FOOT[heads[x].foot!]}</small> ${esc(footValue(rows, x, heads[x]))}` : ''}</td>`).join('')}</tr>` : '';
        return `${strip()}${only_}<div class="ut-tw"><table>${rows.map((row, y) => (shownRow(y) ? `<tr>${row.map((raw, x) => {
          const ticks = y > 0 && heads[x]?.kind === 'tick';
          return `<td class="ut-fld${numeric[x] || heads[x]?.kind === 'number' ? ' n' : ''}${ticks ? ` tk${raw.trim() ? ' yes' : ''}` : ''}"${wide(x)} data-r="${y}" data-c="${x}"${raw[0] === '=' ? ` title="${esc(raw)}"` : ''}>${ticks ? '<i></i>' : heads[x]?.kind === 'choice' && y && raw.trim() ? `<span class="ut-pick">${rich(raw)}</span>` : rich(cellValue(rows, y, x))}</td>`;
        }).join('')}</tr>` : '')).join('')}${foot}</table></div>`;
      }
      case 'plot':
        return `<div class="ut-plot">${plotSvg(tile.plot!, Math.round(tile.w), Math.round(tile.w * 0.62))}</div><div class="ut-formula ut-fld" data-f="plot" data-ph="x^2">${mathHtml(tileTitle(tile))}</div>${Object.entries(tile.plot!.v).map(([name, n]) => `<label class="ut-slide"><span>${esc(name)} = <b>${n}</b></span><input type="range" min="-10" max="10" step="0.1" value="${n}" data-letter="${esc(name)}" aria-label="${esc(name)}"${readOnly ? ' disabled' : ''}></label>`).join('')}`;
      case 'area':
        return '';
      case 'board':
        return `${strip()}<div class="ut-cols">${tile.cols!.map((col, x) => `<div class="ut-col${x && x === tile.cols!.length - 1 ? ' last' : ''}"${col.hue === undefined ? '' : ` style="background:${HUES[col.hue][2]};color:${INK}"`} data-col="${x}">${col.max ? `<span class="ut-max${col.cards.length > col.max ? ' over' : ''}">${col.cards.length}/${col.max}</span>` : ''}<div class="ut-ct ut-fld" data-ct="${x}" data-ph="Column">${esc(col.n)}</div><div class="ut-cards">${col.cards.map((card, n) => `<div class="ut-card ut-fld" data-col="${x}" data-n="${n}">${cardFace(card)}</div>`).join('')}</div>${readOnly ? '' : `<button class="ut-add" data-add="${x}">+ Add</button>`}</div>`).join('')}</div>`;
    }
  }
  function paint(el: HTMLElement, tile: Tile) {
    el.style.setProperty('--bg', HUES[tile.hue][tile.tone]);
    el.style.setProperty('--fg', textOn(tile.hue, tile.tone));
    el.style.setProperty('--deep', HUES[tile.hue][0]);
  }

  /* ---------- other people on the page ---------- */
  let company: readonly PagePerson[] = [];
  let whereTold = '';
  /** A ring in somebody's colour around the note they are at, with their name on it. */
  function drawPeople() {
    at.world.querySelectorAll('.ut-peer').forEach((el) => el.remove());
    const by = new Map<string, PagePerson[]>();
    for (const one of company) if (one.at && boxes.has(one.at)) by.set(one.at, [...(by.get(one.at) ?? []), one]);
    for (const [id, here] of by) {
      const b = boxes.get(id)!;
      const el = document.createElement('div');
      el.className = 'ut-peer';
      el.style.cssText = `left:${b.x}px;top:${b.y}px;width:${b.w}px;height:${b.h}px;--peer:${here[0].color}`;
      el.style.borderRadius = tileEls.get(id)!.style.borderRadius;
      el.innerHTML = `<span>${here.map((one) => `<b style="background:${esc(one.color)}">${esc(one.name)}${one.writing ? '<i></i>' : ''}</b>`).join('')}</span>`;
      at.world.append(el);
    }
  }
  function tellWhere() {
    const at_ = live ? own(live)?.id ?? null : only()?.id ?? null;
    const now = `${at_}|${Boolean(live)}`;
    if (now === whereTold) return;
    whereTold = now;
    options.onWhere?.(at_, Boolean(live));
  }
  /* Somebody changed the note I am writing in. What I see stays mine until I stop; what is saved has both. */
  let forks: { base: string; theirs: string }[] = [];
  const withTheirs = (html: string) => forks.reduce((mine_, { base, theirs }) => mergeHtml(base, mine_, theirs), html);
  /** Long ones that show all of themselves, until the page closes. */
  const unfolded = new Set<string>();
  function unfold(tile: Tile) {
    if (!unfolded.delete(tile.id)) unfolded.add(tile.id);
    flow(() => { render(); makeRoom(tile); if (!readOnly) commit(); });
  }
  function render() {
    if (unstuck && (live || only()?.id !== unstuck)) unstuck = null;
    if (chosen && only()?.id !== chosen) chosen = null;
    const here = new Set<string>();
    for (const tile of items) {
      here.add(tile.id);
      let el = tileEls.get(tile.id);
      if (!el) {
        el = document.createElement('div');
        el.dataset.id = tile.id;
        tileEls.set(tile.id, el);
        at.world.append(el);
      }
      el.className = `ut-tile k-${tile.k}${selected.has(tile.id) ? ' sel' : ''}${unstuck === tile.id ? ' loose' : ''}${unfolded.has(tile.id) ? ' all' : ''}`;
      paint(el, tile);
      el.style.minHeight = tile.k === 'text' && tile.h && !tile.fold ? `${tile.h}px` : '';
      el.style.width = tile.k === 'table' || tile.k === 'board' ? 'max-content' : `${tile.w}px`;
      const key = JSON.stringify([tile.html, tile.cap, tile.title, tile.rows, tile.heads, tile.only, tile.chart, tile.plot, tile.cols, tile.ink, tile.w, tile.f, tile.cover, testing, captionFor === tile.id, Boolean(picture(tile)), unfolded.has(tile.id)]);
      if (drawnAs.get(tile.id) !== key && !(live && el.contains(live))) {
        drawnAs.set(tile.id, key);
        fitted.delete(tile.id);
        el.innerHTML = `${body(tile)}<div class="ut-poster"></div>`;
        if (tile.k === 'text' && (tile.html!.match(/<div><code>/g)?.length ?? 0) > 1) el.insertAdjacentHTML('beforeend', `<button class="ut-copy" data-act="copyCode" aria-label="Copy the code" title="Copy the code">${icon('copy', 15)}</button>`);
        const long = el.querySelector('.ut-doc,.ut-tw');
        if (long && unfolded.has(tile.id)) long.insertAdjacentHTML('afterend', '<button class="ut-more less" data-act="fold">Show less</button>');
        else if (long && long.scrollHeight > long.clientHeight + 4) long.insertAdjacentHTML('afterend', '<button class="ut-more" data-act="fold">Read it all</button>');
      }
    }
    for (const [id, el] of tileEls) {
      if (here.has(id)) continue;
      el.remove();
      for (const map of [tileEls, drawnAs, fitted, boxes] as Map<string, unknown>[]) map.delete(id);
      selected.delete(id);
    }
    at.stage.classList.toggle('testing', testing);
    if (selected.size || live) areas.drop();
    areas.draw();
    const count = items.length + beyond().length;
    at.hello.style.display = count || readOnly || areas.framing() || arrows.drawing() ? 'none' : 'flex';
    at.zoom.style.display = count ? 'flex' : 'none';
    const one = only();
    const kin = one && !live ? related(one) : [];
    at.world.classList.toggle('linked', kin.length > 0);
    const clear = new Set(one && kin.length ? [...group(one), ...kin] : []);
    tileEls.forEach((el, id) => el.classList.toggle('kin', clear.has(get(id)!)));
    layout();
    showView();
    tools();
  }

  /** Children sit against their parent, pushed along when somebody is already there. */
  function layout() {
    for (const tile of items) {
      const el = tileEls.get(tile.id)!;
      boxes.set(tile.id, { x: tile.x, y: tile.y, w: el.offsetWidth, h: el.offsetHeight });
    }
    for (const top of items) {
      if (top.p && !get(top.p.id)) top.p = null;
      if (top.p) continue;
      const done = [boxes.get(top.id)!];
      const queue = [top];
      while (queue.length) {
        const parent = queue.shift()!;
        const A = boxes.get(parent.id)!;
        const placed = new Map<Box, Tile>();
        for (const child of kids(parent.id).sort((a, b) => a.p!.o - b.p!.o)) {
          const B = boxes.get(child.id)!;
          const { s, o } = child.p!;
          if (s === 'r' || s === 'l') {
            B.x = s === 'r' ? A.x + A.w : A.x - B.w;
            B.y = A.y + Math.max(24 - B.h, Math.min(o, A.h - 24));
          } else {
            B.y = s === 'b' ? A.y + A.h : A.y - B.h;
            B.x = A.x + Math.max(24 - B.w, Math.min(o, A.w - 24));
          }
          for (let n = 0; n < 60; n += 1) {
            const other = done.find((d) => overlaps({ x: B.x + 1, y: B.y + 1, w: B.w - 2, h: B.h - 2 }, d));
            if (!other) break;
            // Two on the same edge share it: the later one slides along while the edge lasts.
            const first = placed.get(other);
            if (first?.p!.s === s && first.p!.o < o) {
              const level = s === 'r' || s === 'l';
              const next = level ? other.y + other.h : other.x + other.w;
              if (next <= (level ? A.y + A.h : A.x + A.w) - 24) {
                if (level) B.y = next;
                else B.x = next;
                continue;
              }
            }
            if (s === 'r') B.x = other.x + other.w;
            else if (s === 'l') B.x = other.x - B.w;
            else if (s === 'b') B.y = other.y + other.h;
            else B.y = other.y - B.h;
          }
          child.x = B.x;
          child.y = B.y;
          done.push(B);
          placed.set(B, child);
          queue.push(child);
        }
      }
    }
    place();
  }

  /** Puts tiles where they go, rounds the outer corners of each shape and fills its inner ones. */
  function place() {
    at.world.querySelectorAll('.ut-fil').forEach((el) => el.remove());
    let fillets = '';
    const seen = new Set<Tile>();
    for (const tile of items) {
      if (seen.has(tile)) continue;
      // One that has come unstuck already looks like a note of its own.
      const shape = tile.id === unstuck ? [tile] : group(tile).filter((i) => i.id !== unstuck);
      shape.forEach((i) => seen.add(i));
      const parts = shape.map((i) => ({ ...boxes.get(i.id)!, i }));
      const partAt = (x: number, y: number) => parts.find((t) => x > t.x && x < t.x + t.w && y > t.y && y < t.y + t.h);
      const corners = new Set<string>();
      const spot = (x: number, y: number) => `${Math.round(x)},${Math.round(y)}`;
      const cornersOf = (t: Box): [number, number, number, number][] => [[t.x, t.y, -1, -1], [t.x + t.w, t.y, 1, -1], [t.x + t.w, t.y + t.h, 1, 1], [t.x, t.y + t.h, -1, 1]];
      const rounds = new Map<string, number>();
      if (parts.length > 1) for (const t of parts) {
        for (const [x, y] of cornersOf(t)) {
          const key = spot(x, y);
          if (corners.has(key)) continue;
          corners.add(key);
          const empty = [[1, 1], [-1, 1], [1, -1], [-1, -1]].filter(([a, b]) => !partAt(x + a * 2, y + b * 2));
          if (empty.length !== 1) continue;
          const [a, b] = empty[0];
          const sides = [partAt(x - a * 2, y + b * 2)!, partAt(x + a * 2, y - b * 2)!];
          // The shorter one holds on to the longer one: it widens where they meet, in its own colour.
          const behind = partAt(x - a * 2, y - b * 2)!;
          const long = sides.indexOf(behind);
          const holds = long >= 0 && !(sides[1 - long].i.k === 'image' && !sides[1 - long].i.cap);
          const from = holds ? sides[1 - long] : sides.find((side) => side.i.k !== 'image') ?? sides[0];
          const one = from.i;
          if (one.k === 'image' && !one.cap) continue;
          const color = (one.k === 'table' || one.k === 'board') && y < from.y + 40 ? HUES[one.hue][0] : HUES[one.hue][one.tone];
          let [dx, dy] = [14, 14];
          const level = long === 0; // Side by side, so it spreads up or down the longer one.
          if (holds) {
            const deep = Math.min(FLARE, (level ? from.w : from.h) / 2);
            const end = level ? (b > 0 ? behind.y + behind.h - y : y - behind.y) : a > 0 ? behind.x + behind.w - x : x - behind.x;
            const strip = level ? { x: a > 0 ? x : x - deep, y: b > 0 ? y : y - end, w: deep, h: end } : { x: a > 0 ? x : x - end, y: b > 0 ? y : y - deep, w: end, h: deep };
            const room = Math.min(end, ...parts.filter((p) => overlaps(p, strip)).map((p) => (level ? (b > 0 ? p.y - y : y - p.y - p.h) : a > 0 ? p.x - x : x - p.x - p.w)));
            const wide = Math.max(0, Math.min(FLARE, room / 2));
            // Close to the end of the longer one, its corner makes room.
            if (room === end) rounds.set(level ? spot(x, y + b * end) : spot(x + a * end, y), Math.min(20, end - wide));
            [dx, dy] = level ? [deep, wide] : [wide, deep];
          }
          const P = (n: number, m: number) => `${a > 0 ? n : dx - n} ${b > 0 ? m : dy - m}`;
          // It starts a little inside its own note, so no hairline shows between them.
          const start = level ? `M${P(0, -1)}L${P(dx, -1)}L${P(dx, 0)}` : `M${P(dx, 0)}`;
          const finish = level ? '' : `L${P(-1, dy)}L${P(-1, 0)}`;
          fillets += `<svg data-of="${one.id}" class="ut-fil${/ (kin|sel)\b/.test(tileEls.get(one.id)!.className) ? ' kin' : ''}" style="left:${a > 0 ? x : x - dx}px;top:${b > 0 ? y : y - dy}px" width="${dx}" height="${dy}"><path d="${start}C${P(dx * 0.42, 0)} ${P(0, dy * 0.42)} ${P(0, dy)}${finish}Z" fill="${color}"/></svg>`;
        }
      }
      for (const t of parts) {
        const el = tileEls.get(t.i.id)!;
        el.style.left = `${t.x}px`;
        el.style.top = `${t.y}px`;
        el.style.borderRadius = parts.length < 2 ? '20px' : cornersOf(t).map(([x, y, a, b]) => (partAt(x + a * 2, y + b * 2) || partAt(x + a * 2, y - b * 2) || partAt(x - a * 2, y + b * 2) ? '0' : `${rounds.get(spot(x, y)) ?? 20}px`)).join(' ');
      }
    }
    at.world.insertAdjacentHTML('beforeend', fillets);
    drawLinks();
    drawMap();
    mapView();
    drawPointing();
    drawPeople();
  }

  /** When something grows, whatever it would cover moves away: down, or whichever of these sides is nearest. */
  function makeRoom(tile: Tile, ways: Side[] = ['b'], gap = 24) {
    const queue = [rootOf(tile).id];
    for (let n = 0; queue.length && n < 80; n += 1) {
      const first = get(queue.shift()!);
      if (!first) continue;
      const shape = group(first);
      for (const other of items) {
        if (shape.includes(other)) continue;
        const O = boxes.get(other.id)!;
        const covering = shape.map((i) => boxes.get(i.id)!).find((b) => overlaps(b, O));
        if (!covering) continue;
        const top = rootOf(other);
        const far_: Record<Side, number> = { b: covering.y + covering.h + gap - O.y, t: O.y + O.h + gap - covering.y, r: covering.x + covering.w + gap - O.x, l: O.x + O.w + gap - covering.x };
        const way = ways.reduce((a, b) => (far_[b] < far_[a] ? b : a));
        if (way === 'b' || way === 't') top.y += way === 'b' ? far_.b : -far_.t;
        else top.x += way === 'r' ? far_.r : -far_.l;
        layout();
        queue.push(top.id);
      }
    }
  }
  /** Something dropped on top of others moves down until it is clear. */
  function stepAside(tile: Tile) {
    const shape = group(tile);
    const top = rootOf(tile);
    for (let n = 0; n < 40; n += 1) {
      let down = 0;
      for (const part of shape) {
        const under = items.find((i) => !shape.includes(i) && overlaps(boxes.get(part.id)!, boxes.get(i.id)!));
        if (under) {
          const B = boxes.get(under.id)!;
          down = B.y + B.h + 24 - boxes.get(part.id)!.y;
          break;
        }
      }
      if (!down) return;
      top.y += down;
      layout();
    }
  }
  function freeSpot(x: number, y: number, w: number, h: number): [number, number] {
    for (let n = 0; n < 200; n += 1) {
      const other = [...boxes.values()].find((b) => overlaps({ x, y, w, h }, b, 20));
      if (!other) break;
      x = other.x + other.w + 32;
    }
    return [Math.round(x / 8) * 8, Math.round(y / 8) * 8];
  }

  /** As close to this place as there is room, whichever way that is. */
  function nearSpot(x: number, y: number, w: number, h: number): [number, number] {
    const taken = [...boxes.values()];
    const free = (a: number, b: number) => !taken.some((box) => overlaps({ x: a, y: b, w, h }, box, 12));
    for (let far_ = 0; far_ < 4000; far_ += 24) for (let n = 0; n < (far_ ? 24 : 1); n += 1) {
      const turn = (n * Math.PI) / 12;
      const [a, b] = [x + Math.cos(turn) * far_, y + Math.sin(turn) * far_];
      if (free(a, b)) return [Math.round(a), Math.round(b)];
    }
    return freeSpot(x, y, w, h);
  }

  /** Zoomed out, the first line grows until it fills its tile. */
  function fitPosters() {
    for (const tile of items) {
      const box = boxes.get(tile.id)!;
      const poster = tileEls.get(tile.id)!.querySelector<HTMLElement>('.ut-poster');
      const key = `${box.w}|${box.h}`;
      if (!poster || fitted.get(tile.id) === key) continue;
      fitted.set(tile.id, key);
      let title = tileTitle(tile);
      if (title.length > 64) title = `${title.slice(0, 62).replace(/\s\S*$/, '')}…`;
      let note = '';
      if (tile.k === 'board') {
        const left = tile.cols!.slice(0, -1).reduce((sum, col) => sum + col.cards.length, 0);
        note = left ? `${left} left to do` : 'All done';
      }
      if (tile.k === 'table') note = `${tile.rows!.length - 1} rows`;
      if (tile.k === 'text') {
        const tasks = toDom(tile.html ?? '').querySelectorAll('.tasks li');
        if (tasks.length) note = `${[...tasks].filter((li) => li.classList.contains('done')).length} of ${tasks.length} done`;
      }
      poster.innerHTML = title ? esc(title) + (note && `<small>${note}</small>`) : '';
      if (!title) continue;
      poster.style.display = 'block';
      poster.style.overflowWrap = 'normal';
      let [low, high] = [14, 110];
      while (high - low > 2) {
        const size = (low + high) / 2;
        poster.style.fontSize = `${size}px`;
        if (poster.scrollHeight <= poster.clientHeight && poster.scrollWidth <= poster.clientWidth) low = size;
        else high = size;
      }
      poster.style.fontSize = `${low}px`;
      poster.style.overflowWrap = '';
      poster.style.display = '';
    }
  }

  /* ---------- looking around ---------- */
  const toScreen = (x: number, y: number): [number, number] => [x * view.z + view.x, y * view.z + view.y];
  const toWorld = (x: number, y: number): [number, number] => [(x - view.x) / view.z, (y - view.y) / view.z];
  const far = () => view.z < 0.5;
  /** So small on the screen that handles would cover it. */
  const tiny = (b: Box) => Math.min(b.w, b.h) * view.z < 30;
  /** How far a shorter note spreads along the longer one it is stuck to. */
  const FLARE = 34;
  function showView() {
    hint(null);
    at.world.style.transform = `translate(${view.x}px,${view.y}px) scale(${view.z})`;
    at.world.style.setProperty('--z', String(view.z));
    drawGrid();
    if (far()) fitPosters();
    at.world.classList.toggle('far', far());
    at.lost.style.display = lost() && W() ? 'flex' : 'none';
    at.snip.style.display = 'none';
    mapView();
    areas.view();
    arrows.view();
    bar();
    linkBar();
  }
  /** Nothing of the page is on the screen. */
  const lost = () => items.length + beyond().length > 0 && ![...items, ...beyond()].some((i) => { const b = boxOf(i); if (!b) return true; const [x, y] = toScreen(b.x, b.y); return overlaps({ x, y, w: b.w * view.z, h: b.h * view.z }, { x: 0, y: 0, w: W(), h: H() }); });

  /* ---------- the small map: everything, and the part on the screen ---------- */
  let mapOn = true;
  try {
    mapOn = localStorage.getItem('undone_notes_map') !== 'off';
  } catch { /* It just shows. */ }
  let mapBox: Box = { x: 0, y: 0, w: 1, h: 1 };
  function drawMap() {
    const count = items.length + areas.list().length;
    const shown = mapOn && count > 1 && W() >= 820;
    at.map.style.display = shown ? 'block' : 'none';
    at.mapb.setAttribute('aria-pressed', String(mapOn));
    at.mapb.style.display = count > 1 ? '' : 'none';
    if (!shown) return;
    // A long note unfolds while it is written in. The map keeps its scale meanwhile.
    const writing = live && own(live)?.id;
    const parts = items.map((i) => { const t = boxes.get(i.id)!; return { ...t, h: i.id === writing ? Math.min(t.h, 460) : t.h, fill: HUES[i.hue][i.tone] }; });
    const spaces = areas.list().map(areaBox);
    const b = frameOf([...parts, ...spaces]);
    const edge = Math.max(b.w, b.h) * 0.05 + 30;
    mapBox = { x: b.x - edge, y: b.y - edge, w: b.w + edge * 2, h: b.h + edge * 2 };
    const size = Math.min(188 / mapBox.w, 128 / mapBox.h);
    Object.assign(at.map.style, { width: `${Math.max(72, mapBox.w * size)}px`, height: `${Math.max(48, mapBox.h * size)}px` });
    at.map.firstElementChild!.setAttribute('viewBox', `${mapBox.x} ${mapBox.y} ${mapBox.w} ${mapBox.h}`);
    // Never so small that it cannot be seen.
    const least = 3 / size;
    at.mapin.innerHTML = areas.list().map((i) => `<path d="${outline(cornersOf(i), 0)}" fill="${areaColour(i)}" fill-opacity="0.35"/>`).join('') + parts.map((t) => `<rect x="${t.x}" y="${t.y}" width="${Math.max(least, t.w)}" height="${Math.max(least, t.h)}" rx="${Math.min(20, t.h / 4)}" fill="${t.fill}"/>`).join('');
  }
  function mapView() {
    if (at.map.style.display === 'none') return;
    // It stays at the edge of the map when the page was moved past everything.
    const [x0, y0] = toWorld(0, 0);
    const [x1, y1] = toWorld(W(), H());
    const M = mapBox;
    const [sx, sy] = [M.w * 0.03, M.h * 0.03];
    const [l, r] = [Math.min(M.x + M.w - sx, Math.max(M.x, x0)), Math.max(M.x + sx, Math.min(M.x + M.w, x1))];
    const [t, b] = [Math.min(M.y + M.h - sy, Math.max(M.y, y0)), Math.max(M.y + sy, Math.min(M.y + M.h, y1))];
    Object.entries({ x: l, y: t, width: r - l, height: b - t }).forEach(([key, n]) => at.maphere.setAttribute(key, String(n)));
  }
  /** The frame on the map is picked up where it is pressed and takes the page along. A press beside it goes there. */
  listen(at.map, 'pointerdown', (e: PointerEvent) => {
    if (e.button !== 0) return;
    e.preventDefault();
    cancelAnimationFrame(moving);
    const M = { ...mapBox };
    const box = at.map.firstElementChild!.getBoundingClientRect();
    const size = Math.min(box.width / M.w, box.height / M.h);
    const spot = (p: PointerEvent): [number, number] => [
      M.x + M.w / 2 + (p.clientX - box.left - box.width / 2) / size,
      M.y + M.h / 2 + (p.clientY - box.top - box.height / 2) / size,
    ];
    const was = { ...view };
    const centre = toWorld(W() / 2, H() / 2);
    const [fx, fy, fw, fh] = ['x', 'y', 'width', 'height'].map((key) => Number(at.maphere.getAttribute(key)));
    const [px, py] = spot(e);
    const near = 6 / size;
    const [x0, y0] = toWorld(0, 0);
    const [x1, y1] = toWorld(W(), H());
    // Far outside, only a mark at the edge of the map is left of the frame: a press then comes back.
    const holds = overlaps({ x: x0, y: y0, w: x1 - x0, h: y1 - y0 }, M) && px > fx - near && px < fx + fw + near && py > fy - near && py < fy + fh + near;
    let [ox, oy] = holds ? [centre[0] - px, centre[1] - py] : [0, 0];
    // The middle of the screen stays on the map, so nobody drags themselves into nowhere.
    const within = (n: number, low: number, high: number, start: number) => Math.max(Math.min(low, start), Math.min(Math.max(high, start), n));
    const go = (p: PointerEvent): [number, number] => {
      const [x, y] = spot(p);
      return [
        W() / 2 - within(x + ox, M.x, M.x + M.w, holds ? centre[0] : M.x) * view.z,
        H() / 2 - within(y + oy, M.y, M.y + M.h, holds ? centre[1] : M.y) * view.z,
      ];
    };
    let moved = false;
    let over = false;
    root.classList.add('mapping');
    undoDrag = () => {
      over = true;
      root.classList.remove('mapping');
      glide(was.x, was.y, was.z);
    };
    follow(e, (p) => {
      if (over || (!moved && Math.hypot(p.clientX - e.clientX, p.clientY - e.clientY) < 3)) return;
      moved = true;
      const [x, y] = go(p);
      view = { ...view, x, y };
      showView();
    }, (p) => {
      if (over) return;
      undoDrag = null;
      root.classList.remove('mapping');
      if (moved) return keepView();
      // Picked up and put down again changes nothing, unless the frame fills the map and there is nowhere else to press.
      if (p.type !== 'pointerup' || (holds && fw * fh < M.w * M.h * 0.6)) return;
      [ox, oy] = [0, 0];
      glide(...go(p), view.z);
    });
  });
  /** Chooses it and goes there. */
  function goTo(tile: Tile) {
    if (tile.k === 'area') areas.choose(tile.id);
    else {
      selected = new Set([tile.id]);
      render();
    }
    jump([tile]);
  }
  /** Goes somewhere far off, and offers the way back. */
  function jump(list: Tile[]) {
    const was = { ...view };
    show(list);
    toast('', { label: 'Back to where I was', run: () => glide(was.x, was.y, was.z) });
  }
  function zoomAt(x: number, y: number, by: number) {
    const z = Math.min(2.5, Math.max(0.08, view.z * by));
    view = { x: x - ((x - view.x) * z) / view.z, y: y - ((y - view.y) * z) / view.z, z };
    showView();
    keepView();
  }
  let moving = 0;
  let stopCoast = () => {};
  function glide(x: number, y: number, z: number) {
    stopCoast();
    cancelAnimationFrame(moving);
    const from = { ...view };
    const start = performance.now();
    const time = matchMedia('(prefers-reduced-motion: reduce)').matches || document.hidden ? 0 : 260;
    const frame = () => {
      const t = time ? Math.min(1, (performance.now() - start) / time) : 1;
      const e = 1 - (1 - t) ** 3;
      view = { x: from.x + (x - from.x) * e, y: from.y + (y - from.y) * e, z: from.z + (z - from.z) * e };
      showView();
      if (t < 1) moving = requestAnimationFrame(frame);
      else keepView();
    };
    frame();
  }
  const boxOf = (tile: Tile): Box | undefined => (tile.k === 'area' ? areaBox(tile) : tile.k === 'arrow' ? arrows.boxOf(tile) : boxes.get(tile.id));
  const frameOf = (all: Box[]): Box => {
    const [x, y] = [Math.min(...all.map((b) => b.x)), Math.min(...all.map((b) => b.y))];
    return { x, y, w: Math.max(...all.map((b) => b.x + b.w)) - x, h: Math.max(...all.map((b) => b.y + b.h)) - y };
  };
  const around = (list: Tile[]): Box => frameOf(list.map((i) => boxOf(i)!));
  /** Everything there is, with the names of areas over them. */
  const whole = (): Box => frameOf([...items.map((i) => boxes.get(i.id)!), ...areas.list().map((i) => { const b = areaBox(i); return { ...b, y: b.y - 34, h: b.h + 34 }; }), ...arrows.list().map(arrows.boxOf)]);
  function show(list: Tile[], max = 1) {
    const all = list === items;
    if (!(list.length || (all && beyond().length)) || !W()) return;
    const b = all ? whole() : around(list);
    const z = Math.max(0.08, Math.min(max, (W() - 80) / b.w, (H() - 150) / b.h));
    glide((W() - b.w * z) / 2 - b.x * z, 62 + (H() - 140 - b.h * z) / 2 - b.y * z, z);
  }
  function bringIn(tile: Tile) {
    const b = boxOf(tile)!;
    if (far()) return show([tile]);
    const [x, y] = toScreen(b.x, b.y);
    const [w, h] = [b.w * view.z, b.h * view.z];
    let [dx, dy] = [0, 0];
    if (x + w > W() - 30) dx = W() - 30 - x - w;
    if (x + dx < 30) dx = 30 - x;
    if (y + h > H() - 90) dy = H() - 90 - y - h;
    if (y + dy < 100) dy = 100 - y;
    if (dx || dy) glide(view.x + dx, view.y + dy, view.z);
  }

  /* ---------- links between notes that are not joined ---------- */
  /** The link that is picked, as `from|to`. */
  let pickedLink: string | null = null;
  /** The note waiting for the other end of a link. */
  let linking: Tile[] | null = null;
  const linkOf = (key: string | null): { from: Tile; to: Tile; link: Link } | null => {
    const [a, b] = (key ?? '|').split('|').map(get);
    const link = a?.links?.find((one) => one.to === b?.id);
    return a && b && link ? { from: a, to: b, link } : null;
  };
  const related = (tile: Tile) => items.filter((i) => i !== tile && (tile.links?.some((one) => one.to === i.id) || i.links?.some((one) => one.to === tile.id)));
  const lineOf = (a: Tile, b: Tile) => curveBetween(boxes.get(a.id)!, boxes.get(b.id)!, [...new Set([...group(a), ...group(b)])].filter((i) => i !== a && i !== b).map((i) => boxes.get(i.id)!));
  function drawLinks() {
    let out = '';
    for (const tile of items) for (const link of tile.links ?? []) {
      const other = get(link.to);
      if (!other || group(tile).includes(other)) continue; // Joined already says it.
      const key = `${tile.id}|${other.id}`;
      const line = lineOf(tile, other);
      out += drawn(key, line, link, link.label, pickedLink === key, 'curve');
    }
    // What is the same stays: a press on a line that was drawn anew in between is no double-click.
    if (out !== linesDrawn) at.links.innerHTML = linesDrawn = out;
    arrows.draw();
  }
  let linesDrawn = '';
  /** The line that is picked, whichever kind it is. */
  function pickedLine(key = pickedLink): (Picked & { mid: [number, number] }) | null {
    const arrow = key?.startsWith('@') ? arrows.find(key.slice(1)) : undefined;
    if (arrow) return { look: arrow, arrow, form: 'straight', mid: arrows.mid(arrow) };
    const found = linkOf(key);
    return found && !group(found.from).includes(found.to) ? { look: found.link, link: found.link, form: 'curve', mid: shapeOf(lineOf(found.from, found.to), found.link.form).mid } : null;
  }
  function addLink_(a: Tile, b: Tile) {
    if (a === b || a.links?.some((one) => one.to === b.id) || b.links?.some((one) => one.to === a.id)) return;
    a.links = [...(a.links ?? []), { to: b.id }];
    commit();
  }
  function cutLink(key: string | null) {
    const found = linkOf(key);
    pickedLink = null;
    at.snip.style.display = 'none';
    if (key?.startsWith('@')) {
      arrows.load(arrows.list().filter((i) => `@${i.id}` !== key));
      commit();
      return toast('Deleted', true);
    }
    if (!found) return linkBar();
    found.from.links = found.from.links!.filter((one) => one !== found.link);
    if (!found.from.links.length) delete found.from.links;
    commit();
  }
  /** Arrow, name, other end and scissors, in the middle of the line that is picked. */
  function linkBar() {
    const found = pickedLine();
    if (!found || readOnly || live || reading || root.classList.contains('hauling')) {
      at.lbar.style.display = 'none';
      return;
    }
    const html = arrows.barHtml(found);
    if (at.lbar.dataset.of !== html) {
      at.lbar.innerHTML = html;
      at.lbar.dataset.of = html;
    }
    at.lbar.style.display = 'flex';
    const [x, y] = toScreen(...found.mid);
    at.lbar.style.left = `${Math.max(8, Math.min(W() - at.lbar.offsetWidth - 8, x - at.lbar.offsetWidth / 2))}px`;
    // Clear of an arrow and its ends, which are there to be held.
    const b = found.arrow && boxOf(found.arrow)!;
    const clear = b && [toScreen(0, b.y + b.h)[1] + 24, toScreen(0, b.y)[1] - at.lbar.offsetHeight - 24].find((v) => v > 58 && v < H() - 110);
    at.lbar.style.top = `${clear ?? Math.max(58, Math.min(H() - 110, y + (found.link?.label ? 22 : 16)))}px`;
  }
  function openLineLook(button: HTMLElement) {
    const wasOpen = at.stylePop.style.display === 'block';
    closeMenu();
    const found = pickedLine();
    if (wasOpen || !found) return;
    at.stylePop.innerHTML = arrows.popHtml(found);
    at.stylePop.style.display = 'block';
    button.setAttribute('aria-expanded', 'true');
    const b = inPage(at.lbar.getBoundingClientRect());
    const [w, h] = [at.stylePop.offsetWidth, at.stylePop.offsetHeight];
    // Under the bar, or beside it: never over the line whose look it changes.
    const under = b.y + b.h + 8 + h < H() - 8;
    const top = W() < 600 ? H() - h - 8 : under ? b.y + b.h + 8 : Math.min(H() - h - 8, b.y);
    const left = W() < 600 || under ? b.x + b.w / 2 - w / 2 : b.x + b.w + 8 + w < W() - 8 ? b.x + b.w + 8 : b.x - w - 8;
    Object.assign(at.stylePop.style, { left: `${Math.max(8, Math.min(W() - w - 8, left))}px`, top: `${Math.max(8, top)}px` });
  }
  function lineMenu(key: string): Menu {
    const found = pickedLine(key);
    if (!found) return [];
    return arrows.menu(found, { write: () => nameLink(key), remove: () => cutLink(key), swap: () => {
      const link = linkOf(key);
      if (found.arrow) {
        found.arrow.ends!.reverse();
        found.arrow.on?.reverse();
      } else if (link) {
        link.from.links = link.from.links!.filter((one) => one !== link.link);
        if (!link.from.links.length) delete link.from.links;
        link.to.links = [...(link.to.links ?? []), { ...link.link, to: link.from.id }];
        pickedLink = `${link.to.id}|${link.from.id}`;
      }
      commit();
    } });
  }
  function lineAct(what: string, button: HTMLElement) {
    if (what === 'look') return openLineLook(button);
    const found = linkOf(pickedLink);
    if (!found) return what === 'cut' ? cutLink(pickedLink) : what === 'label' ? nameLink(pickedLink!) : undefined;
    if (what === 'cut') return cutLink(pickedLink);
    if (what === 'label') return nameLink(pickedLink!);
    // The end that is further from the middle of the screen is the other one.
    const off_ = (tile: Tile) => { const b = boxes.get(tile.id)!; const [x, y] = toScreen(b.x + b.w / 2, b.y + b.h / 2); return Math.hypot(x - W() / 2, y - H() / 2); };
    const end = off_(found.to) > off_(found.from) ? found.to : found.from;
    selected = new Set([end.id]);
    pickedLink = null;
    render();
    jump([end]);
  }
  function nameLink(key: string) {
    const found = pickedLine(key);
    if (!found) return;
    const [x, y] = toScreen(...found.mid);
    const box = root.getBoundingClientRect();
    at.lbar.style.display = 'none';
    ask(new DOMRect(box.left + x - 180, box.top + y - 10, 360, 20), found.link ? 'because, leads to, example of…' : 'Write on the arrow', (found.link ? found.link.label : found.arrow!.title) ?? '', (words) => {
      if (found.arrow) found.arrow.title = words.slice(0, 80);
      else if (words) found.link!.label = words.slice(0, 80);
      else delete found.link!.label;
      pickedLink = null;
      commit();
    });
  }
  function startLinking(from: Tile[]) {
    linking = from;
    at.stage.classList.add('linking');
    toast(coarse ? 'Tap the note to link to' : 'Click the note to link to', { label: 'Cancel', run: stopLinking });
  }
  function stopLinking() {
    linking = null;
    at.stage.classList.remove('linking');
    hideToast();
  }
  /** Pulls a line out of a note: onto another one, or onto the page for a new one. */
  /** Pulled out of a dot on an edge: an arrow from there. Only pressed, it makes a note on that side and points to it. */
  function arrowFrom(e: PointerEvent, tile: Tile, side: Side) {
    const b = boxes.get(tile.id)!;
    const spot: [number, number] = [side === 'l' ? b.x : side === 'r' ? b.x + b.w : b.x + b.w / 2, side === 't' ? b.y : side === 'b' ? b.y + b.h : b.y + b.h / 2];
    arrows.make(e, { id: tile.id, spot, tap: () => {
      const from = get(tile.id);
      if (!from) return;
      const whole = around(group(from));
      const [x, y] = [side === 'l' ? whole.x - 380 : side === 'r' ? whole.x + whole.w + 80 : b.x, side === 't' ? whole.y - 144 : side === 'b' ? whole.y + whole.h + 80 : b.y];
      const made = newText('', { at: freeSpot(x, y, 300, 64), hue: from.hue });
      from.links = [...(from.links ?? []), { to: made.id, dir: 1 }];
      render();
    } });
  }

  /* ---------- making things ---------- */
  let mouse: [number, number] = [W() / 2, H() / 3];
  let last: { id: string; t: number } | null = null;
  let landing = 0;
  let typed = '';
  const clock = () => Math.max(Date.now(), ...items.map((i) => i.at + 1));
  /** The next thing made is joined here: a menu, a paste or a drop pointed at an edge. */
  let joinNext: Spot | null = null;
  function make(fields: Partial<Tile> & { k: Tile['k'] }, how: { at?: [number, number]; under?: [number, number]; pasted?: boolean; caption?: boolean; spot?: Spot; hue?: number } = {}): Tile {
    const tile: Tile = { id: uid(), x: 0, y: 0, w: 300, hue: fields.hue ?? 0, tone: fields.tone ?? 1, p: null, at: clock(), ...fields };
    if (!tile.p && fields.hue === undefined) {
      const { bg, itemColorMode } = readPageStyle();
      const rules = itemColorMode ? { ...options.notebookStyle?.(), itemColorMode } : options.notebookStyle?.();
      const picked = pickTileHueTone(rules, bg, fields.k, items.slice(-4).map((i) => ({ hue: i.hue, tone: i.tone })), HUES);
      tile.hue = picked.hue;
      tile.tone = picked.tone;
      hue = (picked.hue + 1) % HUES.length;
    }
    const spot = how.spot ?? joinNext;
    joinNext = null;
    if (spot && !tile.p) {
      ease();
      if ('cut' in spot) between(spot.cut, tile, true);
      else Object.assign(tile, { p: { id: spot.to.id, s: spot.s, o: spot.o }, hue: spot.to.hue, ...(tile.k === 'text' && { w: spot.w }) });
    }
    items.push(tile);
    dress(tile);
    captionFor = how.caption ? tile.id : null;
    render();
    const was = new Map([...boxes].map(([id, b]) => [id, { ...b }]));
    if (tile.p) makeRoom(tile, tile.p.s === 't' ? ['t'] : tile.p.s === 'b' ? ['b'] : [tile.p.s, 'b']);
    else {
      const box = boxes.get(tile.id)!;
      boxes.delete(tile.id);
      let [x, y] = how.at ?? toWorld(...mouse);
      const before = last && Date.now() - last.t < 90_000 ? boxes.get(last.id) : undefined;
      if (how.under) [x, y] = how.under;
      else if (how.pasted && before) [x, y] = [before.x + before.w + 32, before.y];
      [tile.x, tile.y] = how.at ?? (how.under ? nearSpot(x - box.w / 2, y - box.h / 2, box.w, box.h) : freeSpot(x, y, box.w, box.h));
      boxes.set(tile.id, box);
      layout();
      if (how.at) stepAside(tile);
    }
    last = { id: tile.id, t: Date.now() };
    selected = new Set([tile.id]);
    if (!tile.p) was.delete(tile.id);
    flow(render, { from: was });
    bringIn(tile);
    return tile;
  }
  /** Days are written out as dates, or “tomorrow” would still be tomorrow next week. */
  const withDates = (html: string) => html.replace(/(^|>)([^<]+)/g, (_, before: string, text: string) => before + stampAll(text));
  function newText(html = '', how: Parameters<typeof make>[1] & { join?: { to: Tile; side: Side }; done?: boolean } = {}): Tile {
    const joined = how.join ? { p: { id: how.join.to.id, s: how.join.side, o: 0 }, hue: how.join.to.hue } : {};
    const tile = make({ k: 'text', html: withDates(html), w: linesOf(html).join('').length > 220 ? 440 : 300, ...(how.hue !== undefined && { hue: how.hue }), ...joined }, how);
    if (how.done) commit();
    else editDoc(tile);
    return tile;
  }
  function newTable(rows: string[][], title = '', joinTo?: Tile, under?: [number, number]): Tile {
    const width = Math.max(...rows.map((row) => row.length));
    const tile = make({ k: 'table', title, rows: rows.map((row) => [...row, ...Array<string>(width - row.length).fill('')]), ...(joinTo && { p: { id: joinTo.id, s: 'b' as Side, o: 0 }, hue: joinTo.hue }) }, { pasted: true, under });
    commit();
    return tile;
  }
  function newBoard(joinTo?: Tile): Tile {
    const tile = make({ k: 'board', title: '', cols: [{ n: 'To do', cards: [] }, { n: 'Doing', cards: [] }, { n: 'Done', cards: [] }], ...(joinTo && { p: { id: joinTo.id, s: 'b' as Side, o: 0 }, hue: joinTo.hue }) });
    commit();
    return tile;
  }
  const blankTable = () => [['', '', ''], ['', '', ''], ['', '', '']];
  const into = (tile: Tile, selector: string) => field(tileEls.get(tile.id)!.querySelector<HTMLElement>(selector));

  const readFile = (file: Blob) =>
    new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result));
      reader.onerror = () => reject(new Error('unreadable'));
      reader.readAsDataURL(file);
    });
  /** Phone photos are far larger than a note needs, and the sync takes 5 MB a file. */
  async function smaller(file: Blob, image: HTMLImageElement): Promise<Blob> {
    const isSvg = /svg/i.test(file.type);
    const side = Math.max(image.naturalWidth || 1, image.naturalHeight || 1);
    if (/gif/i.test(file.type) || (!isSvg && side <= 2400 && file.size < 1.5e6)) return file;
    const scale = Math.min(1, 2400 / side);
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round((image.naturalWidth || 800) * scale));
    canvas.height = Math.max(1, Math.round((image.naturalHeight || 600) * scale));
    canvas.getContext('2d')!.drawImage(image, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/webp', 0.88));
    if (isSvg) return blob ?? file;
    return blob && blob.size < file.size ? blob : file;
  }
  async function addFile(file: File, how: { caption?: string; at?: [number, number]; under?: [number, number] } = {}): Promise<Tile | null> {
    landing += 1;
    try {
      const bare = file.name.replace(/\.\w+$/, '');
      if (/\.(md|markdown|txt)$/i.test(file.name)) return newText(clean(fromMarkdown(await file.text())), { pasted: true, done: true, under: how.under });
      if (/\.(csv|tsv)$/i.test(file.name)) {
        const text = (await file.text()).replace(/^\ufeff/, '').trim();
        const split = file.name.endsWith('.tsv') ? /\t/ : /,(?=(?:[^"]*"[^"]*")*[^"]*$)/;
        return newTable(text.split(/\r?\n/).map((line) => line.split(split).map((value) => value.replace(/^"|"$/g, '').replace(/""/g, '"').trim())), bare, undefined, how.under);
      }
      let blob: Blob = file;
      let ar = 1.5;
      if (file.type.startsWith('image/')) {
        const url = URL.createObjectURL(file);
        const image = new Image();
        image.src = url;
        try {
          await image.decode();
          ar = image.naturalWidth / image.naturalHeight || 1.5;
          blob = await smaller(file, image);
        } catch {
          toast('This picture could not be opened');
          return null;
        } finally {
          URL.revokeObjectURL(url);
        }
      }
      if (blob.size > MAX_BYTES) {
        toast(`${file.name || 'This file'} is over 5 MB, which is the most a note can keep`);
        return null;
      }
      const dataUrl = await readFile(blob);
      const f = uid();
      applying = true;
      store.apply([{ op: 'putAsset', asset: { id: f, mime: blob.type || 'application/octet-stream', dataUrl } }], { history: 'skip' });
      applying = false;
      if (!file.type.startsWith('image/')) {
        const tile = make({ k: 'file', f, name: file.name || 'File', cap: bare || 'File', size: file.size, mime: file.type }, { pasted: true, under: how.under });
        commit();
        if (file.type === 'application/pdf' && options.readPdf) toast('Write on its pages?', { label: 'Lay them out', run: () => void layPages(tile.id) });
        return tile;
      }
      const w = Math.round(Math.max(200, Math.min(400, 460 * ar)) / 8) * 8;
      const tile = make({ k: 'image', f, ar, w, iw: w, cap: how.caption ?? '' }, { pasted: true, caption: how.caption === undefined, at: how.at, under: how.under });
      commit();
      if (how.caption === undefined) into(tile, '.ut-cap');
      return tile;
    } finally {
      applying = false;
      landing -= 1;
      if (!landing && typed) {
        if (live) document.execCommand('insertText', false, typed);
        typed = '';
      }
    }
  }
  /** The pages of a document side by side, joined, under the file they came from. */
  async function layPages(id: string) {
    const file = get(id);
    if (!file || !options.readPdf) return;
    const [across, most, w] = [W() < 600 ? 1 : 4, 60, 360];
    let first: string | null = null;
    let before = id;
    let step: 'push' | 'merge' = 'push';
    toast('Laying out the pages…');
    try {
      const blob = await (await fetch(picture(file))).blob();
      const all = await options.readPdf(blob, most, async ({ n, image, ar, said }) => {
        const dataUrl = await readFile(image);
        if (off.signal.aborted || !get(before)) throw new Error('stopped');
        const f = uid();
        applying = true;
        store.apply([{ op: 'putAsset', asset: { id: f, mime: image.type, dataUrl } }], { history: 'skip' });
        applying = false;
        const row = (n - 1) % across === 0;
        const to: string = row ? (first ?? id) : before;
        const tile: Tile = { id: uid(), k: 'image', x: 0, y: 0, w, iw: w, ar, f, cap: '', page: n, said, ocr: said.map((line) => line[4]).join('\n'), hue: file.hue, tone: n % 2, p: { id: to, s: row ? 'b' : 'r', o: 0 }, at: clock() };
        items.push(tile);
        commit(step);
        step = 'merge';
        if (row) first = tile.id;
        before = tile.id;
      });
      const now = get(id);
      if (!now) return;
      makeRoom(now);
      commit('merge');
      show(group(now));
      toast(all > most ? `The first ${most} of ${all} pages` : `${all} page${all === 1 ? '' : 's'}. Draw writes on them`, true);
    } catch {
      applying = false;
      if (!off.signal.aborted) toast('This document could not be opened');
    }
  }
  /** The same picture turned, cut or cleaned, with what was drawn on it and covered kept in place. */
  async function remake(tile: Tile, how: { turn?: boolean; cut?: Part; clear?: boolean }) {
    const image = new Image();
    image.src = picture(tile);
    try {
      await image.decode();
    } catch {
      return toast('This picture is not on this device');
    }
    const [x, y, w, h] = how.cut ?? [0, 0, 1, 1];
    const [pw, ph] = [Math.max(1, Math.round(image.naturalWidth * w)), Math.max(1, Math.round(image.naturalHeight * h))];
    const canvas = document.createElement('canvas');
    [canvas.width, canvas.height] = how.turn ? [ph, pw] : [pw, ph];
    const c = canvas.getContext('2d', { willReadFrequently: how.clear })!;
    if (how.turn) {
      c.translate(ph, 0);
      c.rotate(Math.PI / 2);
    }
    c.drawImage(image, x * image.naturalWidth, y * image.naturalHeight, pw, ph, 0, 0, pw, ph);
    if (how.clear) {
      // The light on the board, seen very blurred, is divided out: what is left is the writing.
      const small = document.createElement('canvas');
      [small.width, small.height] = [24, Math.max(4, Math.round((24 * ph) / pw))];
      const s = small.getContext('2d')!;
      s.drawImage(canvas, 0, 0, small.width, small.height);
      const light = document.createElement('canvas');
      [light.width, light.height] = [pw, ph];
      const l = light.getContext('2d')!;
      l.imageSmoothingQuality = 'high';
      l.drawImage(small, 0, 0, pw, ph);
      const [ink, glow] = [c.getImageData(0, 0, pw, ph), l.getImageData(0, 0, pw, ph).data];
      for (let n = 0; n < glow.length; n += 4) for (let k = 0; k < 3; k += 1) {
        const v = ink.data[n + k] / Math.max(40, glow[n + k]);
        ink.data[n + k] = v > 0.9 ? 255 : Math.max(0, ((v - 0.25) / 0.65) * 255);
      }
      c.putImageData(ink, 0, 0);
    }
    const blob = await new Promise<Blob | null>((done) => canvas.toBlob(done, 'image/webp', 0.9));
    const now = get(tile.id);
    if (!blob || !now) return;
    const dataUrl = await readFile(blob);
    const f = uid();
    applying = true;
    store.apply([{ op: 'putAsset', asset: { id: f, mime: blob.type, dataUrl } }], { history: 'skip' });
    applying = false;
    const [iw, ih] = [now.iw!, now.iw! / now.ar!];
    if (now.ink) now.ink = now.ink.map((line) => movePath(line, (a, b) => (how.turn ? [ih - b, a] : [a - x * iw, b - y * ih])));
    const part = <T extends readonly unknown[]>(all: T[] | undefined): T[] | undefined => {
      const kept = (all as unknown as [number, number, number, number, ...unknown[]][] | undefined)?.flatMap(([a, b, bw, bh, ...rest]) => {
        if (how.turn) return [[1 - b - bh, a, bh, bw, ...rest]];
        const [x0, y0, x1, y1] = [Math.max(0, (a - x) / w), Math.max(0, (b - y) / h), Math.min(1, (a + bw - x) / w), Math.min(1, (b + bh - y) / h)];
        return x1 > x0 && y1 > y0 ? [[x0, y0, x1 - x0, y1 - y0, ...rest]] : [];
      });
      return kept?.length ? (kept as unknown as T[]) : undefined;
    };
    now.cover = part(now.cover);
    now.said = how.turn ? undefined : part(now.said);
    if (!now.cover) delete now.cover;
    if (!now.said) delete now.said;
    now.f = f;
    now.iw = how.turn ? ih : iw * w;
    now.ar = canvas.width / canvas.height;
    now.w = Math.max(160, Math.round(now.w * w));
    changed(now);
    toast(how.turn ? 'Turned' : how.clear ? 'Cleaned up' : 'Cut to size', true);
  }
  async function addFiles(files: File[], under?: [number, number]) {
    // Pasted or dropped, it stays chosen and asks for no name, so the next Ctrl V is for the page again.
    for (const [n, file] of files.entries()) await addFile(file, { ...(files.length > 1 ? { caption: file.name.replace(/\.\w+$/, '') } : under && { caption: '' }), ...(!n && { under }) });
  }
  function addLink(address: string, under?: [number, number]): Tile {
    const own_ = ownAddress(address);
    if (own_) return newText(`<div>${pageAnchor(own_.id, pageNames().find((one) => one.id === own_.id)?.name ?? 'A page', own_.tile)}</div>`, { pasted: true, done: true, under });
    const url = new URL(address);
    const host = url.host.replace('www.', '');
    let name = url.pathname.split('/').filter(Boolean).pop() ?? '';
    try {
      name = decodeURIComponent(name);
    } catch { /* Shown as it is. */ }
    name = name.replace(/\.\w+$/, '').replace(/[-_]+/g, ' ');
    const tile = make({ k: 'link', url: url.href, host, cap: name ? name[0].toUpperCase() + name.slice(1) : host }, { pasted: true, under });
    commit();
    // The address of a paper says nothing, so its title is looked up.
    if (host === 'doi.org' && readDoi(url.href)) {
      const was = tile.cap;
      void findSource(url.href).then((found) => {
        const now = get(tile.id);
        if (!found || !now || now.cap !== was || off.signal.aborted) return;
        now.cap = found.title;
        commit('merge');
      }).catch(() => undefined);
    }
    return tile;
  }
  /** Where the pointer is, or the middle when it is not on the page. */
  const underPointer = () => toWorld(...(mouse[0] >= 0 && mouse[1] >= 0 && mouse[0] <= W() && mouse[1] <= H() ? mouse : [W() / 2, H() / 2] as [number, number]));
  function pasteOnPage(data: DataTransfer, e: Event, here?: [number, number]) {
    const files = [...data.files];
    const ours = data.getData('application/x-undone');
    const html = data.getData('text/html');
    const text = data.getData('text/plain');
    if (!files.length && !ours && !text.trim()) return;
    e.preventDefault();
    if (files.length) return void addFiles(files, here);
    if (ours) {
      try {
        const copied = (JSON.parse(ours) as CanvasObject[]).flatMap((object) => readTile(object) ?? []);
        if (copied.length) return duplicate(copied.filter((i) => i.k !== 'area' && i.k !== 'arrow'), here, copied.filter((i) => i.k === 'area' || i.k === 'arrow'));
      } catch { /* Not ours after all; the text is used. */ }
    }
    const table = html ? new DOMParser().parseFromString(html, 'text/html').querySelector('table') : null;
    const rows = table && table.rows.length > 1 ? [...table.rows].map((row) => [...row.cells].map((c) => c.textContent!.trim())) : readTable(text);
    if (rows) newTable(rows, '', undefined, here);
    else if (/^https?:\/\/\S+$/.test(text.trim())) addLink(text.trim(), here);
    else newText(clean(looksMarkdown(text) || !html ? fromMarkdown(text) : html), { pasted: true, done: true, under: here });
  }
  const looksMarkdown = (text: string) => /^(#{1,6} |[-*] |\d+\. |> |```|- \[)/m.test(text) || /\*\*\S.*\S\*\*/.test(text);
  function duplicate(list: Tile[], here?: [number, number], around_: Tile[] = []) {
    const all = [...list.map((i) => ({ x: i.x, y: i.y, w: boxes.get(i.id)?.w ?? i.w, h: boxes.get(i.id)?.h ?? 160 })), ...around_.map((i) => (i.k === 'arrow' ? { x: i.x, y: i.y, w: i.w, h: i.h ?? 1 } : areaBox(i)))];
    const { x: left, y: top, w: wide, h: high } = frameOf(all);
    const spot = here && nearSpot(here[0] - wide / 2, here[1] - high / 2, wide, high);
    const [dx, dy] = spot ? [spot[0] - left, spot[1] - top] : around_.length ? [wide + 48, 0] : [40, 40];
    const ids = new Map(list.map((i) => [i.id, uid()]));
    const copies = list.filter((i) => !i.f || store.getDoc().assets[i.f]).map((i): Tile => ({
      ...structuredClone(i), id: ids.get(i.id)!, x: i.x + dx, y: i.y + dy, at: clock(), p: i.p && ids.has(i.p.id) ? { ...i.p, id: ids.get(i.p.id)! } : null,
      links: i.links?.flatMap((one) => (ids.has(one.to) ? [{ ...one, to: ids.get(one.to)! }] : [])),
    }));
    copies.forEach((i) => { if (!i.links?.length) delete i.links; });
    if (!copies.length) return;
    const framed = around_.map((i): Tile => {
      const on = i.on?.map((hold) => (hold && ids.has(hold.id) ? { ...hold, id: ids.get(hold.id)! } : null)) as Tile['on'];
      return { ...structuredClone(i), id: uid(), x: i.x + dx, y: i.y + dy, at: clock(), ...(on && { on }) };
    });
    items.push(...copies);
    areas.load([...areas.list(), ...framed.filter((i) => i.k === 'area')]);
    arrows.load([...arrows.list(), ...framed.filter((i) => i.k === 'arrow')]);
    selected = new Set(copies.map((i) => i.id));
    taken = framed.length ? { ids: framed.map((i) => i.id), of: pickedNow() } : null;
    render();
    if (!framed.length) stepAside(copies[0]);
    commit();
  }
  function remove(ids: string[], around_: Tile[] = []) {
    flow(() => {
      if (around_.length) areas.load(areas.list().filter((i) => !around_.includes(i)));
      const loose = arrows.without(new Set(ids));
      arrows.load(arrows.list().filter((i) => !around_.includes(i) && !loose.includes(i)));
      for (const id of ids) if (get(id)) pull(get(id)!);
      items = items.filter((i) => !ids.includes(i.id));
      selected.clear();
      commit();
    });
    toast(ids.length + around_.length > 1 ? `${ids.length + around_.length} things deleted` : 'Deleted', true);
  }

  /* ---------- joining and separating ---------- */
  /** Makes this tile the first of its shape, so the whole shape can hang on something else. */
  function reroot(tile: Tile) {
    const chain: Tile[] = [];
    for (let i: Tile | undefined = tile; i; i = i.p ? get(i.p.id) : undefined) chain.push(i);
    const joins = chain.map((i) => i.p);
    for (let n = 0; n < chain.length - 1; n += 1) chain[n + 1].p = { id: chain[n].id, s: OPPOSITE[joins[n]!.s], o: -joins[n]!.o };
    tile.p = null;
  }
  function touching(a: Tile, b: Tile): { s: Side; o: number } | null {
    const [A, B] = [boxes.get(a.id)!, boxes.get(b.id)!];
    const across = Math.min(A.x + A.w, B.x + B.w) - Math.max(A.x, B.x);
    const down = Math.min(A.y + A.h, B.y + B.h) - Math.max(A.y, B.y);
    if (down > 6 && Math.abs(B.x - A.x - A.w) < 2) return { s: 'r', o: B.y - A.y };
    if (down > 6 && Math.abs(A.x - B.x - B.w) < 2) return { s: 'l', o: B.y - A.y };
    if (across > 6 && Math.abs(B.y - A.y - A.h) < 2) return { s: 'b', o: B.x - A.x };
    if (across > 6 && Math.abs(A.y - B.y - B.h) < 2) return { s: 't', o: B.x - A.x };
    return null;
  }
  /** The smaller side of a seam is the one that moves. */
  const lighter = ([a, b]: [Tile, Tile]): [Tile, Tile] => (boxes.get(a.id)!.w * boxes.get(a.id)!.h < boxes.get(b.id)!.w * boxes.get(b.id)!.h ? [a, b] : [b, a]);
  /** Takes one tile out. What hung on it stays with the shape where it still touches. */
  function pull(tile: Tile) {
    const rest = group(tile).filter((i) => i !== tile);
    if (!rest.length) return;
    // The two it stood between close up and stay joined.
    if (tile.p) kids(tile.id).filter((i) => i.p!.s === tile.p!.s).forEach((i) => { i.p = { id: tile.p!.id, s: i.p!.s, o: tile.p!.o + i.p!.o }; });
    else {
      const [first] = kids(tile.id);
      const mate = kids(tile.id).find((i) => i.p!.s === OPPOSITE[first.p!.s]);
      if (mate) mate.p = { id: first.id, s: mate.p!.s, o: mate.p!.o - first.p!.o };
    }
    const loose = kids(tile.id);
    tile.p = null;
    loose.forEach((i) => { i.p = null; });
    for (const child of loose) {
      const mine = group(child);
      const found = mine.flatMap((part) => rest.filter((i) => !mine.includes(i)).map((other) => ({ part, other, t: touching(other, part) }))).find(({ t }) => t);
      if (!found) continue;
      reroot(found.part);
      found.part.p = { id: found.other.id, ...found.t! };
    }
  }
  /* Two quick presses just inside the edge of a joined note unstick it. Then it can be dragged away. */
  let rimTap: { id: string; t: number; x: number; y: number } | null = null;
  let writeTimer = 0;
  function onRim(e: { clientX: number; clientY: number; pointerType?: string }, tile: Tile): boolean {
    if (readOnly || (live && own(live) !== tile) || tiny(boxes.get(tile.id)!) || testing || drawing || !beside(tile).length || group(tile).some((i) => i.lock)) return false;
    const b = boxes.get(tile.id)!;
    const [x, y] = toWorld(...local(e));
    const inside = Math.min(x - b.x, b.x + b.w - x, y - b.y, b.y + b.h - y);
    return inside > -6 / view.z && inside < Math.min((live ? 16 : e.pointerType === 'touch' ? 28 : 24) / view.z, 0.28 * Math.min(b.w, b.h));
  }
  /** Counts presses on the edge. True when this one unsticks the note. */
  function pressRim(e: PointerEvent, tile: Tile): boolean {
    const last = rimTap;
    clearTimeout(writeTimer);
    rimTap = null;
    if (unstuck === tile.id || e.shiftKey || !onRim(e, tile)) return false;
    if (last?.id !== tile.id || Date.now() - last.t > 400 || Math.hypot(e.clientX - last.x, e.clientY - last.y) > (e.pointerType === 'touch' ? 28 : 10)) {
      rimTap = { id: tile.id, t: Date.now(), x: e.clientX, y: e.clientY };
      return false;
    }
    stopTyping();
    if (!get(tile.id)) return false;
    unstuck = tile.id;
    selected = new Set([tile.id]);
    hint(null);
    render();
    if (e.pointerType === 'touch') navigator.vibrate?.(12);
    return true;
  }
  /** Hangs this one on the neighbour it slides along. */
  function railFor(tile: Tile, along?: Tile): { to: Tile; s: Side; o: number } | null {
    const size = (i: Tile) => boxes.get(i.id)!.w * boxes.get(i.id)!.h;
    const to = along ?? (tile.p ? get(tile.p.id) : undefined) ?? beside(tile).sort((a, b) => size(b) - size(a))[0];
    const t = to && touching(to, tile);
    if (!to || !t) return null;
    if (tile.p?.id !== to.id) {
      reroot(to);
      tile.p = { id: to.id, ...t };
    }
    return { to, s: t.s, o: t.o };
  }
  /** Lines up with the ends or the middle of the other one when it is nearly so. */
  const ends = (o: number, long: number, short: number) => [0, long - short, (long - short) / 2].find((line) => Math.abs(line - o) < 7 / view.z) ?? Math.round(o);
  /** It lands against the other one with a little give. */
  function land(tile: Tile, s: Side) {
    const el = tileEls.get(tile.id);
    if (!el) return;
    el.style.transformOrigin = { r: 'left', l: 'right', b: 'top', t: 'bottom' }[s];
    el.classList.add('land', s === 'r' || s === 'l' ? 'level' : 'upright');
    setTimeout(() => el.classList.remove('land', 'level', 'upright'), 260);
  }
  function join(a: Tile, b: Tile, s: Side, o: number) {
    reroot(a);
    a.p = { id: b.id, s, o };
    for (const part of group(b)) part.hue = b.hue;
    dress(a);
    flow(() => {
      render();
      makeRoom(b);
      commit();
    });
    land(a, s);
    toast('Joined', true);
  }
  function nearest(tile: Tile, own_: ReadonlySet<string>) {
    const A = boxes.get(tile.id)!;
    const reach = 18 / Math.min(1, view.z);
    let best: { to: Tile; s: Side; o: number; d: number } | null = null;
    for (const to of items) {
      if (own_.has(to.id)) continue;
      const B = boxes.get(to.id)!;
      const across = Math.min(A.x + A.w, B.x + B.w) - Math.max(A.x, B.x);
      const down = Math.min(A.y + A.h, B.y + B.h) - Math.max(A.y, B.y);
      const sides: [Side, number, number][] = [['r', A.x - B.x - B.w, down], ['l', B.x - A.x - A.w, down], ['b', A.y - B.y - B.h, across], ['t', B.y - A.y - A.h, across]];
      for (const [s, gap, shared] of sides) {
        const level = s === 'r' || s === 'l';
        if (shared < 24 || gap > reach || gap < -Math.min(90, (level ? B.w : B.h) * 0.6)) continue;
        const d = Math.abs(gap);
        if (best && d >= best.d) continue;
        const o = level ? A.y - B.y : A.x - B.x;
        best = { to, s, o: ends(o, level ? B.h : B.w, level ? A.h : A.w), d };
      }
    }
    // Pushed back after a cut, they line up the way they were.
    if (best && lastCut && Math.abs(best.o - lastCut.o) < 80 && best.s === lastCut.s && best.to.id === lastCut.to && tile.id === lastCut.id) best.o = lastCut.o;
    return best;
  }
  function edge(near: ReturnType<typeof nearest>) {
    at.edge.className = 'ut-edge';
    at.edge.style.display = near ? 'block' : 'none';
    if (!near) return;
    const B = boxes.get(near.to.id)!;
    const [x, y] = toScreen(B.x, B.y);
    const [w, h] = [B.w * view.z, B.h * view.z];
    const level = near.s === 'r' || near.s === 'l';
    Object.assign(at.edge.style, {
      left: `${near.s === 'r' ? x + w - 3 : near.s === 'l' ? x - 3 : x}px`, top: `${near.s === 'b' ? y + h - 3 : near.s === 't' ? y - 3 : y}px`,
      width: `${level ? 6 : w}px`, height: `${level ? h : 6}px`,
    });
  }
  /** What a press here would do: work on the seam under the pointer, or add a note joined to the edge beside it. */
  type Seam = { cut: [Tile, Tile] };
  type Dock = { to: Tile; s: Side; o: number; w: number; box: Box };
  type Spot = Seam | Dock;
  type Hint = Spot & { x: number; y: number };
  let hinted: Hint | null = null;
  let hintTimer = 0;
  let lastCut: { id: string; to: string; s: Side; o: number } | null = null;
  let cutAt = 0;
  let easing = 0;
  /** Lets the next move be seen. */
  function ease() {
    at.world.classList.add('ease');
    void at.world.offsetWidth;
    clearTimeout(easing);
    easing = window.setTimeout(() => at.world.classList.remove('ease'), 240);
  }
  /** The stretch two joined tiles share. `b` is to the right of `a` or below it. */
  function shared([a, b]: [Tile, Tile]) {
    const [A, B] = [boxes.get(a.id)!, boxes.get(b.id)!];
    const level = touching(a, b)!.s === 'r';
    const from = level ? Math.max(A.y, B.y) : Math.max(A.x, B.x);
    return { A, B, level, from, length: (level ? Math.min(A.y + A.h, B.y + B.h) : Math.min(A.x + A.w, B.x + B.w)) - from };
  }
  function seamAt(px: number, py: number, reach: number, skip?: ReadonlySet<string>): [Tile, Tile] | null {
    const close = items.filter((i) => {
      const b = boxes.get(i.id)!;
      return !skip?.has(i.id) && px > b.x - reach && px < b.x + b.w + reach && py > b.y - reach && py < b.y + b.h + reach;
    });
    let best: { pair: [Tile, Tile]; d: number } | null = null;
    for (const a of close) for (const b of close) {
      const seam = a !== b && rootOf(a) === rootOf(b) ? touching(a, b) : null;
      if (!seam || (seam.s !== 'r' && seam.s !== 'b')) continue;
      const { A, B, level, from, length } = shared([a, b]);
      const along = level ? py : px;
      const off_ = Math.abs(level ? px - B.x : py - B.y);
      // A short seam, such as at a corner, can be met from a little before and after it too.
      const slack = Math.max(0, Math.min(reach, 48 / view.z - length / 2));
      const d = Math.hypot(off_, Math.max(0, from - along, along - from - length));
      // In a small note the middle stays free for the note itself.
      const most = Math.min(reach, Math.max(7 / view.z, 0.45 * Math.min(level ? A.w : A.h, level ? B.w : B.h)));
      if (off_ < most && d < (best?.d ?? Infinity) && along > from - slack && along < from + length + slack) best = { pair: [a, b], d };
    }
    return best?.pair ?? null;
  }
  /** Where on this edge a new note would go: level with the pointer, on the nearest stretch nobody uses. */
  function dockAt(to: Tile, s: Side, px: number, py: number): Dock {
    const b = boxes.get(to.id)!;
    const level = s === 'r' || s === 'l';
    const [start, size] = level ? [b.y, b.h] : [b.x, b.w];
    const taken = group(to).filter((i) => i !== to && touching(to, i)?.s === s).map((i) => {
      const c = boxes.get(i.id)!;
      return level ? [c.y - start, c.y + c.h - start] : [c.x - start, c.x + c.w - start];
    }).sort((m, n) => m[0] - n[0]);
    const free: [number, number][] = [];
    let end = 0;
    for (const [from, till] of taken) {
      if (from - end > 24) free.push([end, from]);
      end = Math.max(end, till);
    }
    if (size - end > 24 || !free.length) free.push([Math.min(end, size - 24), size]);
    const point = (level ? py : px) - start;
    const [from, till] = free.reduce((m, n) => (Math.max(n[0] - point, point - n[1], 0) < Math.max(m[0] - point, point - m[1], 0) ? n : m));
    const room = till - from;
    const w = level ? 300 : Math.max(160, Math.min(taken.length ? room : size <= 360 ? size : 300, 360));
    const length = level ? 64 : w;
    let o = Math.max(from, Math.min(point - (level ? 32 : w / 2), till - length));
    if (o - from < 28) o = from;
    else if (till - length - o < 28) o = till - length;
    else if (!taken.length && Math.abs(o + length / 2 - size / 2) < 16) o = (size - length) / 2;
    else o = Math.round(o / 8) * 8;
    return { to, s, o, w, box: { x: s === 'r' ? b.x + b.w : s === 'l' ? b.x - w : b.x + o, y: s === 'b' ? b.y + b.h : s === 't' ? b.y - 64 : b.y + o, w, h: 64 } };
  }
  function hintAt(e: { clientX: number; clientY: number; target: EventTarget | null }, touch = false, near = touch): Hint | null {
    if (readOnly || drawing || testing || covering || cropping || live || reading || unstuck || arrows.drawing() || menuItems.length) return null;
    const t = e.target as Element | null;
    // The resize handle and the scissors lie over seams, which still count.
    const over = t && (at.size.contains(t) || at.sizel.contains(t) || at.seam.contains(t) || (at.frame.contains(t) && !(t as HTMLElement).dataset.pull));
    if (!over && (areas.framing() || !t?.closest?.('.ut-stage') || t.closest('button, .ut-tab'))) return null;
    const [px, py] = toWorld(...local(e));
    const seam = seamAt(px, py, (touch ? 30 : near ? 46 : 12) / view.z);
    if (seam) {
      const { B, level, from, length } = shared(seam);
      const on = Math.max(from, Math.min(level ? py : px, from + length));
      // The edge of the chosen note is for unsticking it, so there the scissors keep to the other side.
      const one = only();
      const by = one && seam.includes(one) && onRim(e, one) ? ((one === seam[0] ? 1 : -1) * (coarse ? 23 : 18)) / view.z : 0;
      return { x: level ? B.x + by : on, y: level ? on : B.y + by, cut: seam };
    }
    if (over || t!.closest('.ut-tile')) return null;
    let best: { to: Tile; s: Side; d: number } | null = null;
    for (const to of items) {
      const b = boxes.get(to.id)!;
      const sides: [Side, number][] = py >= b.y && py <= b.y + b.h ? [['r', px - b.x - b.w], ['l', b.x - px]] : px >= b.x && px <= b.x + b.w ? [['b', py - b.y - b.h], ['t', b.y - py]] : [];
      for (const [s, d] of sides) if (d >= 0 && d < (best?.d ?? (near ? 56 : 26) / view.z)) best = { to, s, d };
    }
    return best && { x: px, y: py, ...dockAt(best.to, best.s, px, py) };
  }
  /** Dashes along the seam that would open. */
  function dashes(seam: [Tile, Tile] | null) {
    edge(null);
    if (!seam) return;
    const { B, level, from, length } = shared(seam);
    const [x, y] = toScreen(level ? B.x : from, level ? from : B.y);
    at.edge.className = `ut-edge dash ${level ? 'down' : 'over'}`;
    Object.assign(at.edge.style, { display: 'block', left: `${x - (level ? 1 : 0)}px`, top: `${y - (level ? 0 : 1)}px`, width: `${level ? 2 : length * view.z}px`, height: `${level ? length * view.z : 2}px` });
  }
  function hint(next: Hint | null) {
    clearTimeout(hintTimer);
    if (!next && !hinted) return;
    hinted = next;
    at.seam.style.display = 'none';
    at.add.style.display = 'none';
    dashes(next && 'cut' in next ? next.cut : null);
    if (!next) return;
    if ('cut' in next) {
      const { level, length } = shared(next.cut);
      const [x, y] = toScreen(next.x, next.y);
      const half = coarse ? 19 : 14;
      at.slip.style.display = length * view.z < 56 ? 'none' : 'flex';
      Object.assign(at.seam.style, { display: 'flex', flexDirection: level ? 'column' : 'row', left: `${x - half}px`, top: `${y - half}px` });
      return;
    }
    const [x, y] = toScreen(next.box.x, next.box.y);
    Object.assign(at.add.style, { display: 'flex', left: `${x}px`, top: `${y}px`, width: `${next.box.w * view.z}px`, height: `${next.box.h * view.z}px`, background: HUES[next.to.hue][1] });
  }
  const coarse = Boolean(window.matchMedia?.('(pointer: coarse)').matches);
  /** With a mouse a hint waits until the pointer rests, so nothing flickers on the way past. */
  function aim(next: Hint | null) {
    clearTimeout(hintTimer);
    if (hinted && next) {
      if ('to' in hinted && 'to' in next && hinted.to === next.to && hinted.s === next.s) return hint(next);
      if ('cut' in hinted && 'cut' in next && hinted.cut[0] === next.cut[0] && hinted.cut[1] === next.cut[1] && Math.hypot(hinted.x - next.x, hinted.y - next.y) * view.z < 90) return;
    }
    if (!next) {
      if (hinted) hintTimer = window.setTimeout(() => hint(null), 'cut' in hinted ? 350 : 60);
      return;
    }
    if (hinted && 'to' in hinted) hint(null);
    hintTimer = window.setTimeout(() => hint(next), 90);
  }
  /** Makes these two hang on each other, and says which one is the child. */
  function bond(a: Tile, b: Tile): Tile {
    if (b.p?.id === a.id) return b;
    if (a.p?.id === b.id) return a;
    let above = false;
    for (let i: Tile | undefined = a; i; i = i.p ? get(i.p.id) : undefined) if (i === b) above = true;
    if (above) a.p = { id: b.id, ...touching(b, a)! };
    else b.p = { id: a.id, ...touching(a, b)! };
    return above ? a : b;
  }
  function cut([a, b]: [Tile, Tile]) {
    const seam = touching(a, b)!.s;
    const child = bond(a, b);
    lastCut = { id: child.id, to: child.p!.id, s: child.p!.s, o: child.p!.o };
    child.p = null;
    const area = (list: Tile[]) => list.reduce((sum, i) => sum + boxes.get(i.id)!.w * boxes.get(i.id)!.h, 0);
    // The smaller part moves, only just clear of the other, and never past what is in its way.
    const [right, left] = [group(b), group(a)];
    const [moves, stays] = area(right) <= area(left) ? [right, left] : [left, right];
    const ways = new Set(moves.flatMap((m) => stays.flatMap((i) => touching(i, m)?.s ?? [])));
    const main: Side = moves === right ? seam : OPPOSITE[seam];
    if (ways.has(OPPOSITE[main])) ways.delete(OPPOSITE[main]);
    ways.add(main);
    ease();
    const top = rootOf(moves[0]);
    top.x += ways.has('r') ? 14 : ways.has('l') ? -14 : 0;
    top.y += ways.has('b') ? 14 : ways.has('t') ? -14 : 0;
    selected.clear();
    layout();
    makeRoom(top, [main], 14);
    cutAt = Date.now();
    commit();
    if (coarse) toast('Separated', true); // No Ctrl Z there.
  }
  /** Puts a tile between two joined ones. */
  function between([a, b]: [Tile, Tile], tile: Tile, fresh = false) {
    const { s } = touching(a, b)!;
    const { A, B, level, from, length } = shared([a, b]);
    const [startA, startB] = level ? [A.y, B.y] : [A.x, B.x];
    if (bond(a, b) === b) {
      tile.p = { id: a.id, s, o: from - startA };
      b.p = { id: tile.id, s, o: startB - from };
    } else {
      tile.p = { id: b.id, s: OPPOSITE[s], o: from - startB };
      a.p = { id: tile.id, s: OPPOSITE[s], o: startA - from };
    }
    tile.hue = a.hue;
    if (fresh && tile.k === 'text') tile.w = level ? 240 : Math.max(160, Math.min(640, length));
  }
  function swap([a, b]: [Tile, Tile]) {
    const keep = new Set(['id', 'x', 'y', 'p', 'hue', 'tone', 'at']);
    const [one, two] = [a, b] as unknown as Record<string, unknown>[];
    for (const key of new Set([...Object.keys(one), ...Object.keys(two)])) {
      if (keep.has(key)) continue;
      const [had, has] = [one[key], two[key]];
      if (has === undefined) delete one[key];
      else one[key] = has;
      if (had === undefined) delete two[key];
      else two[key] = had;
    }
    [a, b].forEach((i) => { fitted.delete(i.id); dress(i); });
    render();
    makeRoom(a);
    commit();
  }
  function joinAll(list: Tile[]) {
    list.sort((a, b) => boxes.get(a.id)!.y - boxes.get(b.id)!.y || boxes.get(a.id)!.x - boxes.get(b.id)!.x);
    const box = around(list);
    const columns = Math.max(1, Math.min(3, Math.round(Math.sqrt(list.length))));
    list.forEach(pull);
    const first = list[0];
    [first.x, first.y] = [box.x, box.y];
    const ends: { tile: Tile; h: number }[] = [];
    list.forEach((tile, n) => {
      const h = boxes.get(tile.id)!.h;
      tile.hue = first.hue;
      if (n && n < columns) tile.p = { id: ends[n - 1].tile.id, s: 'r', o: 0 };
      if (n < columns) return void ends.push({ tile, h });
      const short = ends.reduce((a, b) => (b.h < a.h ? b : a));
      tile.p = { id: short.tile.id, s: 'b', o: 0 };
      short.tile = tile;
      short.h += h;
    });
    list.forEach(dress);
    render();
    makeRoom(first);
    selected = new Set(list.map((i) => i.id));
    commit();
    show(list);
    toast('Joined into one shape', true);
  }
  function tidy(some: Tile[] = items) {
    const shapes: { move: (dx: number, dy: number) => void; top: Tile; b: Box }[] = [];
    const seen = new Set<Tile>();
    const shift = (list: Tile[]) => (dx: number, dy: number) => list.forEach((i) => { i.x += dx; i.y += dy; });
    // An area and all that is in it stay as they are and move as one.
    if (some === items) for (const { own: own_, notes, lock } of areas.units()) {
      if (notes.some((i) => seen.has(i))) continue;
      notes.forEach((i) => seen.add(i));
      const b = frameOf([...own_, ...notes].map((i) => boxOf(i)!));
      if (!lock) shapes.push({ move: shift([...own_, ...notes.filter((i) => !i.p)]), top: own_[0], b: { ...b, y: b.y - 34, h: b.h + 34 } });
    }
    for (const tile of some) {
      if (seen.has(tile)) continue;
      const shape = group(tile);
      shape.forEach((i) => seen.add(i));
      if (!shape.some((i) => i.lock)) shapes.push({ move: shift([rootOf(tile)]), top: rootOf(tile), b: around(shape) });
    }
    if (!shapes.length) return;
    const [left, top_] = some === items ? [0, 0] : [Math.min(...shapes.map((s) => s.b.x)), Math.min(...shapes.map((s) => s.b.y))];
    const gap = 40;
    shapes.sort((a, b) => Math.round((a.b.y - b.b.y) / 200) || a.b.x - b.b.x);
    const wide = Math.max(...shapes.map((s) => s.b.w), Math.sqrt(shapes.reduce((sum, s) => sum + (s.b.w + gap) * (s.b.h + gap), 0) * 1.7));
    const placed: Box[] = [];
    for (const { move, b } of shapes) {
      let best: { x: number; y: number } | null = null;
      for (const x of [0, ...placed.map((p) => p.x + p.w + gap)]) {
        if (x + b.w > wide + 1) continue;
        let y = 0;
        for (let n = 0; n < 200; n += 1) {
          const other = placed.find((p) => overlaps({ x, y, w: b.w, h: b.h }, p, gap - 1));
          if (!other) break;
          y = other.y + other.h + gap;
        }
        if (!best || y < best.y || (y === best.y && x < best.x)) best = { x, y };
      }
      placed.push({ ...best!, w: b.w, h: b.h });
      move(left + best!.x - b.x, top_ + best!.y - b.y);
    }
    if (some !== items) {
      layout();
      makeRoom(shapes[0].top);
    }
    commit();
    show(some);
    toast('Tidied. Nothing was unjoined', true);
  }

  /* ---------- typing ---------- */
  const own = (el: Element): Tile | undefined => get(el.closest<HTMLElement>('[data-id]')?.dataset.id ?? '');
  const isDoc = (el: Element | null): boolean => Boolean(el?.classList.contains('ut-doc'));
  /** Puts the caret at the end, or where it was pressed. */
  function caret(el: HTMLElement, all = false, spot?: { clientX: number; clientY: number }) {
    el.focus({ preventScroll: true });
    const range = document.createRange();
    range.selectNodeContents(el);
    if (!all) range.collapse(false);
    const there = spot && document.caretRangeFromPoint?.(spot.clientX, spot.clientY);
    if (there && el.contains(there.startContainer)) range.setStart(there.startContainer, there.startOffset);
    if (there) range.collapse(true);
    const selection = getSelection()!;
    selection.removeAllRanges();
    selection.addRange(range);
  }
  function field(el: HTMLElement | null, all = false) {
    if (!el || readOnly) return;
    const tile = own(el)!;
    const d = el.dataset;
    if (far() && !el.closest('.ut-over')) show([tile]);
    el.textContent = d.n !== undefined ? cardTitle(tile.cols![+d.col!].cards[+d.n]) : d.r !== undefined ? tile.rows![+d.r][+d.c!] : d.ct !== undefined ? tile.cols![+d.ct].n : d.f === 'plot' ? tile.plot!.f : (tile[d.f as 'cap' | 'title'] ?? '');
    try {
      el.contentEditable = 'plaintext-only';
    } catch {
      el.contentEditable = 'true';
    }
    live = el;
    if (d.r !== undefined) cell = { id: tile.id, r: +d.r, c: +d.c! };
    caret(el, all);
    bar();
    offerCell(tile, el);
  }
  /** Keeps what is typed so far, without disturbing the typing. One pause after another is still one step to undo. */
  let typingTimer = 0;
  let kept = false;
  function keepTyping() {
    clearTimeout(typingTimer);
    typingTimer = 0;
    if (!live || mathsAt || asking) return;
    const tile = own(live);
    if (!tile) return;
    if (isDoc(live)) tile.html = clean(live.innerHTML);
    else {
      const text = live.innerText.replace(/[\u00a0\u200b]/g, ' ').trim();
      if (!text) return;
      const d = live.dataset;
      if (d.f === 'plot') return;
      if (d.n !== undefined) tile.cols![+d.col!].cards[+d.n] = withTitle(tile.cols![+d.col!].cards[+d.n] ?? '', text);
      else if (d.r !== undefined) tile.rows![+d.r][+d.c!] = text;
      else if (d.ct !== undefined) tile.cols![+d.ct].n = text;
      else tile[d.f as 'cap' | 'title'] = text;
    }
    commit(kept ? 'merge' : 'push');
    kept = true;
  }
  const doneTyping = () => {
    clearTimeout(typingTimer);
    typingTimer = 0;
    const step = kept ? 'merge' : 'push';
    kept = false;
    return step;
  };
  function saveField(el: HTMLElement) {
    const step = doneTyping();
    live = null;
    el.contentEditable = 'false';
    closeMenu();
    const tile = own(el);
    if (!tile) return;
    const d = el.dataset;
    const text = stampAll(el.innerText.replace(/[\u00a0\u200b]/g, ' ').trim());
    if (d.n !== undefined) {
      const { cards } = tile.cols![+d.col!];
      const inside = (cards[+d.n] ?? '').includes('\n');
      if (text) cards[+d.n] = withTitle(cards[+d.n] ?? '', text);
      else if (!inside) cards.splice(+d.n, 1);
    } else if (d.r !== undefined) {
      const kind = +d.r ? tile.heads?.[+d.c!]?.kind : undefined;
      const day = kind === 'date' && readTask(text).date;
      tile.rows![+d.r][+d.c!] = day ? stamp({ date: day, time: null, minutes: null }).slice(1) : kind === 'tick' ? (text && !/^(no|0|-)$/i.test(text) ? 'x' : '') : text;
    } else if (d.f === 'plot') {
      const next = readPlot(text, tile.plot);
      if (next) tile.plot = next;
      else if (text) toast('That formula could not be drawn. Try one with x, like x^2 + b');
    }
    else if (d.ct !== undefined) tile.cols![+d.ct].n = text;
    else tile[d.f as 'cap' | 'title'] = text;
    if (d.f === 'cap') captionFor = null;
    changed(tile, step);
  }
  /** Redraws one tile, gives it room, saves. */
  function changed(tile: Tile, step: 'push' | 'merge' = 'push') {
    drawnAs.delete(tile.id);
    render();
    makeRoom(tile);
    areas.hug(homes, tile);
    commit(step);
    refreshPage();
  }
  function editDoc(tile: Tile, el = tileEls.get(tile.id)?.querySelector<HTMLElement>('.ut-doc'), spot?: { clientX: number; clientY: number }) {
    if (!el || readOnly) return;
    if (far() && !el.closest('.ut-over')) show([tile]);
    el.closest('.ut-tile')?.querySelector('.ut-more')?.remove();
    el.querySelectorAll('.ut-hid').forEach((line) => line.classList.remove('ut-hid')); // All of it can be edited.
    selected = new Set([tile.id]);
    tileEls.forEach((other, id) => other.classList.toggle('sel', id === tile.id));
    el.contentEditable = 'true';
    live = el;
    document.execCommand('defaultParagraphSeparator', false, 'div');
    caret(el, false, spot);
    grow();
  }
  const LINE_MARK = /^(?:[-*+]|(?:- )?\[[ x]?\]|#{1,6}|\d+[.)]|>)[ \t\u00a0]+\S/i;
  /** Dictation and autocomplete put in whole phrases, which the rules for single letters never see. */
  function settleMarkdown(html: string): string {
    if (!/\*\*|==|~~|`|\]\(|__|\b_|_\b|>\s*(?:[-*+]|\[[ x]?\]|#{1,6}|\d+[.)]|&gt;)\s/i.test(html)) return html;
    const dom = toDom(html);
    // Lines parted by Shift Enter are lines too when one of them starts with a mark.
    dom.querySelectorAll('br').forEach((br) => {
      const line = br.parentElement;
      const next = br.nextSibling;
      if (!line || line.parentElement !== dom || line.tagName !== 'DIV' || next?.nodeType !== Node.TEXT_NODE || !LINE_MARK.test((next as Text).data)) return;
      const rest = document.createElement('div');
      while (br.nextSibling) rest.append(br.nextSibling);
      line.after(rest);
      br.remove();
      if (!line.textContent) line.remove();
    });
    const walker = document.createTreeWalker(dom, NodeFilter.SHOW_TEXT);
    const texts: Text[] = [];
    while (walker.nextNode()) texts.push(walker.currentNode as Text);
    for (const text of texts) {
      if (text.parentElement!.closest('code,.math,a')) continue;
      const block = text.parentElement === dom || text.parentElement!.parentElement !== dom || text.parentElement!.tagName !== 'DIV' || text.previousSibling ? null : text.data.match(LINE_MARK);
      const holder = document.createElement('template');
      if (block && !text.nextSibling) {
        holder.innerHTML = fromMarkdown(text.data.replace(/\u00a0/g, ' '));
        text.parentElement!.replaceWith(holder.content);
      } else {
        holder.innerHTML = inline(text.data);
        text.replaceWith(holder.content);
      }
    }
    // Lines that became list items one by one are one list.
    dom.querySelectorAll('ul + ul, ol + ol').forEach((list) => {
      const before = list.previousElementSibling!;
      if (before.className !== list.className) return;
      before.append(...list.childNodes);
      list.remove();
    });
    return clean(dom.innerHTML);
  }
  function saveDoc(el: HTMLElement) {
    const step = doneTyping();
    live = null;
    el.contentEditable = 'false';
    at.fmt.style.display = 'none';
    closeMenu();
    const tile = own(el);
    if (!tile) return;
    tile.html = settleMarkdown(clean(el.innerHTML))
      .split(/(<span class="math">[^<]*<\/span>)/)
      .map((part, n) => (n % 2 ? part : part.replace(/>([^<]+)/g, (_, text: string) => `>${stampAll(text).replace(/\$(?=\S)([^$\n]*?[^$\s])\$(?!\d)/g, '<span class="math">$1</span>')}`)))
      .join('');
    if (forks.length) tile.html = withTheirs(tile.html);
    forks = [];
    if (!tileWords(tile).trim()) {
      pull(tile);
      items = items.filter((i) => i !== tile);
      return commit(step);
    }
    dress(tile);
    changed(tile, step);
  }
  function stopTyping() {
    if (mathsAt) closeMaths();
    const el = live;
    if (!el) return;
    if (isDoc(el)) saveDoc(el);
    else saveField(el);
    el.blur();
  }
  function grow() {
    if (live && isDoc(live)) {
      live.classList.toggle('titled', isTitle(live.firstElementChild?.textContent ?? ''));
      live.classList.toggle('blank', !live.textContent && live.children.length < 2 && !live.querySelector('li,h1,h2,h3,blockquote,code,.ut-math'));
    }
    if (live?.closest('.ut-tile')) {
      layout();
      bar();
    }
  }
  function start(tile: Tile) {
    if (tile.k === 'text') return editDoc(tile);
    if (tile.k === 'image' || tile.k === 'draw') {
      captionFor = tile.id;
      render();
      return into(tile, '.ut-cap');
    }
    into(tile, '.ut-fld');
  }
  function addCard(tile: Tile, x: number) {
    stopTyping();
    tile.cols![x].cards.push('');
    drawnAs.delete(tile.id);
    render();
    refreshPage();
    const holder = reading === tile.id ? at.page : tileEls.get(tile.id)!;
    field([...holder.querySelectorAll<HTMLElement>(`.ut-card[data-col="${x}"]`)].pop() ?? null);
  }

  /* ---------- text style: only when words are selected ---------- */
  type Style = 'hot' | 'ask' | 'card' | 'plain' | 'box' | 'block' | 'heading' | 'bold' | 'italic' | 'strike' | 'mark' | 'code' | 'list' | 'numbers' | 'tasks' | 'quote' | 'line' | 'maths' | 'link';
  const STYLES: (readonly [Style, string] | '-')[] = [
    ['heading', 'Heading  # '], ['bold', 'Bold  Ctrl B'], ['italic', 'Italic  Ctrl I'], ['strike', 'Strike  ~~text~~'], ['mark', 'Highlight, and hide it when studying  ==text=='], ['hot', 'Important  ==!text=='], ['ask', 'Ask about this  ==?text=='], ['card', 'Make a study card'], ['code', 'Code  `text`'], '-',
    ['list', 'List  - '], ['tasks', 'Tasks  [] '], '-', ['link', 'Link  Ctrl K'], ['maths', 'Maths  $x^2$'],
  ];
  const STYLE_ICONS: Partial<Record<Style, string>> = { hot: '<i class="ut-ink hot"></i>', ask: '<i class="ut-ink ask"></i>', card: icon('cards', 17) };
  at.fmt.innerHTML = STYLES.map((s) => (s === '-' ? '<hr>' : `<button data-style="${s[0]}" aria-label="${s[1].split('  ')[0]}" title="${s[1]}">${STYLE_ICONS[s[0]] ?? icon(s[0] as IconName, 17)}</button>`)).join('');
  const blockAt = (): Element | null => {
    let node = getSelection()?.anchorNode ?? null;
    while (node && node.nodeType !== Node.ELEMENT_NODE) node = node.parentNode;
    return node as Element | null;
  };
  const lineAt = (): HTMLElement | null => {
    let node = getSelection()?.anchorNode ?? null;
    if (!live || !node || !live.contains(node) || node === live) return null;
    while (node!.parentNode !== live) node = node!.parentNode;
    return node as HTMLElement;
  };
  function wrap(tag: 'mark' | 'code', name = '') {
    const selection = getSelection()!;
    if (!selection.rangeCount || selection.isCollapsed) return;
    const inside = blockAt()?.closest(tag);
    if (inside && live?.contains(inside)) {
      if (inside.className !== name) return void (inside.className = name);
      return inside.replaceWith(...inside.childNodes);
    }
    const range = selection.getRangeAt(0);
    const el = document.createElement(tag);
    if (name) el.className = name;
    el.append(...range.extractContents().childNodes);
    // Pieces of several lines cannot sit inside one highlight.
    if (el.querySelector('div,li,h1,h2,h3,ul,ol')) {
      el.querySelectorAll('div,li,h1,h2,h3').forEach((line) => {
        const one = document.createElement(tag);
        if (name) one.className = name;
        one.append(...line.childNodes);
        line.append(one);
      });
      range.insertNode(el);
      el.replaceWith(...el.childNodes);
      return;
    }
    range.insertNode(el);
    selection.selectAllChildren(el);
  }
  function setBlock(el: HTMLElement, line: HTMLElement) {
    const target = /^(UL|OL)$/.test(el.tagName) ? el.appendChild(document.createElement('li')) : el;
    target.append(...line.childNodes);
    // An empty block needs a break in it, or it has no height and the caret goes elsewhere.
    if (!target.textContent) target.replaceChildren(document.createElement('br'));
    line.replaceWith(el);
    getSelection()!.collapse(target, target.textContent ? target.childNodes.length : 0);
  }
  function style(kind: Style) {
    if (!live || !isDoc(live)) return;
    const list = blockAt()?.closest('ul');
    if (kind === 'bold' || kind === 'italic') document.execCommand(kind);
    if (kind === 'strike') document.execCommand('strikeThrough');
    if (kind === 'mark' || kind === 'code') wrap(kind);
    if (kind === 'hot' || kind === 'ask') wrap('mark', kind);
    if (kind === 'card') {
      const words = getSelection()!.toString().replace(/\s+/g, ' ').trim();
      const line = lineAt();
      if (!line || !words) return;
      const next = document.createElement('div');
      next.textContent = `${words} ::\u00a0`;
      line.after(next);
      getSelection()!.collapse(next.firstChild, next.textContent.length);
    }
    if (kind === 'plain') {
      const li = blockAt()?.closest('li');
      if (li && live.contains(li)) document.execCommand(li.closest('ol') ? 'insertOrderedList' : 'insertUnorderedList');
      else document.execCommand('formatBlock', false, 'div');
    }
    if (kind === 'box') {
      const line = lineAt();
      const box = document.createElement('blockquote');
      box.className = 'box';
      if (line) setBlock(box, line);
    }
    if (kind === 'block') {
      const line = lineAt();
      if (line) {
        const code = document.createElement('code');
        code.textContent = line.textContent || '\u200b';
        const next = document.createElement('div');
        next.append(code);
        line.replaceWith(next);
        getSelection()!.collapse(code.firstChild, code.textContent!.length);
      }
    }
    if (kind === 'heading') document.execCommand('formatBlock', false, blockAt()?.closest('h1,h2,h3') ? 'div' : 'h2');
    if (kind === 'quote') document.execCommand('formatBlock', false, blockAt()?.closest('blockquote') ? 'div' : 'blockquote');
    if (kind === 'numbers') document.execCommand('insertOrderedList');
    if (kind === 'list') {
      if (list?.classList.contains('tasks')) list.classList.remove('tasks');
      else document.execCommand('insertUnorderedList');
    }
    if (kind === 'tasks') {
      if (list?.classList.contains('tasks')) {
        list.classList.remove('tasks');
        document.execCommand('insertUnorderedList');
      } else {
        if (!list) document.execCommand('insertUnorderedList');
        blockAt()?.closest('ul')?.classList.add('tasks');
      }
    }
    if (kind === 'line') {
      const line = lineAt();
      const next = document.createElement('div');
      next.innerHTML = '<br>';
      if (line) line.after(document.createElement('hr'), next);
      if (line && !line.textContent) line.remove();
      getSelection()!.collapse(next, 0);
    }
    if (kind === 'maths') newMaths();
    if (kind === 'link') askLink();
    grow();
    showStyles();
  }
  function askLink() {
    const selection = getSelection()!;
    const old = blockAt()?.closest('a');
    if (old && live?.contains(old)) return void old.replaceWith(...old.childNodes);
    if (selection.isCollapsed) return;
    const range = selection.getRangeAt(0).cloneRange();
    const doc = live!;
    // The formula box doubles as the place to paste an address.
    ask(range.getBoundingClientRect(), 'Paste a link', '', (value) => {
      const address = /^[\w-]+(\.[\w-]+)+/.test(value) ? `https://${value}` : value;
      doc.focus();
      selection.removeAllRanges();
      selection.addRange(range);
      if (/^(https?:\/\/|mailto:)/i.test(address)) document.execCommand('createLink', false, address);
    });
  }
  /** The words that can stand in this cell, offered as soon as it is opened. */
  function offerCell(tile: Tile, el: HTMLElement) {
    const d = el.dataset;
    if (tile.k !== 'table' || d.r === undefined || d.r === '0') return;
    const kind = tile.heads?.[+d.c!]?.kind;
    if (kind !== 'choice' && kind !== 'date') return;
    const put = (words_: string) => {
      if (live !== el) return;
      el.textContent = words_.replace(/^@/, '');
      stopTyping();
    };
    const box = inPage(el.getBoundingClientRect());
    const values = [...new Set(tile.rows!.slice(1).map((row) => row[+d.c!].trim()).filter(Boolean))].slice(0, 8);
    const menu: Menu = kind === 'date' ? dayMenu(put).filter((_, n) => n < 2 || n > 6) : values.map((value) => ({ label: value, run: () => put(value) }));
    if (menu.length) openMenu(menu, { x: box.x, y: box.y + box.h + 4, above: box.y - 4 }, true);
  }
  function askSource() {
    const doc = live!;
    const selection = getSelection()!;
    const range = selection.getRangeAt(0).cloneRange();
    const rect = range.getBoundingClientRect();
    ask(rect.width || rect.height ? rect : doc.getBoundingClientRect(), 'DOI of a paper, or ISBN of a book', '', (value) => {
      if (!value.trim()) return;
      toast('Looking it up…');
      void findSource(value).then((found) => {
        if (!found) return toast('Nothing was found under that number');
        hideToast();
        const html = `${esc(found.line)} <a href="${esc(found.url)}">${esc(found.url.replace(/^https:\/\//, ''))}</a>`;
        if (live !== doc) return void newText(`<div>${html}</div>`, { done: true });
        doc.focus();
        selection.removeAllRanges();
        selection.addRange(range);
        document.execCommand('insertHTML', false, html);
      }).catch(() => toast('That needs a connection. Try again in a moment'));
    });
  }
  let pressing = false;
  function showStyles() {
    const selection = getSelection();
    const on = !pressing && !mathsAt && live && isDoc(live) && selection?.rangeCount && !selection.isCollapsed && live.contains(selection.anchorNode) && selection.toString().trim();
    at.fmt.style.display = on ? 'flex' : 'none';
    if (!on) return;
    const box = inPage(selection!.getRangeAt(0).getBoundingClientRect());
    const [w, h] = [at.fmt.offsetWidth, at.fmt.offsetHeight];
    at.fmt.style.left = `${Math.max(8, Math.min(W() - w - 8, box.x + box.w / 2 - w / 2))}px`;
    at.fmt.style.top = `${box.y - h - 8 > 4 ? box.y - h - 8 : Math.min(H() - h - 8, box.y + box.h + 8)}px`;
    const here = blockAt();
    const state: Partial<Record<Style, boolean>> = {
      bold: document.queryCommandState('bold'), italic: document.queryCommandState('italic'), strike: document.queryCommandState('strikeThrough'),
      heading: Boolean(here?.closest('h1,h2,h3')), mark: Boolean(here?.closest('mark:not(.hot, .ask)')), hot: Boolean(here?.closest('mark.hot')), ask: Boolean(here?.closest('mark.ask')), code: Boolean(here?.closest('code')), link: Boolean(here?.closest('a')),
      tasks: Boolean(here?.closest('ul.tasks')), list: Boolean(here?.closest('ul:not(.tasks)')),
    };
    at.fmt.querySelectorAll<HTMLElement>('[data-style]').forEach((b) => b.classList.toggle('on', Boolean(state[b.dataset.style as Style])));
  }
  listen(document, 'selectionchange', showStyles);
  listen(document, 'pointerdown', () => { pressing = true; }, { capture: true });
  for (const type of ['pointerup', 'pointercancel']) listen(document, type, () => { pressing = false; setTimeout(showStyles); }, { capture: true });

  /** What was typed just before it was turned into something, so Backspace can give it back. */
  let auto: { el: Live; before: string; path: number[]; at: number; mark: number; after: string } | null = null;
  function beforeAuto(text: Text, caretAt: number, mark: number) {
    const path: number[] = [];
    for (let node: Node = text; node !== live; node = node.parentNode!) path.unshift([...node.parentNode!.childNodes].indexOf(node as ChildNode));
    auto = { el: live!, before: live!.innerHTML, path, at: caretAt, mark, after: '' };
  }
  function giveBack(): boolean {
    if (!auto || auto.el !== live || live.innerHTML !== auto.after || !getSelection()!.isCollapsed) return false;
    const { before, path, at: caretAt, mark } = auto;
    auto = null;
    live.innerHTML = before;
    let node: Node = live;
    for (const n of path) node = node.childNodes[n];
    // An invisible letter inside the mark keeps it from being read as one again.
    if (mark >= 0) (node as Text).insertData(mark + 1, '\ufeff');
    getSelection()!.collapse(node, caretAt + (mark >= 0 ? 1 : 0));
    grow();
    return true;
  }
  const SIGNS_TYPED: Record<string, string> = { '->': '→', '<-': '←', '=>': '⇒', '--': '–', '...': '…' };
  const EMOJI: Record<string, string> = { smile: '🙂', happy: '😄', sad: '🙁', think: '🤔', wow: '😮', heart: '❤️', star: '⭐', fire: '🔥', idea: '💡', check: '✅', cross: '❌', warning: '⚠️', question: '❓', book: '📖', books: '📚', pencil: '✏️', pin: '📌', clock: '⏰', calendar: '📅', rocket: '🚀', party: '🎉', thumbsup: '👍', thumbsdown: '👎', eyes: '👀', brain: '🧠', test: '🧪', atom: '⚛️', dna: '🧬', earth: '🌍', leaf: '🌿', bug: '🐛', key: '🔑', lock: '🔒', link: '🔗', music: '🎵', coffee: '☕', target: '🎯', chart: '📈', money: '💰', wave: '👋' };
  /** Arrows, dashes and :names: as they are typed. */
  function applySigns(text: Text, before: string): boolean {
    const sign = before.match(/(?:^|[\s\u00a0])(->|<-|=>|--|\.\.\.)[ \u00a0]$/);
    const named = before.match(/(?:^|[\s\u00a0]):([a-z]{3,10}):$/);
    const made = sign ? SIGNS_TYPED[sign[1]] : named ? EMOJI[named[1]] : undefined;
    if (!made) return false;
    const length = sign ? sign[1].length : named![1].length + 2;
    const from = before.length - length - (sign ? 1 : 0);
    beforeAuto(text, before.length, from);
    text.replaceData(from, length, made);
    getSelection()!.collapse(text, before.length - length + made.length);
    auto!.after = live!.innerHTML;
    return true;
  }

  /** Applies every mark on the line up to the caret, however many letters came in since the last look. */
  function applyMarks(): boolean {
    let any = false;
    for (let n = 0; n < 12; n += 1) {
      const { anchorNode, anchorOffset } = getSelection()!;
      if (!live || anchorNode?.nodeType !== Node.TEXT_NODE || !live.contains(anchorNode) || anchorNode.parentElement!.closest('code,.math')) break;
      const text = anchorNode as Text;
      const before = text.data.slice(0, anchorOffset);
      if (!lineRule(text, before) && !inlineRule(text, before)) break;
      any = true;
    }
    if (any && auto) auto.after = live!.innerHTML;
    return any;
  }
  /** Markdown as it is typed, sums, and the "/" and "@" menus. */
  function whileTyping() {
    const el = live;
    const selection = getSelection();
    const node = selection?.anchorNode;
    if (!el || node?.nodeType !== Node.TEXT_NODE || !el.contains(node) || !selection!.isCollapsed) return closeTyped();
    const text = node as Text;
    const before = text.data.slice(0, selection!.anchorOffset);
    if (isDoc(el) && text.parentElement!.closest('code') && el.contains(text.parentElement!.closest('code'))) return closeTyped();
    if (isDoc(el)) {
      const answer = sumBefore(before);
      if (answer !== null) {
        text.insertData(before.length, ` ${answer}`);
        return selection!.collapse(text, before.length + String(answer).length + 1);
      }
      if (applyMarks() || applySigns(text, before)) return;
    }
    const call = before.match(isDoc(el) ? /(?:^|[\s\u00a0])([/@])([\w ]{0,14})$/ : /(?:^|[\s\u00a0])(@)([\w ]{0,14})$/);
    const wanting = isDoc(el) && options.pages ? before.match(/\[\[([^\[\]]{0,60})$/) : null;
    if (wanting) {
      const list_ = pageMenu(wanting[1], (id, name) => {
        if (!text.isConnected || text.data.slice(wanting.index!, wanting.index! + wanting[0].length) !== wanting[0]) return;
        const rest_ = text.splitText(wanting.index!);
        const tail = rest_.data.slice(wanting[0].length).replace(/^\]\]/, '');
        rest_.data = `\u00a0${tail.replace(/^\s/, '')}`;
        const holder = document.createElement('template');
        holder.innerHTML = withPages(pageAnchor(id, name));
        rest_.before(holder.content);
        selection!.collapse(rest_, 1);
        grow();
        el.dispatchEvent(new InputEvent('input', { bubbles: true }));
      });
      if (!list_.length) return closeTyped();
      const range = document.createRange();
      range.setStart(text, wanting.index!);
      range.setEnd(text, wanting.index! + 2);
      const box = inPage(range.getBoundingClientRect());
      return openMenu(list_, { x: box.x, y: box.y + box.h + 6, above: box.y - 6 }, true);
    }
    if (!call || (el.dataset.r !== undefined && call[1] === '@')) return closeTyped();
    const start = before.length - call[2].length - 1;
    const cut = () => {
      text.deleteData(start, call[2].length + 1);
      selection!.collapse(text, start);
      if (!text.data && text.parentElement && !text.parentElement.textContent) text.parentElement.append(document.createElement('br'));
    };
    const wanted = call[2].toLowerCase().trim();
    const list = (call[1] === '/' ? insertMenu(cut) : dayMenu((words) => {
      text.replaceData(start, call[2].length + 1, `${words}\u00a0`);
      selection!.collapse(text, start + words.length + 1);
      grow();
    })).filter((i) => i !== '-' && (!wanted || `${i.label} ${i.words ?? ''}`.toLowerCase().split(' ').some((w) => w.startsWith(wanted)) || i.label.toLowerCase().includes(wanted)));
    if (!list.length || call[2].startsWith(' ')) return closeTyped();
    const range = document.createRange();
    range.setStart(text, start);
    range.setEnd(text, start + 1);
    const box = inPage(range.getBoundingClientRect());
    openMenu(list, { x: box.x, y: box.y + box.h + 6, above: box.y - 6 }, true);
  }
  /** Whether these words begin the block, or the break they come right after. */
  function atStart(text: Text, block: Element): boolean | HTMLBRElement {
    for (let node: Node = text; node !== block; node = node.parentNode!) {
      for (let before = node.previousSibling; before; before = before.previousSibling) {
        if (before instanceof HTMLBRElement) return node.parentNode === block && before;
        if ((before.textContent ?? '').replace(/\u200b/g, '') || (before as Element).tagName === 'HR') return false;
      }
    }
    return true;
  }
  /** Gives the words after a break a line of their own. */
  function ownLine(line: HTMLElement, br: HTMLBRElement): HTMLElement {
    const [mine, rest] = [document.createElement('div'), document.createElement('div')];
    while (br.nextSibling && !(br.nextSibling instanceof HTMLBRElement)) mine.append(br.nextSibling);
    const next = br.nextSibling;
    if (next?.nextSibling) while (next.nextSibling) rest.append(next.nextSibling);
    next?.remove();
    br.remove();
    line.after(mine);
    if (rest.childNodes.length) mine.after(rest);
    if (!line.textContent) line.replaceChildren(document.createElement('br'));
    return mine;
  }
  function lineRule(text: Text, before: string): boolean {
    const typed = before.replace(/^\u200b+/, '');
    const rule = /^(---|\*\*\*|___)$/.test(typed) && text.data.replace(/\u200b/g, '') === typed;
    const mark = typed.match(/^(-|\*|\+|\[ ?\]|\[x\]|\d{1,3}[.)]|#{1,6}|>|!)[ \u00a0]/i)?.[0] ?? (rule ? typed : null);
    if (!mark) return false;
    const gone = before.length - typed.length + mark.length;
    const caretAt = before.length - gone;
    const auto_ = () => beforeAuto(text, before.length, before.length - typed.length);
    const li = text.parentElement!.closest('li');
    let line = lineAt();
    if (li && live!.contains(li)) {
      // In a list only a box means something: it turns the line into a task.
      const list = li.parentElement!;
      if (mark[0] !== '[' || list.classList.contains('tasks') || !atStart(text, li)) return false;
      auto_();
      text.deleteData(0, gone);
      const tasks = document.createElement('ul');
      tasks.className = 'tasks';
      const after = list.cloneNode() as HTMLElement;
      while (li.nextSibling) after.append(li.nextSibling);
      list.after(tasks);
      tasks.append(li);
      if (after.children.length) tasks.after(after);
      if (!list.children.length) list.remove();
      li.className = /x/i.test(mark) ? 'done' : '';
      if (!li.textContent) li.replaceChildren(document.createElement('br'));
      if (text.isConnected) getSelection()!.collapse(text, caretAt);
      else getSelection()!.collapse(li, 0);
      grow();
      return true;
    }
    if (!line || !/^(DIV|P|H[1-3]|BLOCKQUOTE)$/.test(line.tagName)) return false;
    const start = atStart(text, line);
    if (!start || (start === true && !/^(DIV|P)$/.test(line.tagName))) return false;
    auto_();
    if (start !== true) line = ownLine(line, start);
    text.deleteData(0, gone);
    if (rule) {
      getSelection()!.collapse(text, 0);
      style('line');
      return true;
    }
    const sign = /\d/.test(mark) ? '1' : mark[0];
    const el = document.createElement(sign === '#' ? `h${Math.min(3, mark.trim().length)}` : sign === '1' ? 'ol' : sign === '>' || sign === '!' ? 'blockquote' : 'ul');
    if (sign === '!') el.className = 'box';
    if (sign === '1' && parseInt(mark, 10) > 1) el.setAttribute('start', String(parseInt(mark, 10)));
    if (sign === '[') el.className = 'tasks';
    const keep = text.data.length > 0;
    setBlock(el, line);
    if (sign === '[' && /x/i.test(mark)) el.firstElementChild!.className = 'done';
    if (keep) getSelection()!.collapse(text, caretAt);
    grow();
    return true;
  }
  // A star before a pair means a third may still be coming.
  const INLINE_MARKS = [
    /\*\*\*(?=[^\s*])[^*]+(?<=\S)\*\*\*/, /(?<!\*)\*\*(?=[^\s*])[^*]+(?<=\S)\*\*/, /(?<![\w*])\*(?=[^\s*])[^*]+(?<=\S)\*(?!\*)/,
    /(?<![\w_])__(?=[^\s_])[^_]+(?<=\S)__/, /(?<![\w_])_(?=[^\s_])[^_]+(?<=\S)_(?![\w_])/, /~~(?=\S)[^~]+(?<=\S)~~/, /==(?=\S)[^=]+(?<=\S)==/,
    /`[^`\ufeff]+`/, /\[[^\]\ufeff]+\]\((?:https?:\/\/|mailto:)[^\s)]+\)/, /(?<!\d)\$(?=[^\s\d$])[^$]*[^$\s]\$/,
  ];
  function inlineRule(text: Text, before: string): boolean {
    let found: RegExpMatchArray | null = null;
    for (const rule of INLINE_MARKS) {
      const m = before.match(rule);
      if (m && (!found || m.index! < found.index!)) found = m;
    }
    if (!found) return false;
    const holder = document.createElement('template');
    holder.innerHTML = withMaths(inline(found[0]));
    const made = holder.content.lastChild;
    if (!made || made.nodeType === Node.TEXT_NODE) return false;
    const end = found.index! + found[0].length;
    beforeAuto(text, before.length, found.index!);
    const after = text.splitText(end);
    text.deleteData(found.index!, found[0].length);
    after.before(made);
    if (!after.data.startsWith('\u200b')) after.insertData(0, '\u200b'); // Somewhere to stand outside the bold.
    getSelection()!.collapse(after, 1 + before.length - end);
    grow();
    return true;
  }
  function insertMenu(cut: () => void): Menu {
    const tile = live ? own(live) : undefined;
    const mark = (kind: Extract<Style, IconName>, label: string, hint: string, words = ''): MenuItem => ({ icon: kind, label, hint, words, run: () => { cut(); style(kind); } });
    const joined = (label: string, name: IconName, words: string, run: (to: Tile) => void): MenuItem => ({
      icon: name, label, words, run: () => {
        cut();
        const id = tile!.id;
        stopTyping();
        closeOver();
        run(get(id)!);
      },
    });
    return [
      mark('tasks', 'Tasks', '[]', 'todo check'), mark('list', 'List', '-', 'bullet'), mark('numbers', 'Numbers', '1.', 'ordered'), mark('heading', 'Heading', '#', 'title'),
      { icon: 'day', label: 'Due day', hint: '@', words: 'date time reminder', run: () => { cut(); document.execCommand('insertText', false, '@'); setTimeout(whileTyping); } },
      mark('maths', 'Maths', '$', 'formula equation'),
      { icon: 'cards', label: 'Study card', hint: '::', words: 'flashcard question', run: () => { cut(); document.execCommand('insertText', false, 'Question :: Answer'); } },
      { icon: 'link', label: 'Cite a source', words: 'doi isbn book paper reference', run: () => { cut(); askSource(); } },
      mark('quote', 'Quote', '>'), { ...mark('quote', 'Box', '!', 'callout note important'), run: () => { cut(); style('box'); } },
      { ...mark('code', 'Code', '```', 'program'), run: () => { cut(); style('block'); } }, mark('line', 'Line', '---', 'divider'),
      ...(options.pages ? [{ icon: 'page' as const, label: 'Link to a page', hint: '[[', words: 'wiki note', run: () => { cut(); document.execCommand('insertText', false, '[['); setTimeout(whileTyping); } }] : []),
      { icon: 'text', label: 'Plain words', words: 'normal text body', run: () => { cut(); style('plain'); } },
      { icon: 'cut', label: 'Split here', words: 'new note below', run: () => { cut(); splitHere(); } },
      joined('Table', 'table', 'grid', (to) => { const made = newTable(blankTable(), '', get(to?.id ?? '')); into(made, 'td'); }),
      joined('Board', 'board', 'kanban', (to) => { const made = newBoard(get(to?.id ?? '')); into(made, '.ut-strip'); }),
    ];
  }
  function dayMenu(put: (words: string) => void): Menu {
    const now = new Date();
    const on = (ahead: number) => new Date(now.getFullYear(), now.getMonth(), now.getDate() + ahead);
    const choice = (label: string, date: Date): MenuItem => ({ icon: 'day', label, hint: date.toLocaleDateString(undefined, { day: 'numeric', month: 'short' }), run: () => put(stamp({ date, time: null, minutes: null })) });
    return [
      choice('Today', on(0)), choice('Tomorrow', on(1)), ...[2, 3, 4, 5, 6].map((n) => choice(on(n).toLocaleDateString('en-US', { weekday: 'long' }), on(n))), choice('Next week', on(7)),
      { icon: 'day', label: 'Pick a day', words: 'other date', run: () => pickDay(put) },
    ];
  }
  function pickDay(put: (words: string) => void) {
    const input = document.createElement('input');
    input.type = 'date';
    at.menu.append(input);
    Object.assign(at.menu.style, { display: 'block', visibility: 'hidden' });
    const kept = getSelection()!.getRangeAt(0).cloneRange();
    const doc = live!;
    picking = true;
    const end = () => {
      picking = false;
      Object.assign(at.menu.style, { display: 'none', visibility: '' });
      input.remove();
      doc.focus();
      getSelection()!.removeAllRanges();
      getSelection()!.addRange(kept);
    };
    input.onchange = () => {
      const [y, m, d] = input.value.split('-').map(Number);
      end();
      if (y) put(stamp({ date: new Date(y, m - 1, d), time: null, minutes: null }));
    };
    input.oncancel = end;
    input.onblur = () => setTimeout(() => picking && input.isConnected && document.hasFocus() && document.activeElement !== input && end(), 200);
    input.focus();
    input.showPicker?.();
  }
  let picking = false;

  /* ---------- formulas and links: one small box ---------- */
  let asking: ((value: string) => void) | null = null;
  function placeBox(rect: DOMRect) {
    const box = inPage(rect);
    at.mx.style.display = 'block';
    at.mx.style.left = `${Math.max(12, Math.min(W() - at.mx.offsetWidth - 12, box.x - 20))}px`;
    at.mx.style.top = `${box.y + box.h + at.mx.offsetHeight + 20 > H() ? Math.max(12, box.y - at.mx.offsetHeight - 10) : box.y + box.h + 10}px`;
  }
  function ask(rect: DOMRect, label: string, value: string, done: (value: string) => void) {
    asking = done;
    formula.placeholder = label;
    formula.value = value;
    at.mk.style.display = 'none';
    placeBox(rect);
    formula.oninput = null;
    formula.focus();
  }
  function newMaths() {
    if (!live || !isDoc(live)) return;
    const range = getSelection()!.getRangeAt(0);
    const words = range.toString().trim();
    const span = document.createElement('span');
    span.className = 'ut-math math';
    range.deleteContents();
    range.insertNode(span);
    openMaths(span, words);
  }
  function openMaths(span: HTMLElement, words?: string) {
    const doc = span.closest<HTMLElement>('.ut-doc')!;
    span.contentEditable = 'false';
    formula.placeholder = 'Type it like x^2/2';
    formula.value = words ?? span.dataset.src ?? '';
    at.mk.style.display = '';
    const update = () => {
      const holder = document.createElement('template');
      holder.innerHTML = mathHtml(formula.value.trim());
      span.dataset.src = formula.value.trim();
      span.replaceChildren(...holder.content.firstElementChild!.childNodes);
      layout();
      placeBox(span.getBoundingClientRect());
    };
    mathsAt = { span, doc, update };
    formula.oninput = update;
    update();
    formula.focus();
    showStyles();
  }
  function closeMaths() {
    at.mx.style.display = 'none';
    if (asking) {
      const done = asking;
      asking = null;
      return done(formula.value.trim());
    }
    if (!mathsAt) return;
    const { span, doc } = mathsAt;
    mathsAt = null;
    doc.focus({ preventScroll: true });
    const selection = getSelection()!;
    if (!span.dataset.src) {
      const parent = span.parentElement;
      span.remove();
      if (parent && !parent.childNodes.length) parent.append(document.createElement('br'));
      if (parent) selection.collapse(parent, 0);
    } else {
      let next = span.nextSibling;
      if (next?.nodeType !== Node.TEXT_NODE) {
        next = document.createTextNode('\u00a0');
        span.after(next);
      } else if (!/^[\s\u00a0.,;:)?!]/.test((next as Text).data)) (next as Text).insertData(0, '\u00a0');
      selection.collapse(next, Math.min(1, (next as Text).data.length));
    }
    grow();
  }
  const KEYS: [string, string, number?][] = [['^2', 'x²'], ['^()', 'xⁿ', 1], ['/', 'a/b'], ['sqrt()', '√', 1], ['_()', 'xₙ', 1], ['pi', 'π'], ['theta', 'θ'], ['*', '·'], ['+-', '±'], ['<=', '≤'], ['>=', '≥'], ['!=', '≠'], ['->', '→'], ['infinity', '∞'], ['int_0^1 ', '∫'], ['sum_(n=1)^10 ', 'Σ']];
  at.mk.innerHTML = KEYS.map(([, label], n) => `<button data-key="${n}">${label}</button>`).join('');
  listen(formula, 'keydown', (e: KeyboardEvent) => {
    e.stopPropagation();
    if (e.key === 'Escape' && asking) formula.value = '';
    if (!['Enter', 'Escape', 'Tab'].includes(e.key)) return;
    e.preventDefault();
    closeMaths();
  });
  listen(at.mx, 'pointerdown', (e: PointerEvent) => {
    if (!(e.target as Element).closest('input')) e.preventDefault();
    e.stopPropagation();
  });
  listen(at.mx, 'click', (e: MouseEvent) => {
    const button = (e.target as Element).closest('button');
    if (!button) return;
    e.stopPropagation();
    if (button.dataset.key === undefined) return closeMaths();
    const [words, , back = 0] = KEYS[+button.dataset.key];
    const from = formula.selectionStart ?? 0;
    const text = /^[a-z]/.test(words) && /[a-z]$/i.test(formula.value.slice(0, from)) ? ` ${words}` : words;
    formula.setRangeText(text, from, formula.selectionEnd ?? from, 'end');
    formula.setSelectionRange(from + text.length - back, from + text.length - back);
    formula.focus();
    mathsAt?.update();
  });

  /* ---------- menus ---------- */
  let menuItems: MenuItem[] = [];
  let menuAt = 0;
  let menuTyped = false;
  let menuBack: (() => void) | null = null;
  let menuPlace: Parameters<typeof openMenu>[1] = { x: 0, y: 0 };
  let menuNow: Menu = [];
  function openMenu(menu: Menu, where: { x: number; y: number; above?: number; right?: boolean }, whileTypingIt = false) {
    menuItems = menu.filter((i): i is MenuItem => i !== '-');
    menuTyped = whileTypingIt;
    menuBack = null;
    menuPlace = where;
    menuNow = menu;
    hint(null);
    let n = 0;
    at.menu.innerHTML = menu.map((i) => (i === '-' ? '<hr>' : i.swatch !== undefined ? `<button role="menuitem" tabindex="-1" class="ut-sw" data-item="${n++}" aria-label="${i.label}" title="${i.label}"><i style="--c:${HUES[i.swatch][1]}"></i></button>` : `<button role="menuitem" tabindex="-1" data-item="${n++}"${i.danger ? ' data-danger' : ''}>${i.icon ? icon(i.icon) : ''}<span>${esc(i.label)}</span>${i.more ? icon('next', 15) : i.hint ? `<em>${esc(i.hint)}</em>` : ''}</button>`)).join('');
    at.menu.style.display = 'block';
    const [w, h] = [at.menu.offsetWidth, at.menu.offsetHeight];
    at.menu.style.left = `${Math.max(8, Math.min(W() - w - 8, where.right ? where.x - w : where.x))}px`;
    at.menu.style.top = `${where.y + h > H() - 8 ? Math.max(8, (where.above ?? H() - 8) - h) : where.y}px`;
    at.menu.scrollTop = 0;
    point(0);
    at.fmt.style.display = 'none';
  }
  function point(n: number) {
    menuAt = (n + menuItems.length) % menuItems.length;
    at.menu.querySelectorAll<HTMLElement>('[data-item]').forEach((b, index) => {
      b.toggleAttribute('data-on', index === menuAt);
      if (index === menuAt) b.scrollIntoView({ block: 'nearest' });
    });
  }
  function closeMenu() {
    if (picking) return;
    at.menu.style.display = 'none';
    at.stylePop.style.display = 'none';
    menuItems = [];
    [root, at.tools].flatMap((el) => [...el.querySelectorAll('[aria-expanded="true"]')]).forEach((el) => el.setAttribute('aria-expanded', 'false'));
  }
  const closeTyped = () => { if (menuTyped) closeMenu(); };
  function pickItem(n: number) {
    const item = menuItems[n];
    if (item?.more) {
      const [menu, where] = [menuNow, menuPlace];
      const back = () => openMenu(menu, where);
      openMenu([{ icon: 'back', label: item.label, run: back }, '-', ...item.more()], where);
      menuBack = back;
      return point(1);
    }
    closeMenu();
    item?.run();
  }
  function menuKey(e: KeyboardEvent): boolean {
    if (!menuItems.length) return false;
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') point(menuAt + (e.key === 'ArrowDown' ? 1 : -1));
    else if (e.key === 'Enter' || e.key === 'Tab') pickItem(menuAt);
    else if (e.key === 'ArrowRight' && menuItems[menuAt]?.more) pickItem(menuAt);
    else if (e.key === 'ArrowLeft' && menuBack) menuBack();
    else if (e.key === 'Escape') closeMenu();
    else return false;
    e.preventDefault();
    e.stopPropagation();
    return true;
  }
  /** Opens under a button, and closes again when it is pressed twice. */
  function dropFrom(button: HTMLElement, menu: Menu) {
    const open = button.getAttribute('aria-expanded') === 'true';
    closeMenu();
    if (open) return;
    const box = inPage(button.getBoundingClientRect());
    openMenu(menu, { x: box.x + box.w, y: box.y + box.h + 8, above: box.y - 8, right: true });
    button.setAttribute('aria-expanded', 'true');
  }
  listen(at.menu, 'pointerdown', (e: PointerEvent) => { if (!(e.target as Element).closest('input')) e.preventDefault(); e.stopPropagation(); });
  listen(at.menu, 'pointermove', (e: PointerEvent) => {
    const n = (e.target as Element).closest<HTMLElement>('[data-item]')?.dataset.item;
    if (n !== undefined && +n !== menuAt) point(+n);
  });
  listen(at.menu, 'click', (e: MouseEvent) => {
    e.stopPropagation();
    const n = (e.target as Element).closest<HTMLElement>('[data-item]')?.dataset.item;
    if (n !== undefined) pickItem(+n);
  });

  /* ---------- keys, copy and paste ---------- */
  const mine = (target: EventTarget | null) => target instanceof Node && (root.contains(target) || at.tools.contains(target) || target === document.body);
  /** Ctrl V belongs to the page unless something else is being written in, wherever the last press was. */
  const forPage = (target: EventTarget | null) => mine(target) || (target instanceof Element && !target.closest('input, textarea, select, [contenteditable], [role="dialog"], dialog') && root.checkVisibility?.() !== false && !document.querySelector('dialog[open], [aria-modal="true"]'));
  const overlay = () => [at.sheet, at.find, at.read, at.study].find((el) => el.style.display === 'block');
  listen(document, 'keydown', (e: KeyboardEvent) => {
    const el = e.target as HTMLElement;
    if (!mine(el) || document.querySelector('dialog[open]')) return;
    if (menuKey(e)) return;
    if (e.key === 'Escape' && at.stylePop.style.display === 'block') {
      e.preventDefault();
      e.stopPropagation();
      return closeMenu();
    }
    if (e.key === 'Escape' && (undoDrag || unstuck)) {
      e.preventDefault();
      if (undoDrag) undoDrag();
      else stick();
      undoDrag = null;
      return;
    }
    const ctrl = e.ctrlKey || e.metaKey;
    const key = e.key.toLowerCase();
    if (landing && !live && el.tagName !== 'INPUT' && !ctrl && e.key.length === 1) {
      e.preventDefault();
      e.stopPropagation();
      typed += e.key;
      return;
    }
    if (ctrl && key === 'k' && live && !getSelection()?.isCollapsed) {
      e.preventDefault();
      return style('link');
    }
    if (ctrl && (key === 'k' || key === 'f') && !(live && key === 'f')) {
      e.preventDefault();
      e.stopPropagation();
      stopTyping();
      return openFind('');
    }
    if (live && live.contains(el)) return typingKey(e, live, ctrl);
    if (at.study.style.display === 'block') return studyKey(e);
    if (overlay()) {
      if (e.key === 'Escape') {
        e.stopPropagation();
        closeOver();
      }
      return;
    }
    if (el.tagName === 'INPUT') return;
    if (!readOnly && areas.key(e)) return;
    const one = only();
    if (ctrl) {
      if (one && e.key.startsWith('Arrow')) {
        e.preventDefault();
        return walk(one, e.key);
      }
      if (key === 'z' && !readOnly) (e.shiftKey ? redo : undo)();
      else if (key === 'y' && !readOnly) redo();
      else if (key === 'a') pickAll();
      else if (key === 'd' && !readOnly) { if (selected.size) duplicate([...selected].map((id) => get(id)!), undefined, alongAreas()); } // Never the browser's bookmark.
      else if (key === '=' || key === '+') zoomAt(W() / 2, H() / 2, 1.3);
      else if (key === '-') zoomAt(W() / 2, H() / 2, 1 / 1.3);
      else if (key === '0') zoomAt(W() / 2, H() / 2, 1 / view.z);
      else if (key === 's') toast('Saved as you go');
      else return;
      return e.preventDefault();
    }
    if (e.shiftKey && /^Digit[012]$/.test(e.code)) {
      const list = [...selected].flatMap((id) => get(id) ?? []);
      if (e.code === 'Digit1') show(items);
      else if (e.code === 'Digit0') zoomAt(W() / 2, H() / 2, 1 / view.z);
      else if (list.length) show(list);
      return e.preventDefault();
    }
    if ((e.key === 'Delete' || e.key === 'Backspace') && pickedLink && !readOnly) {
      e.preventDefault();
      return cutLink(pickedLink);
    }
    if (e.key === 'Escape') {
      if (arrows.drawing()) return arrows.stop();
      if (linking) return stopLinking();
      if (pickedLink) {
        pickedLink = null;
        return render();
      }
      if (hinted) return hint(null);
      if (drawing) return endDrawing();
      if (covering || cropping) return stopCovering();
      if (testing) return test(false);
      selected.clear();
      return render();
    }
    if (readOnly || e.altKey || testing || covering || cropping) return;
    if (el.closest?.('button') && (e.key === ' ' || e.key === 'Enter' || e.key === 'Tab')) return;
    const take = () => {
      e.preventDefault();
      e.stopPropagation();
    };
    if ((e.key === 'Delete' || e.key === 'Backspace') && selected.size) { take(); return remove([...selected], alongAreas()); }
    if (one && e.key === 'Enter') { take(); return start(one); }
    const arrow = ({ ArrowLeft: 'l', ArrowRight: 'r', ArrowUp: 't', ArrowDown: 'b' } as Record<string, Side>)[e.key];
    const line = pickedLine();
    if (line && e.key === 'Enter') { take(); return nameLink(pickedLink!); }
    if (arrow && line?.arrow && !line.arrow.lock) {
      take();
      const by = e.shiftKey ? 40 : 8;
      arrows.nudge(line.arrow, arrow === 'r' ? by : arrow === 'l' ? -by : 0, arrow === 'b' ? by : arrow === 't' ? -by : 0);
      return commit(e.repeat ? 'merge' : 'push');
    }
    if (arrow && selected.size) {
      take();
      const list = [...selected].map((id) => get(id)!);
      if (list.some((i) => group(i).some((k) => k.lock))) return;
      const by = e.shiftKey ? 40 : 8;
      for (const top of new Set([...list.map(rootOf), ...alongAreas()])) {
        top.x += arrow === 'r' ? by : arrow === 'l' ? -by : 0;
        top.y += arrow === 'b' ? by : arrow === 't' ? -by : 0;
      }
      return commit(e.repeat ? 'merge' : 'push');
    }
    if (e.key === ' ') {
      take();
      if (!e.repeat) space = { used: false };
      return at.stage.classList.add('hand');
    }
    if (one && e.key === 'Tab' && !e.shiftKey) { take(); return void newText('', { join: { to: one, side: 'r' } }); }
    // `/` and `[` are the app's own keys on an empty page.
    if (e.key.length === 1 && !' /['.includes(e.key) && !selected.size && !drawing) {
      take();
      newText();
      document.execCommand('insertText', false, e.key);
    }
  }, { capture: true });
  /** The line with the caret trades places with the one before or after it. */
  function moveLine(up: boolean) {
    const line = blockAt()?.closest<HTMLElement>('li') ?? lineAt();
    const other = up ? line?.previousElementSibling : line?.nextElementSibling;
    if (!line || !live!.contains(line) || !other) return;
    const { anchorNode, anchorOffset } = getSelection()!;
    if (up) other.before(line);
    else other.after(line);
    getSelection()!.collapse(anchorNode, anchorOffset);
    line.scrollIntoView({ block: 'nearest' });
    live!.dispatchEvent(new InputEvent('input', { bubbles: true }));
  }
  /** Everything after the caret becomes a note of its own, joined below. */
  function splitHere() {
    const tile = own(live!)!;
    const range = getSelection()!.getRangeAt(0).cloneRange();
    range.collapse(false);
    range.setEnd(live!, live!.childNodes.length);
    const holder = document.createElement('div');
    holder.append(range.extractContents());
    const rest = clean(holder.innerHTML);
    if (!linesOf(rest).length) return grow();
    stopTyping();
    if (get(tile.id)) newText(rest, { join: { to: tile, side: 'b' } });
    else newText(rest, { at: [tile.x, tile.y] });
  }
  /** Two joined notes become one, the second under the first. */
  function merge([a, b]: [Tile, Tile]) {
    a.html = `${a.html}${b.html}`;
    if (b.sr) a.sr = { ...b.sr, ...a.sr };
    bond(a, b);
    if (a.p?.id === b.id) reroot(a);
    kids(b.id).forEach((i) => { i.p = { id: a.id, s: i.p!.s, o: i.p!.o }; });
    if (b.p && b.p.id !== a.id) a.p = b.p;
    const ends = new Map<string, Link>();
    for (const one of [...(a.links ?? []), ...(b.links ?? [])]) if (one.to !== a.id && one.to !== b.id && !ends.has(one.to)) ends.set(one.to, one);
    a.links = ends.size ? [...ends.values()] : undefined;
    if (!a.links) delete a.links;
    items.forEach((i) => i.links?.forEach((one) => { if (one.to === b.id && i !== a) one.to = a.id; }));
    items = items.filter((i) => i !== b);
    selected = new Set([a.id]);
    dress(a);
    changed(a);
  }
  /** Space held down moves the page; a tap finds what is related. */
  let space: { used: boolean } | null = null;
  listen(document, 'keyup', (e: KeyboardEvent) => {
    if (e.key !== ' ' || !space) return;
    const { used } = space;
    space = null;
    at.stage.classList.remove('hand');
    const one = only();
    if (!used && one && !live && !overlay()) openFind('', one);
  });
  function typingKey(e: KeyboardEvent, el: HTMLElement, ctrl: boolean) {
    const tile = own(el)!;
    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      return stopTyping();
    }
    if (isDoc(el)) {
      if (ctrl && e.shiftKey && e.key === 'Enter' && !el.closest('.ut-over')) {
        e.preventDefault();
        return splitHere();
      }
      if (ctrl && e.key === 'Enter' && !el.closest('.ut-over')) {
        e.preventDefault();
        stopTyping();
        if (get(tile.id)) newText('', { join: { to: tile, side: 'b' } });
        return;
      }
      if (ctrl && e.shiftKey && e.key.toLowerCase() === 'h') {
        e.preventDefault();
        return style('mark');
      }
      if (e.key === 'Backspace' && giveBack()) return e.preventDefault();
      if (e.altKey && (e.key === 'ArrowUp' || e.key === 'ArrowDown')) {
        e.preventDefault();
        return moveLine(e.key === 'ArrowUp');
      }
      const line = lineAt();
      const quiet = line && /^(BLOCKQUOTE|H[1-3])$/.test(line.tagName);
      if (e.key === 'Backspace' && quiet && getSelection()!.isCollapsed && getSelection()!.anchorOffset === 0 && !line.textContent) {
        e.preventDefault();
        return setBlock(document.createElement('div'), line);
      }
      const words = line?.textContent?.replace(/\u200b/g, '') ?? '';
      const coded = line?.tagName === 'DIV' && line.children.length === 1 && line.firstElementChild!.tagName === 'CODE' && line.firstElementChild!.textContent === line.textContent;
      if (e.key === 'Enter' && !e.shiftKey && line?.tagName === 'DIV' && (/^```\w*$/.test(words) || coded)) {
        // Three backticks open a block of code; an empty line in it, or three more, close it.
        e.preventDefault();
        const next = document.createElement('div');
        const fence = /^```/.test(words);
        if (fence ? coded : !words) {
          next.innerHTML = '<br>';
          line.replaceWith(next);
          return getSelection()!.collapse(next, 0);
        }
        const code = next.appendChild(document.createElement('code'));
        code.textContent = '\u200b';
        if (fence) line.replaceWith(next);
        else {
          const range = getSelection()!.getRangeAt(0);
          range.deleteContents();
          range.setEndAfter(line.firstElementChild!.lastChild ?? line.firstElementChild!);
          code.append(range.extractContents().textContent ?? '');
          code.normalize();
          line.after(next);
        }
        getSelection()!.collapse(code.firstChild, 1);
        return grow();
      }
      if (e.key === 'Enter' && !e.shiftKey && line?.tagName === 'BLOCKQUOTE' && !line.textContent) {
        e.preventDefault();
        return setBlock(document.createElement('div'), line);
      }
      if (e.key === 'Enter' && !e.shiftKey) {
        // A new task never starts ticked.
        setTimeout(() => {
          const li = blockAt()?.closest('li');
          if (li && !li.textContent) li.classList.remove('done');
        });
      }
      if (e.key === 'Tab') {
        e.preventDefault();
        if (blockAt()?.closest('li')) document.execCommand(e.shiftKey ? 'outdent' : 'indent');
      }
      return;
    }
    const d = el.dataset;
    if (d.r !== undefined && (e.key === 'Tab' || (e.key === 'Enter' && !e.shiftKey))) {
      e.preventDefault();
      let [r, c] = [+d.r, +d.c!];
      const width = tile.rows![0].length;
      if (e.key === 'Enter') r += 1;
      else if (e.shiftKey) {
        c -= 1;
        if (c < 0) [r, c] = [r - 1, width - 1];
      } else {
        c += 1;
        if (c >= width) [r, c] = [r + 1, 0];
      }
      if (r < 0) return;
      saveField(el);
      const now = get(tile.id)!;
      if (r >= now.rows!.length) {
        now.rows!.push(now.rows![0].map(() => ''));
        changed(now);
      }
      const holder = reading === now.id ? at.page : tileEls.get(now.id)!;
      return field(holder.querySelector<HTMLElement>(`td[data-r="${r}"][data-c="${c}"]`), true);
    }
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      if (d.n !== undefined && el.innerText.trim()) {
        const column = +d.col!;
        stopTyping();
        return addCard(get(tile.id)!, column);
      }
      stopTyping();
    }
  }
  listen(root, 'input', (e: InputEvent) => {
    if (!live || e.target !== live) return;
    clearTimeout(typingTimer);
    typingTimer = window.setTimeout(keepTyping, 800);
    if (/^(insert(Text|Composition|Replacement|FromComposition)|delete)/.test(e.inputType ?? '')) setTimeout(() => { whileTyping(); grow(); });
    else grow();
  });
  listen(window, 'pagehide', keepTyping);
  listen(document, 'visibilitychange', () => { if (document.hidden) keepTyping(); });
  listen(root, 'focusout', (e: FocusEvent) => {
    const el = e.target as HTMLElement;
    if (el !== live) return;
    setTimeout(() => {
      if (mathsAt || asking || picking || live !== el || document.activeElement === el) return;
      if (isDoc(el)) saveDoc(el);
      else saveField(el);
    });
  });
  listen(document, 'paste', (e: ClipboardEvent) => {
    if (e.defaultPrevented || !forPage(e.target) || readOnly || !e.clipboardData) return;
    const data = e.clipboardData;
    if ((e.target as HTMLElement).tagName === 'INPUT') return;
    const el = live;
    if (!el) {
      if (!overlay()) {
        closeMenu();
        hint(null);
        pasteOnPage(data, e, underPointer());
      }
      return;
    }
    const tile = own(el)!;
    const text = data.getData('text/plain');
    if (data.files.length) {
      e.preventDefault();
      const joinTo = isDoc(el);
      const files = [...data.files];
      stopTyping();
      if (!joinTo) return void addFiles(files);
      return void (async () => {
        for (const file of files) {
          const added = await addFile(file, { caption: '' });
          if (added && get(tile.id) && get(added.id)) join(added, tile, 'b', 0);
        }
      })();
    }
    if (el.dataset.r !== undefined && /[\t\n]/.test(text.trim())) {
      e.preventDefault();
      const [r0, c0] = [+el.dataset.r, +el.dataset.c!];
      const rows = tile.rows!;
      live = null;
      el.blur();
      text.replace(/\r/g, '').replace(/\n$/, '').split('\n').forEach((line, y) => line.split('\t').forEach((value, x) => {
        while (rows.length <= r0 + y) rows.push(rows[0].map(() => ''));
        while (rows[0].length <= c0 + x) rows.forEach((row) => row.push(''));
        rows[r0 + y][c0 + x] = value.trim();
      }));
      return changed(tile);
    }
    if (!isDoc(el)) return;
    e.preventDefault();
    const html = data.getData('text/html');
    const own_ = /^https?:\/\/\S+$/.test(text.trim()) ? ownAddress(text.trim()) : null;
    const pasted = own_ ? pageAnchor(own_.id, getSelection()!.toString() || pageNames().find((one) => one.id === own_.id)?.name || 'A page', own_.tile)
      : /^(https?:\/\/)\S+$/.test(text.trim()) && !getSelection()!.isCollapsed
      ? null
      : clean(looksMarkdown(text) || !html ? fromMarkdown(text) : html);
    if (pasted === null) document.execCommand('createLink', false, text.trim());
    else document.execCommand('insertHTML', false, withMaths(pasted.replace(/^<div>((?:(?!<div>)[^])*)<\/div>$/, '$1')));
    grow();
    if (pasted && !own_ && /<(?!\/?div)/.test(pasted)) {
      const after = el.innerHTML;
      toast('Pasted', { label: 'Only the words', run: () => {
        if (live !== el || el.innerHTML !== after) return;
        document.execCommand('undo');
        document.execCommand('insertText', false, text);
        grow();
      } });
    }
  });
  for (const type of ['copy', 'cut']) {
    listen(document, type, (e: ClipboardEvent) => {
      if (!mine(e.target) || live || !selected.size || overlay() || (e.target as HTMLElement).tagName === 'INPUT') return;
      e.preventDefault();
      const list = [...selected].map((id) => get(id)!);
      copied = { text: groupsToMarkdown('', [list]).replace(/^# \n\n/, '').trim(), ours: JSON.stringify([...list, ...alongAreas()].map(written)) };
      e.clipboardData!.setData('text/plain', copied.text);
      e.clipboardData!.setData('application/x-undone', copied.ours);
      if (type === 'cut' && !readOnly) remove([...selected], alongAreas());
    });
  }

  /** To the note that lies that way: a joined one first. */
  function walk(tile: Tile, key: string) {
    const a = boxes.get(tile.id)!;
    const [dx, dy] = key === 'ArrowLeft' ? [-1, 0] : key === 'ArrowRight' ? [1, 0] : key === 'ArrowUp' ? [0, -1] : [0, 1];
    const near_ = new Set([...beside(tile), ...related(tile)]);
    let best: { tile: Tile; d: number } | null = null;
    for (const other of items) {
      if (other === tile) continue;
      const b = boxes.get(other.id)!;
      const [x, y] = [b.x + b.w / 2 - a.x - a.w / 2, b.y + b.h / 2 - a.y - a.h / 2];
      const ahead = x * dx + y * dy;
      const aside = Math.abs(x * dy) + Math.abs(y * dx);
      if (ahead <= 0 || aside > ahead * 2.5) continue;
      const d = (ahead + aside * 2) * (near_.has(other) ? 0.2 : 1);
      if (!best || d < best.d) best = { tile: other, d };
    }
    if (!best) return;
    selected = new Set([best.tile.id]);
    render();
    bringIn(best.tile);
  }

  /* ---------- mouse and touch ---------- */
  const fingers = new Map<number, [number, number]>();
  function follow(e: PointerEvent, move: (e: PointerEvent) => void, end: (e: PointerEvent) => void) {
    const id = e.pointerId;
    const stop = new AbortController();
    const signal = AbortSignal.any ? AbortSignal.any([stop.signal, off.signal]) : stop.signal;
    // Once a second finger joined in, the one that stays down drags nothing: it is far from where it began.
    const began = pinches;
    addEventListener('pointermove', (p) => {
      if (p.pointerId !== id || pinches !== began || held) return;
      // The button was let go where the page could not see it: it ends there, and nothing sticks to the pointer.
      if (p.pointerType === 'mouse' && p.isTrusted && !p.buttons) return void dispatchEvent(new PointerEvent('pointerup', p));
      move(p);
    }, { signal });
    for (const type of ['pointerup', 'pointercancel'] as const) {
      addEventListener(type, (p) => {
        if (p.pointerId !== id) return;
        stop.abort();
        clearTimeout(holdTimer);
        if (held) {
          held = false;
          return;
        }
        end(pinches === began ? p : new PointerEvent('pointercancel', p));
      }, { signal });
    }
  }
  /* The browser scrolls to the caret by itself. The page takes that over as its own movement, or it would sit beside where it thinks it is. */
  listen(root, 'scroll', (e: Event) => {
    const el = e.target as HTMLElement;
    const [x, y] = [el.scrollLeft, el.scrollTop];
    if ((!x && !y) || el.closest('.ut-over') || !(el === root || el === at.stage || el.matches('.ut-tile, .ut-tile .ut-doc'))) return;
    el.scrollLeft = 0;
    el.scrollTop = 0;
    if (el !== root && el !== at.stage) return;
    view = { ...view, x: view.x - x, y: view.y - y };
    showView();
    // The line that is written stands clear of the bar at the bottom.
    const line = live && y > 0 ? getSelection()?.getRangeAt?.(0).getBoundingClientRect?.() : null;
    const under = line?.height ? inPage(line).y + line.height + 92 - H() : 0;
    if (under > 0) {
      view = { ...view, y: view.y - under };
      showView();
    }
    keepView();
  }, { capture: true });
  /* Zooming is always of the page. The browser's own would make the whole site large, and it takes over as soon as the pointer is on a bar. */
  const fills = () => { const b = root.getBoundingClientRect(); return b.width * b.height > innerWidth * innerHeight * 0.4 && root.checkVisibility?.() !== false; };
  const still_ = () => Boolean(overlay() || document.querySelector('dialog[open], [aria-modal="true"]'));
  const zoomHere = (e: { clientX: number; clientY: number; target: EventTarget | null }, by: number) => {
    closeMenu();
    stopCoast();
    cancelAnimationFrame(moving);
    zoomAt(...(at.stage.contains(e.target as Node) ? local(e) : [W() / 2, H() / 2] as const), by);
  };
  listen(window, 'wheel', (e: WheelEvent) => {
    if (!(e.ctrlKey || e.metaKey) || !fills()) return;
    e.preventDefault();
    e.stopPropagation();
    if (!still_()) zoomHere(e, Math.exp(-e.deltaY * 0.0022 * (Math.abs(e.deltaY) < 40 ? 4 : 1)));
  }, { passive: false, capture: true });
  listen(window, 'keydown', (e: KeyboardEvent) => {
    if (!(e.ctrlKey || e.metaKey) || e.altKey || !fills()) return;
    const by = e.key === '+' || e.key === '=' || e.code === 'NumpadAdd' ? 1.3 : e.key === '-' || e.key === '_' || e.code === 'NumpadSubtract' ? 1 / 1.3 : e.key === '0' || e.code === 'Numpad0' ? 1 / view.z : 0;
    if (!by) return;
    // Real size also passes on to the browser, so that a site that was made large by accident is itself again.
    if (by !== 1 / view.z || !/0$/.test(e.code || e.key)) e.preventDefault();
    e.stopPropagation();
    if (!still_()) zoomAt(W() / 2, H() / 2, by);
  }, { capture: true });
  // Safari has its own events for two fingers on a trackpad.
  let gesture = 1;
  listen(window, 'gesturestart', (e: Event) => { if (fills()) { e.preventDefault(); gesture = 1; } }, { passive: false });
  listen(window, 'gesturechange', (e: Event) => {
    if (coarse || !fills()) return;
    e.preventDefault();
    const { scale } = e as Event & { scale: number };
    if (!still_()) zoomHere(e as unknown as MouseEvent, scale / gesture);
    gesture = scale;
  }, { passive: false });
  for (const el of [at.stage, at.map]) listen(el, 'wheel', (e: WheelEvent) => {
    e.preventDefault();
    closeMenu();
    stopCoast();
    cancelAnimationFrame(moving);
    if (e.ctrlKey || e.metaKey) return zoomAt(...(el === at.map ? [W() / 2, H() / 2] as const : local(e)), Math.exp(-e.deltaY * 0.0022 * (Math.abs(e.deltaY) < 40 ? 4 : 1)));
    const side = e.shiftKey && !e.deltaX;
    view.x -= side ? e.deltaY : e.deltaX;
    view.y -= side ? 0 : e.deltaY;
    showView();
    keepView();
  }, { passive: false });
  listen(root, 'pointermove', (e: PointerEvent) => {
    mouse = local(e);
    if (e.pointerType === 'touch') {
      if (Math.hypot(e.clientX - holdFrom[0], e.clientY - holdFrom[1]) > 8) clearTimeout(holdTimer);
      return;
    }
    if (at.seam.contains(e.target as Node)) return clearTimeout(hintTimer);
    const line = (e.target as Element).closest?.<SVGElement>('[data-link]');
    if (!at.snip.contains(e.target as Node)) at.snip.style.display = 'none';
    if (line && !e.buttons && !readOnly && !arrows.drawing() && line.dataset.link !== pickedLink) {
      const found = pickedLine(line.dataset.link!);
      const [x, y] = found?.link ? toScreen(...found.mid) : [-999, -999];
      if (Math.hypot(mouse[0] - x, mouse[1] - y) < 34) {
        at.snip.dataset.key = line.dataset.link;
        Object.assign(at.snip.style, { display: 'flex', left: `${x}px`, top: `${y}px` });
      }
      return aim(null);
    }
    if (e.buttons) hint(null);
    else {
      aim(hintAt(e, false, true));
      showGrips(e);
      const one = only();
      const rim = one && !unstuck && ((e.target as Element).closest?.('.ut-tile') === tileEls.get(one.id) || at.size.contains(e.target as Node) || at.sizel.contains(e.target as Node)) && onRim(e, one) ? tileEls.get(one.id)! : null;
      if (rim !== at.world.querySelector('.ut-tile.rim')) {
        at.world.querySelectorAll('.ut-tile.rim').forEach((el) => { el.classList.remove('rim'); el.removeAttribute('title'); });
        rim?.classList.add('rim');
        rim?.setAttribute('title', 'Double-click the edge to pull this out');
      }
    }
  }, { passive: true });
  listen(root, 'pointerleave', () => aim(null));
  let pressedOn: Hint | null = null;
  /** A finger held still opens the menu of that place. */
  let holdTimer = 0;
  let holdFrom = [0, 0];
  let held = false;
  function hold(e: PointerEvent) {
    if (e.pointerType !== 'touch' || readOnly || testing || covering || cropping) return;
    held = false;
    holdFrom = [e.clientX, e.clientY];
    clearTimeout(holdTimer);
    holdTimer = window.setTimeout(() => {
      if (fingers.size !== 1) return;
      held = true;
      placeMenu(e, true);
    }, 480);
  }
  listen(root, 'pointerdown', (e: PointerEvent) => {
    const t = e.target as Element;
    stopCoast();
    cancelAnimationFrame(moving);
    const hadMenu = menuItems.length > 0;
    if (!t.closest('.ut-menu,.ut-style-pop,[aria-expanded]')) closeMenu();
    pressedOn = live || hadMenu ? null : hinted;
    if (!at.seam.contains(t)) hint(null);
    joinNext = null;
    if (live?.contains(t)) {
      const box = live.closest<HTMLElement>('.ut-tile');
      if (box && e.button === 0 && pressRim(e, own(live)!)) {
        e.preventDefault();
        return dragTile(e, box, true);
      }
      const maths = t.closest<HTMLElement>('.ut-math');
      if (mathsAt) closeMaths();
      if (maths && isDoc(live)) {
        e.preventDefault();
        return openMaths(maths);
      }
      return void tick(e);
    }
    const over = t.closest('.ut-over');
    if (!over && e.pointerType !== 'touch' && (e.button === 2 || (MAC && e.button === 0 && e.ctrlKey)) && t.closest('.ut-stage, .ut-size, .ut-seam')) return rightDrag(e);
    if (e.button === 1 && !over) {
      e.preventDefault();
      return pan(e);
    }
    if (e.button !== 0) return;
    if (t.closest('.ut-style-pop')) return;
    const card = t.closest<HTMLElement>('.ut-card');
    if (card && !readOnly) return dragCard(e, card);
    if (over) {
      if (tick(e)) return;
      const el = t.closest<HTMLElement>('.ut-page .ut-fld');
      if (el && !readOnly) {
        e.preventDefault();
        stopTyping();
        if (el.isConnected) field(el);
      }
      return;
    }
    if (!t.closest('.ut-stage')) return;
    fingers.set(e.pointerId, local(e));
    clearTimeout(holdTimer);
    if (fingers.size === 2) return pinch();
    const line = t.closest<SVGElement>('[data-link]');
    if (linking) {
      const other = get(t.closest<HTMLElement>('.ut-tile')?.dataset.id ?? '');
      const from = linking;
      e.preventDefault();
      fingers.delete(e.pointerId);
      stopLinking();
      if (other) from.forEach((one) => { if (get(one.id)) addLink_(get(one.id)!, other); });
      return;
    }
    if (line && !drawing && !readOnly && !arrows.drawing()) {
      const key = line.dataset.link!;
      stopTyping();
      hold(e);
      if (key.startsWith('@') && !space) return arrows.press(e, key.slice(1), () => {
        selected.clear();
        areas.choose(null);
        pickedLink = key;
        render();
      });
      return pan(e, () => {
        selected.clear();
        pickedLink = key;
        render();
      }, boxes_(e));
    }
    if (arrows.drawing() && !space) {
      e.preventDefault();
      return arrows.make(e);
    }
    pickedLink = null;
    if (space) {
      space.used = true;
      return pan(e);
    }
    if (drawing) return stroke(e);
    if (areas.framing()) return areas.frame(e);
    if (covering || cropping) return dragCover(e);
    if (t.closest('button, input')) return;
    const box_ = t.closest<HTMLElement>('.ut-tile');
    if (unstuck && box_?.dataset.id !== unstuck) stick();
    if (box_ && !readOnly && pressRim(e, get(box_.dataset.id!)!)) return dragTile(e, box_, true);
    const border = borderAt(e);
    if (border && !readOnly) return dragBorder(e, border);
    hold(e);
    const el = t.closest<HTMLElement>('.ut-tile');
    if (el && !readOnly) dragTile(e, el);
    else if (!areas.chosen() && e.pointerType !== 'touch' && !e.shiftKey && !e.ctrlKey && !e.metaKey && inPack(e)) {
      const one = [...selected].map((id) => get(id)!).find((i) => !group(i).some((k) => k.lock));
      if (one) dragTile(e, tileEls.get(one.id)!, false, undefined, undefined, tapper(e));
      else pan(e, undefined, true);
    } else if (several || !areas.press(e, tapper(e))) pan(e, undefined, boxes_(e));
  });
  listen(window, 'blur', () => {
    space = null;
    at.stage.classList.remove('hand');
    fingers.clear();
  });
  for (const type of ['pointerup', 'pointercancel']) listen(window, type, (e: PointerEvent) => fingers.delete(e.pointerId));
  let pinches = 0;
  function pinch() {
    pinches += 1;
    const now = () => {
      const [a, b] = [...fingers.values()];
      return { d: Math.hypot(a[0] - b[0], a[1] - b[1]), x: (a[0] + b[0]) / 2, y: (a[1] + b[1]) / 2 };
    };
    let before = now();
    const stop = new AbortController();
    addEventListener('pointermove', (e) => {
      if (!fingers.has(e.pointerId)) return;
      fingers.set(e.pointerId, local(e));
      if (fingers.size < 2) return;
      const next = now();
      view.x += next.x - before.x;
      view.y += next.y - before.y;
      zoomAt(next.x, next.y, next.d / before.d);
      before = next;
    }, { signal: stop.signal });
    for (const type of ['pointerup', 'pointercancel']) addEventListener(type, () => stop.abort(), { signal: stop.signal });
  }
  /** A press on nothing but the page, or on an area: it lets go of what was chosen, or adds a note beside the edge it was on. */
  function tapper(e: PointerEvent): (p: PointerEvent) => void {
    const ready = !e.shiftKey && !several && e.button === 0 && pressedOn && 'to' in pressedOn ? pressedOn : null;
    const writing = Boolean(live);
    const area = readOnly || writing || testing || covering || cropping ? undefined : areas.at(e.target);
    return (p) => {
      if (several) stopPicking();
      const wrote = live && own(live);
      stopTyping();
      selected.clear();
      areas.choose(area && !ready ? area.id : null);
      // A long note folds up again after writing. When that leaves nothing to see, its place comes back into view.
      if (wrote && get(wrote.id) && lost()) bringIn(wrote);
      if (p.pointerType !== 'touch') {
        if (ready && get(ready.to.id)) newText('', { spot: ready });
        return;
      }
      // A finger has no hover: the first tap shows what would happen, the second does it.
      const here = writing ? null : hintAt(p, true);
      const [x, y] = toWorld(...local(p));
      if (ready && get(ready.to.id) && ((here && 'to' in here && here.to === ready.to) || overlaps(ready.box, { x, y, w: 1, h: 1 }))) newText('', { spot: ready });
      else hint(here);
    };
  }
  function startPicking() {
    several = true;
    dock();
    toast('Tap notes, or drag around them');
  }
  function stopPicking() {
    several = false;
    dock();
  }
  /** A mouse draws a box around what it selects. A finger moves the page, and so does everybody who only reads. */
  const boxes_ = (e: PointerEvent) => !readOnly && !testing && !covering && !cropping && e.button === 0 && (several || e.shiftKey || e.pointerType !== 'touch');
  /** The browser's own menu comes at the press on a Mac and after letting go on Windows. Ours waits to see whether the page is moved. */
  let right: 'down' | 'done' | null = null;
  listen(window, 'contextmenu', (e: Event) => {
    if (!right) return;
    e.preventDefault();
    e.stopPropagation();
    if (right === 'done') right = null;
  }, { capture: true });
  function rightDrag(e: PointerEvent) {
    right = 'down';
    pan(e, () => {
      if (menuHere(e.target as Element)) placeMenu(e);
      else if (!MAC) right = null; // Nothing of ours here, so the browser's may open.
    });
    addEventListener('pointerup', () => {
      if (right) right = 'done';
      setTimeout(() => { right = null; }, 250);
    }, { once: true, signal: off.signal });
  }
  /** Drag the page to move it, or a box over what is to be selected. */
  function pan(e: PointerEvent, pressed_?: () => void, boxed = false) {
    const tap = tapper(e);
    const a = local(e);
    const from = { ...view };
    const corner = toWorld(...a);
    const before = new Set(selected);
    const adds = e.shiftKey || e.ctrlKey || e.metaKey || several;
    let inBox: string[] = [];
    let ended = false;
    const speed = pace();
    let moved = false;
    const drawBox = (b: [number, number]) => {
      const to = toWorld(...b);
      const box: Box = { x: Math.min(corner[0], to[0]), y: Math.min(corner[1], to[1]), w: Math.abs(to[0] - corner[0]), h: Math.abs(to[1] - corner[1]) };
      const [x, y] = toScreen(box.x, box.y);
      at.ink.innerHTML = `<rect x="${x}" y="${y}" width="${box.w * view.z}" height="${box.h * view.z}" fill="${INK}1c" stroke="${INK}" stroke-width="1.5" rx="6"/>`;
      selected = new Set([...(adds ? before : []), ...items.filter((i) => overlaps(boxes.get(i.id)!, box)).map((i) => i.id)]);
      inBox = beyond().filter((i) => { const o = boxOf(i)!; return o.x >= box.x && o.y >= box.y && o.x + o.w <= box.x + box.w && o.y + o.h <= box.y + box.h; }).map((i) => i.id);
      tileEls.forEach((el, id) => el.classList.toggle('sel', selected.has(id)));
    };
    const endBox = () => {
      ended = true;
      undoDrag = null;
      pushEdge(null);
      at.ink.innerHTML = '';
      showView();
      keepView();
    };
    follow(e, (p) => {
      const b = local(p);
      speed.add(...b);
      const [dx, dy] = [b[0] - a[0], b[1] - a[1]];
      if (ended) return;
      if (!moved && Math.hypot(dx, dy) > 4) {
        moved = true;
        if (boxed) {
          stopTyping();
          areas.choose(null);
          pickedLink = null;
          at.bar.style.display = 'none';
          at.pack.style.display = 'none';
          hideHandles();
          undoDrag = () => {
            endBox();
            selected = before;
            render();
          };
        }
      }
      if (!moved) return;
      if (boxed) {
        drawBox(b);
        pushEdge(b, () => drawBox(b));
        return;
      }
      at.stage.classList.add('pan');
      view.x = from.x + dx;
      view.y = from.y + dy;
      showView();
    }, (p) => {
      at.stage.classList.remove('pan');
      if (ended) return;
      if (moved && boxed) {
        endBox();
        taken = selected.size && inBox.length ? { ids: inBox, of: pickedNow() } : null;
        render();
        if (!selected.size && inBox.length) {
          const arrow = arrows.find(inBox[0]);
          if (arrow) { pickedLink = `@${arrow.id}`; render(); } else areas.choose(inBox[0]);
        }
        else if (!selected.size && !several) hintOnce('rightpan', 'Drag with the right button to move the page');
        return;
      }
      keepView();
      // Let go while it moves, and the page slides on.
      if (moved && p.type === 'pointerup' && fingers.size < 2) stopCoast = coast(speed.now(), (dx, dy) => { view.x += dx; view.y += dy; showView(); }, keepView);
      if (moved) return bar();
      if (p.type === 'pointercancel') return;
      if (pressed_) return pressed_();
      tap(p);
    });
  }
  /** A press on the box of a task ticks it. */
  function tick(e: PointerEvent): boolean {
    const box_ = (e.target as Element).closest<HTMLElement>('td.tk');
    if (box_ && !readOnly && box_ !== live) {
      const tile = own(box_)!;
      const row = tile.rows![+box_.dataset.r!];
      row[+box_.dataset.c!] = row[+box_.dataset.c!].trim() ? '' : 'x';
      stopTyping();
      changed(tile);
      return true;
    }
    const heading = (e.target as Element).closest<HTMLElement>('.ut-doc > :is(h1, h2, h3)');
    if (heading && !readOnly && !live?.contains(heading)) {
      const box = heading.getBoundingClientRect();
      if (box.right - e.clientX > 34 * (heading.closest('.ut-tile') ? view.z : 1)) return false;
      e.preventDefault();
      heading.classList.toggle('shut');
      const doc = heading.closest<HTMLElement>('.ut-doc')!;
      const tile = own(doc)!;
      tile.html = clean(doc.innerHTML);
      changed(tile);
      return true;
    }
    const li = (e.target as Element).closest<HTMLElement>('.tasks li');
    if (!li || readOnly) return false;
    const scale = li.closest('.ut-tile') ? view.z : 1;
    if (e.clientX - li.getBoundingClientRect().left > 30 * scale) return false;
    e.preventDefault();
    const ticked = li.classList.toggle('done');
    const doc = li.closest<HTMLElement>('.ut-doc')!;
    const tile = own(doc)!;
    const n = [...doc.querySelectorAll('li')].indexOf(li as HTMLLIElement);
    const all = [...li.parentElement!.children];
    const finished = ticked && all.length > 2 && all.every((one) => one.classList.contains('done'));
    comeBack(li);
    if (doc !== live) {
      tile.html = clean(doc.innerHTML);
      changed(tile);
    }
    if (ticked) {
      // The note is drawn again, so the line is looked up.
      const now = doc.isConnected ? doc : tileEls.get(tile.id)?.querySelector('.ut-doc');
      const line = now?.querySelectorAll('li')[n];
      line?.classList.add('ticked');
      setTimeout(() => line?.classList.remove('ticked'), 320);
      if (line && finished) {
        const box = line.getBoundingClientRect();
        sparks(box.left + 12 * scale, box.top + 12 * scale, HUES[tile.hue]);
      }
    }
    return true;
  }
  /** Puts another day in a line of a list, where its day stands. */
  function redate(li: Element, raw: string, words_: string): boolean {
    const walker = document.createTreeWalker(li, NodeFilter.SHOW_TEXT);
    while (walker.nextNode()) {
      const text = walker.currentNode as Text;
      if (!text.data.includes(raw)) continue;
      text.data = text.data.replace(raw, words_);
      return true;
    }
    return false;
  }
  /** A task that repeats is never done: it goes to its next day. */
  function comeBack(li: Element) {
    const due = li.classList.contains('done') ? dueIn(li.textContent!) : null;
    const date = due?.repeat ? nextDay(due.repeat, due.date) : null;
    if (!due || !date || !redate(li, due.raw, stamp({ ...due, date }))) return;
    li.classList.remove('done');
    toast(`Done. Next on ${date.toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' })}`);
  }
  const timerItem = (text: string): MenuItem[] => {
    if (!options.focusOn || !text.trim()) return [];
    const due = dueIn(text);
    return [{ icon: 'play', label: 'Start a timer', hint: due?.minutes ? lengthLabel(due.minutes) : undefined, run: () => options.focusOn!(due ? bareTask(text, due.raw) : text.trim(), due?.minutes ?? null) }];
  };
  /** The day and the timer of one line in a list. */
  function taskMenu(li: HTMLElement): Menu {
    const doc = li.closest<HTMLElement>('.ut-doc')!;
    const tile = own(doc)!;
    const words_ = li.textContent!.trim();
    const due = dueIn(words_);
    const keep = () => { tile.html = clean(doc.innerHTML); changed(tile); };
    const put = (day_: string) => {
      const next = day_ && due ? stamp({ ...due, date: dueIn(day_)!.date }) : day_;
      if (due) redate(li, due.raw, next);
      else (li.querySelector('ul, ol') ? li.firstChild! : li.lastChild!).after(` ${next}`);
      keep();
    };
    const again = (repeat: string | undefined) => {
      const date = due?.date ?? new Date();
      const next = stamp({ date, time: due?.time ?? null, minutes: due?.minutes ?? null, repeat });
      if (due) redate(li, due.raw, next);
      else li.append(` ${next}`);
      keep();
    };
    return [
      ...timerItem(words_),
      { icon: 'day', label: due ? 'Another day' : 'Give it a day', run: () => undefined, more: () => [...(due ? [{ icon: 'minus' as const, label: 'No day', run: () => put('') }] : []), ...dayMenu(put).slice(0, -1)] },
      { icon: 'turn', label: 'Repeat', run: () => undefined, more: () => [
        ...(due?.repeat ? [{ icon: 'minus' as const, label: 'Only once', run: () => again(undefined) }] : []),
        ...['every day', 'every weekday', 'every week', 'every 2 weeks', 'every month'].map((repeat): MenuItem => ({ icon: 'turn', label: repeat.replace('every', 'Every'), run: () => again(repeat) })),
      ] },
      { icon: 'more', label: 'This note', run: () => undefined, more: () => noteMenu(tile) },
      '-', { icon: 'bin', label: 'Delete this task', danger: true, run: () => { li.remove(); keep(); toast('Task deleted', true); } },
    ];
  }
  /** A copy of these, exactly where they are. The originals keep their joins to each other. */
  function copyInPlace(list: Tile[]) {
    const ids = new Map(list.map((i) => [i.id, uid()]));
    // What is dragged is let go of by its shape; the copy takes its place there.
    for (const one of list) {
      const { x, y } = boxes.get(one.id)!;
      const copy: Tile = { ...structuredClone(one), id: ids.get(one.id)!, x, y, at: clock() };
      delete copy.sr;
      delete copy.links;
      if (copy.p && ids.has(copy.p.id)) copy.p.id = ids.get(copy.p.id)!;
      else if (one.p) {
        one.p = null;
        [one.x, one.y] = [x, y];
      }
      kids(one.id).filter((i) => !ids.has(i.id)).forEach((i) => { i.p!.id = copy.id; });
      items.push(copy);
    }
    render();
    list.forEach((i) => tileEls.get(i.id)?.classList.add('drag'));
  }
  /** Near the edge of the screen, the page comes along. */
  let pushing = 0;
  function pushEdge(b: [number, number] | null, moved?: (dx: number, dy: number) => void) {
    cancelAnimationFrame(pushing);
    if (!b || !moved) return;
    const speed = (at_: number, size: number) => (at_ < 36 ? (36 - at_) / 3 : at_ > size - 36 ? (size - 36 - at_) / 3 : 0);
    const [dx, dy] = [speed(b[0], W()), speed(b[1], H())];
    if (!dx && !dy) return;
    const step = () => {
      view.x += dx;
      view.y += dy;
      moved(dx, dy);
      at.world.style.transform = `translate(${view.x}px,${view.y}px) scale(${view.z})`;
      pushing = requestAnimationFrame(step);
    };
    pushing = requestAnimationFrame(step);
  }
  /** Lines up with a neighbour when it is nearly so, and shows the line. */
  function guides(own_: ReadonlySet<string> | null, tops: Tile[]) {
    at.ink.innerHTML = '';
    if (!own_) return;
    layout();
    const b = around([...own_].map((id) => get(id)!));
    const reach = 6 / view.z;
    const seen = items.filter((i) => !own_.has(i.id)).map((i) => boxes.get(i.id)!).filter((o) => Math.abs(o.x - b.x) < 1600 && Math.abs(o.y - b.y) < 1200);
    const best = (mine_: number[], theirs: (o: Box) => number[]) => {
      let found: { by: number; line: number; o: Box } | null = null;
      for (const o of seen) for (const line of theirs(o)) for (const m of mine_) if (Math.abs(line - m) < Math.min(reach, Math.abs(found?.by ?? 1e9))) found = { by: line - m, line, o };
      return found as { by: number; line: number; o: Box } | null;
    };
    const across = best([b.x, b.x + b.w], (o) => [o.x, o.x + o.w]);
    const down = best([b.y, b.y + b.h], (o) => [o.y, o.y + o.h]);
    for (const top of tops) {
      top.x += across?.by ?? 0;
      top.y += down?.by ?? 0;
    }
    const lines: number[][] = [];
    if (across) lines.push([across.line, Math.min(b.y, across.o.y), across.line, Math.max(b.y + b.h, across.o.y + across.o.h)]);
    if (down) lines.push([Math.min(b.x, down.o.x), down.line, Math.max(b.x + b.w, down.o.x + down.o.w), down.line]);
    at.ink.innerHTML = lines.map(([x1, y1, x2, y2]) => { const [p, q] = [toScreen(x1, y1), toScreen(x2, y2)]; return `<path d="M${p[0]} ${p[1]}L${q[0]} ${q[1]}" stroke="${INK}" stroke-width="1" opacity="0.55"/>`; }).join('');
  }
  const columnAt = (e: PointerEvent, not: ReadonlySet<string>) =>
    document.elementsFromPoint(e.clientX, e.clientY).map((el) => el.closest<HTMLElement>('.ut-col')).find((el) => el && root.contains(el) && !not.has(el.closest<HTMLElement>('[data-id]')!.dataset.id!)) ?? null;
  const markColumn = (el: HTMLElement | null) => {
    root.querySelectorAll('.ut-col.over').forEach((col) => col.classList.remove('over'));
    el?.classList.add('over');
  };
  /** It was not dragged away after all. */
  function stick() {
    unstuck = null;
    render();
  }
  /** Two joined notes open up a little for what would go between them. */
  let parted: Tile[] = [];
  function part(two: [Tile, Tile] | null) {
    if (two?.[0] === parted[0] && two?.[1] === parted[1]) return;
    for (const one of parted) {
      const el = tileEls.get(one.id);
      if (el) el.style.translate = '';
    }
    parted = two ?? [];
    if (!two) return;
    const level = touching(two[0], two[1])?.s === 'r';
    two.forEach((one, n) => { tileEls.get(one.id)!.style.translate = level ? `${n ? 7 : -7}px 0` : `0 ${n ? 7 : -7}px`; });
  }
  /** Where something thrown comes to rest: a little further on, or just before what is in its way. */
  function throwOn(list: Tile[], own_: ReadonlySet<string>, [vx, vy]: [number, number]): { dx: number; dy: number; hit: Tile | null; s: Side } | null {
    const speed = Math.hypot(vx, vy);
    if (speed < 0.6 || still() || !list.length) return null;
    const far_ = Math.min(260, speed * 130) / view.z;
    const [ux, uy] = [vx / speed, vy / speed];
    const mine = [...own_].map((id) => boxes.get(id)!);
    const others_ = items.filter((i) => !own_.has(i.id));
    // It never leaves the screen, unless it was held at the edge already.
    const b = around([...own_].map((id) => get(id)!));
    const [[x0, y0], [x1, y1]] = [toWorld(16, 60), toWorld(W() - 16, H() - 76)];
    const within = (by: number) => (ux > 0 ? b.x + b.w + ux * by < x1 : b.x + ux * by > x0) && (uy > 0 ? b.y + b.h + uy * by < y1 : b.y + uy * by > y0);
    const at_ = (by: number) => others_.find((i) => mine.some((b) => overlaps({ ...b, x: b.x + ux * by, y: b.y + uy * by }, boxes.get(i.id)!, 16)));
    const s: Side = Math.abs(vx) > Math.abs(vy) ? (vx > 0 ? 'l' : 'r') : vy > 0 ? 't' : 'b';
    let by = 0;
    // What it was let go on top of is no obstacle.
    const under = at_(0);
    while (by < far_) {
      const hit = at_(by + 8);
      if (!within(by + 8)) break;
      if (hit && hit !== under) return { dx: ux * by, dy: uy * by, hit, s };
      by += 8;
    }
    return by ? { dx: ux * by, dy: uy * by, hit: null, s } : null;
  }
  /** The seam under the pointer can be pulled: the smaller note slides along the other one. */
  listen(at.seam, 'pointerdown', (e: PointerEvent) => {
    if (e.button || readOnly || !hinted || !('cut' in hinted)) return;
    const [tile, other] = lighter(hinted.cut);
    if (group(tile).some((i) => i.lock)) return;
    let begun = false;
    const a = local(e);
    const stop = new AbortController();
    const signal = stop.signal;
    addEventListener('pointermove', (p) => {
      if (begun || p.pointerId !== e.pointerId || Math.hypot(local(p)[0] - a[0], local(p)[1] - a[1]) < 5) return;
      begun = true;
      stop.abort();
      hint(null);
      selected = new Set([tile.id]);
      dragTile(e, tileEls.get(tile.id)!, false, undefined, other);
    }, { signal });
    for (const type of ['pointerup', 'pointercancel']) addEventListener(type, () => stop.abort(), { signal });
  });
  /** Things in the bar can be pressed, or dragged out to where they should be. */
  let carried = 0;
  listen(at.dock, 'pointerdown', (e: PointerEvent) => {
    const button = (e.target as Element).closest<HTMLElement>('[data-new]');
    const kind = button?.dataset.new ?? '';
    if (e.button || readOnly || !['text', 'tasks', 'board', 'table'].includes(kind)) return;
    const a = local(e);
    let out = false;
    follow(e, (p) => {
      const b = local(p);
      if (out || Math.hypot(b[0] - a[0], b[1] - a[1]) < 12 || b[1] > inPage(at.dock.getBoundingClientRect()).y) return;
      out = true;
      stopTyping();
      const shape = kind === 'board' ? { k: 'board' as const, title: '', cols: [{ n: 'To do', cards: [] }, { n: 'Doing', cards: [] }, { n: 'Done', cards: [] }] }
        : kind === 'table' ? { k: 'table' as const, title: '', rows: blankTable() }
          : { k: 'text' as const, html: kind === 'tasks' ? '<ul class="tasks"><li><br></li></ul>' : '<div><br></div>', w: 300 };
      const [x, y] = toWorld(...b);
      const tile = make(shape, { at: [x, y] });
      cancelAnimationFrame(moving);
      const box = boxes.get(tile.id)!;
      [tile.x, tile.y] = [x - Math.min(150, box.w / 2), y - 24];
      layout();
      const drop = () => {
        items = items.filter((i) => i !== tile);
        selected.clear();
        commit();
      };
      const put = () => {
        carried = Date.now();
        if (get(tile.id)) start(tile);
      };
      // A step of its own at once, so that it is in the hand before the pointer moves on.
      dragTile({ pointerId: p.pointerId, clientX: p.clientX, clientY: p.clientY - 6, target: tileEls.get(tile.id)!, altKey: false, shiftKey: false }, tileEls.get(tile.id)!, false, { put, drop });
    }, () => { if (out) carried = Date.now(); });
  });
  /** Puts everything back where it was before this drag. */
  let undoDrag: (() => void) | null = null;
  function overBin(e: { clientX: number; clientY: number }): boolean {
    const box = at.bin.getBoundingClientRect();
    return box.width > 0 && e.clientX > box.left - 12 && e.clientX < box.right + 12 && e.clientY > box.top - 12 && e.clientY < box.bottom + 24;
  }
  /** Held things have weight: they swing, click against others before they are let go, and can be thrown. `fresh` is a new one, taken from the bar. */
  type Held = Pick<PointerEvent, 'pointerId' | 'clientX' | 'clientY' | 'target' | 'altKey' | 'shiftKey'>;
  function dragTile(e: Held, el: HTMLElement, justUnstuck = false, fresh?: { put: () => void; drop: () => void }, along?: Tile, tap?: (p: PointerEvent) => void) {
    const id = el.dataset.id!;
    /** Areas that go along with what was selected together with them. */
    let lot: { tile: Tile; x: number; y: number }[] = [];
    /** Stuck still: it slides along the other one until it is pulled far enough away. */
    let rail: { to: Tile; s: Side; o: number; from: Box } | null = null;
    const a = local(e);
    const wasOnly = selected.has(id) && selected.size === 1;
    const pressed = (e.target as Element).closest<HTMLElement>('.ut-fld');
    const pressedAt = pressed && { ...pressed.dataset };
    let tops: { tile: Tile; x: number; y: number }[] | null = null;
    let own_ = new Set<string>();
    let near: ReturnType<typeof nearest> = null;
    let column: HTMLElement | null = null;
    let slot: [Tile, Tile] | null = null;
    let binned = false;
    let tug: Tile[] | null = null;
    const speed = pace();
    const swing = hang();
    const shake = shaken();
    let [swinging, rest, size, held_, started] = [0, 0, 1, a, 0];
    /** Swings until it hangs still. */
    const sway = () => {
      const { angle, rest: quiet } = swing.step();
      const box = own_.size ? around([...own_].flatMap((one) => get(one) ?? [])) : null;
      if (box) lean(own_, toWorld(...held_), angle * Math.min(1, 320 / Math.max(box.w, box.h)) * (near ? 0 : 1), size);
      swinging = quiet ? 0 : requestAnimationFrame(sway);
    };
    const letGo = () => {
      cancelAnimationFrame(swinging);
      clearTimeout(rest);
      lean(own_, [0, 0], 0);
      swinging = 0;
      root.classList.remove('binning');
      at.bin.classList.remove('over');
      areas.hover(null);
      part(null);
      const own__ = tileEls.get(id);
      if (own__) own__.style.translate = '';
    };
    const step = (p: PointerEvent) => {
      const b = local(p);
      if (!tops) {
        if (Math.hypot(b[0] - a[0], b[1] - a[1]) < 5) return;
        stopTyping();
        const tile = get(id);
        if (!tile) return;
        if (!selected.has(id)) selected = new Set([id]);
        if (group(tile).some((i) => i.lock)) {
          tops = [];
          tug = group(tile);
          return;
        }
        const was_ = items.map((i) => ({ i, x: i.x, y: i.y, p: i.p && { ...i.p } }));
        lot = e.altKey ? [] : alongAreas().filter((i) => !i.lock).map((i) => ({ tile: i, x: i.x, y: i.y }));
        undoDrag = () => {
          flow(() => {
            letGo();
            items = was_.filter(({ i }) => !fresh || i.id !== id).map(({ i, ...rest_ }) => Object.assign(i, rest_));
            for (const { tile: one, x, y } of lot) [one.x, one.y] = [x, y];
            tops = [];
            rail = null;
          unstuck = null;
          pushEdge(null);
          edge(null);
          markColumn(null);
          at.ink.innerHTML = '';
          own_ = new Set();
            render();
          });
        };
        if (unstuck === id) {
          if (tile.p) lastCut = { id, to: tile.p.id, s: tile.p.s, o: tile.p.o };
          pull(tile);
          ease();
        } else if (e.altKey) {
          // The copies stay behind, so the ones under the pointer can go.
          const stay = [...selected].map((one) => get(one)!);
          const was = selected;
          copyInPlace(stay);
          selected = was;
        }
        if (!fresh && !e.altKey && unstuck !== id && (along || (chosen === id && selected.size === 1))) {
          const found = railFor(tile, along);
          if (found) rail = { ...found, from: { ...boxes.get(id)! } };
        }
        chosen = null;
        // What is locked stays, whoever else is dragged.
        tops = [...new Set([...selected].map((one) => rootOf(get(one)!)))].filter((top) => !group(top).some((i) => i.lock)).map((top) => ({ tile: top, x: top.x, y: top.y }));
        own_ = new Set(tops.flatMap(({ tile: top }) => group(top).map((i) => i.id)));
        own_.forEach((one) => tileEls.get(one)!.classList.add('drag'));
        at.bar.style.display = 'none';
        if (!rail) root.classList.add('binning');
        started = Date.now();
      }
      const tile = get(id);
      if (rail && tile) {
        const level = rail.s === 'r' || rail.s === 'l';
        const [dx, dy] = [b[0] - a[0], b[1] - a[1]];
        const [A, B] = [boxes.get(rail.to.id)!, boxes.get(id)!];
        const [long, short] = level ? [A.h, B.h] : [A.w, B.w];
        const wanted = rail.o + (level ? dy : dx) / view.z;
        const held = Math.max(24 - short, Math.min(wanted, long - 24));
        const away = Math.abs(level ? dx : dy);
        const past = Math.abs(wanted - held) * view.z;
        if (Math.max(away, past) < (tile.k === 'image' ? 34 : 48)) {
          tile.p = { ...tile.p!, o: ends(held, long, short) }; // A new one: history holds on to the last.
          layout();
          hideHandles();
          const give = (by: number) => Math.sign(by) * 10 * (1 - Math.exp(-Math.abs(by) / 30)) / view.z;
          tileEls.get(id)!.style.translate = level ? `${give(dx)}px 0` : `0 ${give(dy)}px`;
          edge({ ...rail, d: 0 });
          return;
        }
        // Pulled away: from here on it is a note of its own in the hand.
        tileEls.get(id)!.style.translate = '';
        const { from } = rail;
        lastCut = { id, to: rail.to.id, s: rail.s, o: rail.o };
        rail = null;
        flow(() => {
          pull(tile);
          [tile.x, tile.y] = [from.x, from.y];
          selected = new Set([id]);
          own_ = new Set([id]);
          tops = [{ tile, x: from.x, y: from.y }];
          tileEls.forEach((one, key) => { one.classList.toggle('drag', key === id); one.classList.toggle('sel', key === id); });
          layout();
        });
        edge(null);
        root.classList.add('binning');
        if ((e as PointerEvent).pointerType === 'touch') navigator.vibrate?.(12);
      }
      if (tug) {
        // It is pinned: it gives a little, and goes back.
        const give = (by: number) => Math.sign(by) * 12 * (1 - Math.exp(-Math.abs(by) / 90));
        const how = `translate(${give(b[0] - a[0])}px, ${give(b[1] - a[1])}px)`;
        for (const i of tug) for (const one of [tileEls.get(i.id), ...at.world.querySelectorAll<SVGElement>(`.ut-fil[data-of="${i.id}"]`)]) if (one) one.style.transform = how;
        return;
      }
      if (!tile || !tops.length) return;
      if (p.pointerId === e.pointerId) {
        swing.push(b[0] - held_[0]);
        held_ = b;
      }
      if (own_.size > 1 && tops.length === 1 && shake(b[0])) {
        // Shaken loose: this one stays in the hand, the others go back to where they were.
        const [{ tile: top, x, y }] = tops;
        lean(own_, [0, 0], 0);
        flow(() => {
          for (const { tile: one, x: x_, y: y_ } of lot) [one.x, one.y] = [x_, y_];
          lot = [];
          [top.x, top.y] = [x, y];
          layout();
          lastCut = null;
          pull(tile);
          [tile.x, tile.y] = [boxes.get(id)!.x, boxes.get(id)!.y];
          selected = new Set([id]);
          own_ = new Set([id]);
          tops = [{ tile, x: tile.x, y: tile.y }];
          tileEls.forEach((one, key) => { one.classList.toggle('drag', key === id); one.classList.toggle('sel', key === id); });
          layout();
        });
        navigator.vibrate?.(14);
      } else if (own_.size > 1 && Date.now() - started > 700) {
        started = Infinity;
        hintOnce('shake', 'Shake it to pull this note off');
      }
      binned = overBin(p);
      at.bin.classList.toggle('over', binned);
      size = binned ? 0.35 : 1;
      pushEdge(binned ? null : b, (dx, dy) => { a[0] += dx; a[1] += dy; });
      for (const top of [...tops, ...lot]) {
        top.tile.x = top.x + (b[0] - a[0]) / view.z;
        top.tile.y = top.y + (b[1] - a[1]) / view.z;
      }
      // While it goes fast it only passes by. When it slows down, the last place counts again.
      const [vx, vy] = speed.now();
      const fast = !still() && Math.hypot(vx, vy) > 0.9;
      clearTimeout(rest);
      if (fast) rest = window.setTimeout(() => step(p), 70);
      const loose = p.ctrlKey || p.metaKey || binned || fast;
      guides(loose ? null : own_, tops.map((top) => top.tile));
      layout();
      const before = near;
      column = !binned && own_.size === 1 && tile.k === 'text' && tileWords(tile).length < 200 ? columnAt(p, own_) : null;
      markColumn(column);
      slot = own_.size === 1 && !column && !loose ? seamAt(...toWorld(...b), 16 / view.z, own_) : null;
      near = !column && !slot && !loose && tops.length === 1 && !lot.length ? nearest(tile, own_) : null;
      part(slot);
      if (near) {
        // Close enough, and it clicks against the other one before it is let go.
        const [A, B] = [boxes.get(id)!, boxes.get(near.to.id)!];
        const level = near.s === 'r' || near.s === 'l';
        const x = near.s === 'r' ? B.x + B.w : near.s === 'l' ? B.x - A.w : B.x + Math.max(24 - A.w, Math.min(near.o, B.w - 24));
        const y = level ? B.y + Math.max(24 - A.h, Math.min(near.o, B.h - 24)) : near.s === 'b' ? B.y + B.h : B.y - A.h;
        tops[0].tile.x += x - A.x;
        tops[0].tile.y += y - A.y;
        layout();
        if (before?.to !== near.to || before.s !== near.s) {
          bump(near.to, OPPOSITE[near.s]);
          if (p.pointerType === 'touch') navigator.vibrate?.(8);
        }
      }
      areas.hover(near || slot || column || binned ? null : [...own_].map((one) => get(one)!));
      if (slot) dashes(slot);
      else edge(near);
      hideHandles();
      if (!swinging) sway();
    };
    follow(e as PointerEvent, (p) => {
      speed.add(...local(p));
      step(p);
    }, (p) => {
      letGo();
      if (tug) {
        for (const i of tug) for (const one of [tileEls.get(i.id), ...at.world.querySelectorAll<SVGElement>(`.ut-fil[data-of="${i.id}"]`)]) {
          if (!one) continue;
          const from = one.style.transform;
          one.style.transform = '';
          play(one, [{ transform: from }, { transform: 'none' }], 420, SPRING);
        }
        return toast('This one is locked in place', { label: 'Unlock', run: () => { selected = new Set([id]); act_('lock'); } });
      }
      edge(null);
      pushEdge(null);
      at.ink.innerHTML = '';
      undoDrag = null;
      const tile = get(id);
      if (!tile || (tops && !tops.length)) return;
      if (!tops && fresh) {
        commit();
        return fresh.put();
      }
      if (along) slidAt = Date.now();
      if (!tops && along) return;
      if (!tops && tap) return p.type === 'pointerup' ? tap(p) : undefined;
      if (rail) {
        own_.forEach((one) => tileEls.get(one)?.classList.remove('drag'));
        tileEls.get(id)!.style.translate = '';
        selected = new Set([id]);
        chosen = id;
        flow(() => {
          render();
          makeRoom(tile);
          commit();
        });
        return;
      }
      if (!tops && unstuck === id) return void (justUnstuck || stick());
      const pulled = unstuck === id;
      unstuck = null;
      if (tops) {
        own_.forEach((one) => tileEls.get(one)?.classList.remove('drag'));
        if (binned) {
          lean(own_, toWorld(...held_), 0, 0.35);
          return fresh ? fresh.drop() : remove([...own_], lot.map((one) => one.tile));
        }
        if (column) {
          own(column)!.cols![+column.dataset.col!].cards.push(...linesOf(tile.html!));
          items = items.filter((i) => i !== tile);
          selected.clear();
          commit();
          return toast('Moved onto the board', true);
        }
        if (slot) {
          const mates = slot;
          flow(() => {
            between(mates, tile);
            dress(tile);
            render();
            makeRoom(tile);
            commit();
          });
          if (tile.p) land(tile, tile.p.s);
          return fresh?.put();
        }
        if (near) {
          join(tile, near.to, near.s, near.o);
          return fresh?.put();
        }
        const tops_ = tops;
        const thrown = p.type === 'pointerup' && !fresh ? throwOn(tops_.map((top) => top.tile), own_, speed.now()) : null;
        flow(() => {
          for (const { tile: top } of [...tops_, ...lot]) [top.x, top.y] = [Math.round((top.x + (thrown?.dx ?? 0)) / 8) * 8, Math.round((top.y + (thrown?.dy ?? 0)) / 8) * 8];
          layout();
          if (tops_.length === 1 && !lot.length) stepAside(tops_[0].tile);
          commit();
        }, { time: thrown ? 520 : 240 });
        if (thrown?.hit) setTimeout(() => { if (get(thrown.hit!.id)) bump(thrown.hit!, thrown.s, 8); }, 150);
        if (fresh) return fresh.put();
        return pulled ? toast('Pulled out', true) : undefined;
      }
      const cover_ = testing && (e.target as Element).closest('.ut-cov, .ut-mask');
      if (cover_) return void cover_.classList.toggle('seen');
      if (testing) return;
      if (p.type === 'pointercancel' || tick(e as PointerEvent)) return;
      const link = (e.target as Element).closest<HTMLAnchorElement>('.ut-doc a');
      if (link && !far()) return follow_(link);
      stopTyping();
      if (!get(id)) return;
      if (e.shiftKey || p.ctrlKey || p.metaKey || several) {
        if (!selected.delete(id)) selected.add(id);
        return render();
      }
      selected = new Set([id]);
      if (!readOnly && beside(tile).length) {
        chosen = id;
        hintOnce('slide', 'Drag it to slide it along the edge, or pull it away');
      }
      render();
      if (far()) return;
      if (p.pointerType === 'touch' && !(pressedOn && 'cut' in pressedOn)) {
        const seam = hintAt(p, true);
        if (seam && 'cut' in seam) return hint(seam);
      }
      const target = !pressedAt ? null : pressedAt.r !== undefined ? `td[data-r="${pressedAt.r}"][data-c="${pressedAt.c}"]` : pressedAt.ct !== undefined ? `[data-ct="${pressedAt.ct}"]` : `[data-f="${pressedAt.f}"]`;
      const write = () => {
        if (target && (tile.k === 'table' || tile.k === 'board' || wasOnly)) field(tileEls.get(id)!.querySelector<HTMLElement>(target));
        else if (wasOnly && tile.k === 'text') editDoc(tile, undefined, p);
      };
      // On the edge a second press may follow. A phone only opens its keyboard at once, so there the edge does not write.
      if (rimTap?.id !== id) write();
      else if (p.pointerType !== 'touch') writeTimer = window.setTimeout(() => { if (only() === tile && !live && !unstuck) write(); }, 320);
    });
  }
  listen(at.stage, 'dblclick', (e: MouseEvent) => {
    if (drawing || (e.target as Element).closest('.ut-tab')) return;
    const line = (e.target as Element).closest<SVGElement>('[data-link]');
    if (line && !readOnly) return nameLink(line.dataset.link!);
    const el = (e.target as Element).closest<HTMLElement>('.ut-tile');
    if (!el) {
      if (live || Date.now() - cutAt < 600) return;
      const edge_ = hintAt(e, false, true);
      if (edge_ && 'to' in edge_) return void newText('', { spot: edge_ });
      const [x, y] = toWorld(...local(e));
      if (!readOnly) newText('', { at: [Math.round((x - 20) / 8) * 8, Math.round((y - 20) / 8) * 8] });
      return;
    }
    const tile = get(el.dataset.id!);
    if (!tile || live || unstuck || testing || covering || cropping) return;
    if (far()) return show([tile]);
    if (tile.k === 'file' || tile.k === 'link') openTile(tile);
    else if (tile.k === 'text' && !readOnly) editDoc(tile, undefined, e);
  });
  function dragCard(e: PointerEvent, el: HTMLElement) {
    const tile = own(el)!;
    if (far() && !el.closest('.ut-over')) return dragTile(e, el.closest<HTMLElement>('.ut-tile')!);
    const [column, n] = [+el.dataset.col!, +el.dataset.n!];
    const a = local(e);
    if (e.pointerType === 'touch') { fingers.set(e.pointerId, a); hold(e); }
    let moved = false;
    let to: HTMLElement | null = null;
    e.preventDefault();
    follow(e, (p) => {
      const b = local(p);
      if (!moved) {
        if (Math.hypot(b[0] - a[0], b[1] - a[1]) < 5) return;
        moved = true;
        stopTyping();
        at.fly.innerHTML = cardFace(get(tile.id)!.cols![column].cards[n]);
        at.fly.style.display = 'block';
      }
      at.fly.style.left = `${b[0] - 90}px`;
      at.fly.style.top = `${b[1] - 18}px`;
      to = columnAt(p, new Set());
      markColumn(to);
    }, (p) => {
      at.fly.style.display = 'none';
      if (!moved) stopTyping();
      const board = get(tile.id);
      const holder = reading === tile.id ? at.page : tileEls.get(tile.id);
      if (!board || !holder) return;
      if (!moved) {
        selected = new Set([board.id]);
        return field(holder.querySelector<HTMLElement>(`.ut-card[data-col="${column}"][data-n="${n}"]`));
      }
      const words = board.cols![column].cards[n];
      if (to) {
        const target = own(to)!;
        const x = +to.dataset.col!;
        let y = [...to.querySelectorAll('.ut-card')].filter((card) => {
          const box = card.getBoundingClientRect();
          return box.top + box.height / 2 < p.clientY;
        }).length;
        board.cols![column].cards.splice(n, 1);
        if (target === board && x === column && y > n) y -= 1;
        target.cols![x].cards.splice(y, 0, words);
        commit();
        refreshPage();
      } else if (!reading) {
        board.cols![column].cards.splice(n, 1);
        const b = local(p);
        make({ k: 'text', html: clean(fromMarkdown(words)), w: 260, hue: board.hue }, { at: toWorld(b[0] - 90, b[1] - 18) });
        commit();
        toast('Now a note of its own', true);
      }
      markColumn(null);
    });
  }
  /** As wide as its words, and no taller than them. */
  function fitWords() {
    const tile = only();
    const el = tile && tileEls.get(tile.id);
    if (!tile || !el || tile.k !== 'text' || unstuck) return;
    delete tile.h;
    el.style.width = 'max-content';
    tile.w = Math.max(160, Math.min(640, Math.ceil(el.offsetWidth / 20) * 20));
    render();
    makeRoom(tile);
    commit();
  }
  /** Pulls a side, or with `up` a corner: -1 for the top, 1 for the bottom. A picture keeps its shape. */
  function resize(e: PointerEvent, tile: Tile, left: boolean, up = 0) {
    const [w, x, y] = [tile.w, e.clientX, e.clientY];
    const box = { ...boxes.get(tile.id)! };
    const right = tile.x + w;
    const foot = tile.y + box.h;
    const step = tile.k === 'text' ? 40 : 8;
    const least = (one: Tile) => (one.k === 'text' ? 160 : 120);
    const alone = group(tile).length === 1;
    let tall = false;
    // The border between two joined notes belongs to both: one gets wider, the other narrower.
    const mate = beside(tile).filter((i) => {
      const [a, b] = [boxes.get(tile.id)!, boxes.get(i.id)!];
      return !['table', 'board'].includes(i.k) && Math.abs(left ? b.x + b.w - a.x : a.x + a.w - b.x) < 3 && overlaps({ ...a, x: a.x - 4, w: a.w + 8 }, b);
    });
    const other = mate.length === 1 && !e.altKey ? mate[0] : null;
    const both = other ? w + other.w : 0;
    follow(e, (p) => {
      const down = (up * (p.clientY - y)) / view.z;
      let wide = ((left ? -1 : 1) * (p.clientX - x)) / view.z;
      // The corner of what keeps its shape follows whichever way the hand went further.
      if (up && tile.ar && Math.abs(down * tile.ar) > Math.abs(wide)) wide = down * tile.ar;
      tile.w = Math.max(least(tile), Math.min(other ? both - least(other) : 960, Math.round((w + wide) / step) * step));
      // Its side clicks into line with a note it is stacked on.
      const mine = left && !tile.p;
      const line = other && left ? undefined : beside(tile).filter((i) => ['t', 'b'].includes(touching(tile, i)?.s ?? ''))
        .map((i) => { const b = boxes.get(i.id)!; return mine ? b.x : b.x + b.w; })
        .find((at_) => Math.abs((mine ? right - at_ : at_ - tile.x) - (w + wide)) < 14 / view.z && (mine ? right - at_ : at_ - tile.x) >= least(tile) && (!other || both - at_ + tile.x >= least(other)));
      if (line !== undefined) tile.w = mine ? right - line : line - tile.x;
      if (other) other.w = both - tile.w;
      if (left && !tile.p && !other) tile.x = right - tile.w;
      if (up && tile.k === 'text') {
        tall ||= Math.abs(down) * view.z > 10;
        if (tall) tile.h = Math.max(40, Math.min(4000, Math.round((box.h + down) / 8) * 8));
      }
      render();
      // Pulled by its top, a note stands on its foot.
      if (up < 0 && alone) { tile.y = foot - boxes.get(tile.id)!.h; render(); }
      const b = around(group(tile));
      const [[x1, y1], [, y2]] = [toScreen(line ?? 0, b.y), toScreen(0, b.y + b.h)];
      at.ink.innerHTML = line === undefined ? '' : `<path d="M${x1} ${y1 - 12}V${y2 + 12}" stroke="${INK}" stroke-width="1" opacity="0.55"/>`;
    }, () => {
      at.ink.innerHTML = '';
      // As tall as its words need it is not held to a height, so it goes on growing and shrinking with them.
      if (tile.k === 'text' && tile.h && boxes.get(tile.id)!.h > tile.h + 1) delete tile.h;
      dress(tile);
      makeRoom(tile);
      commit();
    });
  }
  for (const handle of [at.size, at.sizel, at.frame]) listen(handle, 'dblclick', (e: MouseEvent) => { if (!(e.target as HTMLElement).dataset.pull) fitWords(); });
  for (const handle of [at.size, at.sizel]) listen(handle, 'pointerdown', (e: PointerEvent) => {
    const tile = only();
    if (!tile) return;
    e.preventDefault();
    e.stopPropagation();
    if (e.button === 0 && pressRim(e, tile)) return dragTile(e, tileEls.get(tile.id)!, true);
    resize(e, tile, handle === at.sizel);
  });
  listen(at.frame, 'pointerdown', (e: PointerEvent) => {
    const tile = only();
    const { corner, pull: side } = (e.target as HTMLElement).dataset;
    if (!tile || e.button || !(corner || side)) return;
    e.preventDefault();
    e.stopPropagation();
    if (side) arrowFrom(e, tile, side as Side);
    else resize(e, tile, corner![1] === 'l', corner![0] === 't' ? -1 : 1);
  });

  /* ---------- pen ---------- */
  /** Covers a part of the picture, or uncovers one that is pressed. The same box says what to keep when cutting to size. */
  function dragCover(e: PointerEvent) {
    const el = (e.target as Element).closest<HTMLElement>('.ut-tile');
    const tile = get((covering ?? cropping)!);
    if (!tile) return stopCovering();
    if (el?.dataset.id !== tile.id) return pan(e);
    const mask = (e.target as Element).closest<HTMLElement>('.ut-mask')?.dataset.mask;
    const box = el.querySelector('.ut-pic')!.getBoundingClientRect();
    const spot = (p: PointerEvent) => [Math.max(0, Math.min(1, (p.clientX - box.left) / box.width)), Math.max(0, Math.min(1, (p.clientY - box.top) / box.height))];
    const a = spot(e);
    let made: [number, number, number, number] | null = null;
    follow(e, (p) => {
      const b = spot(p);
      made = [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.abs(a[0] - b[0]), Math.abs(a[1] - b[1])];
      const [x, y] = local({ clientX: box.left + made[0] * box.width, clientY: box.top + made[1] * box.height });
      at.ink.innerHTML = `<rect x="${x}" y="${y}" width="${made[2] * box.width}" height="${made[3] * box.height}" ${cropping ? `fill="${INK}22" stroke="${INK}" stroke-width="2" stroke-dasharray="6 5"` : `fill="${INK}"`} rx="4"/>`;
    }, () => {
      at.ink.innerHTML = '';
      const area = made as Part | null;
      const big = area && area[2] * box.width > 8 && area[3] * box.height > 8;
      if (cropping) {
        if (big) { stopCovering(); void remake(tile, { cut: area }); }
        return;
      }
      if (big) tile.cover = [...(tile.cover ?? []), area.map((n) => Number(n.toFixed(4))) as Part];
      else if (mask !== undefined) tile.cover = tile.cover!.filter((_, n) => n !== +mask);
      if (!tile.cover?.length) delete tile.cover;
      commit();
    });
  }
  function startCovering(tile: Tile, crop = false) {
    if (crop) cropping = tile.id;
    else covering = tile.id;
    selected.clear();
    at.stage.classList.add('draw');
    render();
    show([tile], 1.6);
    dock();
  }
  function stopCovering() {
    covering = null;
    cropping = null;
    at.stage.classList.remove('draw');
    dock();
    render();
  }
  async function suggestCovers() {
    const tile = get(covering ?? '');
    if (!tile || !(options.findWords || tile.said)) return;
    if (!tile.said) toast('Looking for words…');
    try {
      const found = tile.said?.map(([x, y, w, h]): Part => [x, y, w, h]) ?? await options.findWords!(picture(tile));
      const now = get(tile.id);
      if (!now) return;
      const free_ = found.filter(([x, y, w, h]) => !(now.cover ?? []).some((o) => overlaps({ x, y, w, h }, { x: o[0], y: o[1], w: o[2], h: o[3] })));
      if (!free_.length) return toast('No words found to cover');
      now.cover = [...(now.cover ?? []), ...free_].slice(0, 60);
      commit();
      toast(`${free_.length} covered. Press one to uncover it`, true);
    } catch {
      toast('The words could not be read just now');
    }
  }
  function test(on: boolean) {
    stopTyping();
    testing = on;
    selected.clear();
    pickedLink = null;
    drawnAs.clear();
    render();
    dock();
  }

  function startDrawing() {
    stopTyping();
    selected.clear();
    drawing = { strokes: [] };
    rubber = false;
    at.stage.classList.add('draw');
    render();
    dock();
  }
  function drawInk(extra?: { points: Point[]; pen: Pen }) {
    at.ink.innerHTML = drawing ? `<g transform="translate(${view.x} ${view.y}) scale(${view.z})" fill="none" stroke-linecap="round" stroke-linejoin="round">${[...drawing.strokes, ...(extra ? [extra] : [])].map((s) => drawLine(writeLine(toPath(s.points), s.pen))).join('')}</g>` : '';
  }
  const canDraw = (tile: Tile | undefined): tile is Tile => tile?.k === 'image' || tile?.k === 'draw';
  function stroke(e: PointerEvent) {
    if (e.pointerType === 'pen') penSeen = true;
    if (e.pointerType === 'touch' && penSeen) return pan(e);
    if (rubber) return rub(e);
    const under = get((e.target as Element).closest<HTMLElement>('.ut-tile')?.dataset.id ?? '');
    let points: Point[] = [toWorld(...local(e))];
    let straight = false;
    let still = 0;
    // How hard a pen is pressed sets how thick the line is.
    const press: number[] = [];
    const mine_ = () => ({ points, pen: press.length ? { ...pen, width: Number((pen.width * (0.55 + (press.reduce((a, b) => a + b, 0) / press.length) * 0.9)).toFixed(1)) } : pen });
    drawInk(mine_());
    const waitStill = () => {
      clearTimeout(still);
      still = window.setTimeout(() => {
        const shape = straighten(points);
        if (!shape || !drawing) return;
        points = shape;
        straight = true;
        drawInk(mine_());
      }, 550);
    };
    follow(e, (p) => {
      if (straight) return;
      for (const one of p.getCoalescedEvents?.() ?? [p]) {
        const next = toWorld(...local(one));
        const before = points[points.length - 1];
        if (Math.hypot(next[0] - before[0], next[1] - before[1]) * view.z <= 2) continue;
        points.push(next);
        if (one.pointerType === 'pen' && one.pressure) press.push(one.pressure);
        waitStill();
      }
      drawInk(mine_());
    }, () => {
      clearTimeout(still);
      if (!drawing) return;
      const made = mine_();
      if (canDraw(under) && get(under.id)) {
        const tile = get(under.id)!;
        const box = boxes.get(tile.id)!;
        const k = tile.iw! / tile.w;
        tile.ink = [...(tile.ink ?? []), writeLine(toPath(made.points.map(([x, y]): Point => [(x - box.x) * k, (y - box.y) * k])), { ...made.pen, width: Number((made.pen.width * k).toFixed(1)) })];
        commit();
      } else drawing.strokes.push(made);
      drawInk();
    });
    waitStill();
  }
  /** Takes away every line it touches, new ones and ones already on a picture. */
  function rub(e: PointerEvent) {
    let step: 'push' | 'merge' = 'push';
    const wipe = (p: PointerEvent) => {
      const spot = toWorld(...local(p));
      const reach = 9 / view.z;
      if (drawing) drawing.strokes = drawing.strokes.filter((s) => !touches(writeLine(toPath(s.points), s.pen), spot, reach));
      drawInk();
      const tile = items.find((i) => canDraw(i) && i.ink && overlaps(boxes.get(i.id)!, { x: spot[0], y: spot[1], w: 1, h: 1 }));
      if (!tile) return;
      const box = boxes.get(tile.id)!;
      const k = tile.iw! / tile.w;
      const left = tile.ink!.filter((line) => !touches(line, [(spot[0] - box.x) * k, (spot[1] - box.y) * k], reach * k));
      if (left.length === tile.ink!.length) return;
      if (left.length) tile.ink = left;
      else if (tile.k === 'draw') {
        remove([tile.id]);
        return;
      } else delete tile.ink;
      commit(step);
      step = 'merge';
    };
    wipe(e);
    follow(e, wipe, () => undefined);
  }
  function endDrawing() {
    const { strokes } = drawing!;
    drawing = null;
    at.stage.classList.remove('draw');
    at.ink.innerHTML = '';
    if (strokes.length) {
      const all = strokes.flatMap((s) => s.points);
      const x = Math.min(...all.map((p) => p[0])) - 24;
      const y = Math.min(...all.map((p) => p[1])) - 24;
      const w = Math.max(120, Math.max(...all.map((p) => p[0])) + 24 - x);
      const h = Math.max(80, Math.max(...all.map((p) => p[1])) + 24 - y);
      make({ k: 'draw', w, iw: w, ar: w / h, cap: '', ink: strokes.map((s) => writeLine(toPath(s.points.map(([a, b]): Point => [a - x, b - y])), s.pen)) }, { at: [x, y] });
      commit();
    }
    dock();
    render();
  }

  /* ---------- rows, columns and cards ---------- */
  type Heads = Head[];
  const headsOf = (tile: Tile): Heads => tile.rows![0].map((_, c) => tile.heads?.[c] ?? {});
  function setHead(tile: Tile, c: number, what: Partial<Head>) {
    const heads = headsOf(tile);
    heads[c] = Object.fromEntries(Object.entries({ ...heads[c], ...what }).filter(([, value]) => value !== undefined)) as Head;
    if (heads.some((one) => Object.keys(one).length)) tile.heads = heads;
    else delete tile.heads;
  }
  /** Everything that is kept column by column changes together. */
  function eachRow(tile: Tile, run: <T>(row: T[]) => void) {
    const heads = headsOf(tile);
    tile.rows!.forEach((row) => run(row));
    run(heads);
    tile.heads = heads.map((one) => one ?? {});
    if (!tile.heads.some((one) => Object.keys(one).length)) delete tile.heads;
  }
  function addColumn(tile: Tile, c: number) {
    if (tile.only && tile.only.c >= c) tile.only.c += 1;
    tile.rows!.forEach((row) => row.splice(c, 0, ''));
    if (tile.heads) tile.heads.splice(c, 0, {});
  }
  function moveColumn(tile: Tile, from_: number, to: number) {
    const order = tile.rows![0].map((_, c) => c);
    order.splice(to, 0, ...order.splice(from_, 1));
    if (tile.only) tile.only.c = order.indexOf(tile.only.c);
    eachRow(tile, (row) => row.splice(0, row.length, ...order.map((c) => row[c])));
  }
  function columnMenu(tile: Tile, c: number): Menu {
    const width = tile.rows![0].length;
    const head = tile.heads?.[c] ?? {};
    const then = (run: () => void) => () => { cell = null; run(); changed(tile); };
    const pick = (label: string, on: boolean, run: () => void): MenuItem => ({ icon: on ? 'done' : 'none', label, run: then(run) });
    const values = [...new Set(tile.rows!.slice(1).map((_, y) => cellValue(tile.rows!, y + 1, c).trim()).filter(Boolean))].slice(0, 12);
    return [
      { icon: 'sort', label: 'Sort', hint: 'Again to turn round', run: then(() => { tile.rows = sortRows(tile.rows!, c, head.kind); }) },
      ...(values.length > 1 ? [{ icon: 'find' as const, label: 'Show only…', run: () => undefined, more: () => [pick('Everything', !tile.only, () => delete tile.only), ...values.map((v) => pick(v, tile.only?.c === c && tile.only.v === v, () => { tile.only = { c, v }; }))] }] : []),
      { icon: 'text', label: 'What it holds', run: () => undefined, more: () => ([['Anything', undefined], ['Numbers', 'number'], ['Days', 'date'], ['Ticks', 'tick'], ['A choice', 'choice']] as const).map(([label, kind]) => pick(label, head.kind === kind, () => setHead(tile, c, { kind }))) },
      { icon: 'plus', label: 'At the foot', run: () => undefined, more: () => ([['Nothing', undefined], ['Total', 'sum'], ['Average', 'mean'], ['Count', 'count']] as const).map(([label, foot]) => pick(label, head.foot === foot, () => setHead(tile, c, { foot }))) },
      '-',
      { icon: 'plus', label: 'Add a column after', run: then(() => addColumn(tile, c + 1)) },
      ...(c ? [{ icon: 'back' as const, label: 'Move left', run: then(() => moveColumn(tile, c, c - 1)) }] : []),
      ...(c < width - 1 ? [{ icon: 'next' as const, label: 'Move right', run: then(() => moveColumn(tile, c, c + 1)) }] : []),
      ...(width > 1 ? ['-' as const, { icon: 'bin' as const, label: 'Remove this column', danger: true, run: then(() => { if (tile.only?.c === c) delete tile.only; else if (tile.only && tile.only.c > c) tile.only.c -= 1; eachRow(tile, (row) => row.splice(c, 1)); }) }] : []),
    ];
  }
  function rowMenu(tile: Tile, r: number): Menu {
    const rows = tile.rows!;
    const then = (run: () => void) => () => { cell = null; run(); changed(tile); };
    const move = (to: number) => then(() => rows.splice(to, 0, ...rows.splice(r, 1)));
    return [
      { icon: 'plus', label: 'Add a row under it', run: then(() => rows.splice(r + 1, 0, rows[0].map(() => ''))) },
      ...(r > 1 ? [{ icon: 'up' as const, label: 'Move up', run: move(r - 1) }] : []),
      ...(r && r < rows.length - 1 ? [{ icon: 'down' as const, label: 'Move down', run: move(r + 1) }] : []),
      ...(rows.length > 1 ? ['-' as const, { icon: 'bin' as const, label: 'Remove this row', danger: true, run: then(() => rows.splice(r, 1)) }] : []),
    ];
  }
  /** Small handles over the column and beside the row under the pointer. */
  let gripAt: { id: string; r: number; c: number } | null = null;
  const hideGrips = () => { [at.gripc, at.gripr].forEach((el) => { el.style.display = 'none'; }); gripAt = null; };
  function showGrips(e: PointerEvent) {
    const t = e.target as Element;
    if (t === at.gripc || t === at.gripr) return;
    const td = t.closest?.<HTMLElement>('.ut-stage td[data-r]');
    const tile = td && own(td);
    if (!td || !tile || readOnly || far() || live || drawing || testing || !settings.hover || (tile.lock && !selected.has(tile.id))) return hideGrips();
    at.stage.classList.toggle('sizing', Boolean(borderAt(e)));
    gripAt = { id: tile.id, r: +td.dataset.r!, c: +td.dataset.c! };
    const [box, table] = [inPage(td.getBoundingClientRect()), inPage(td.closest('table')!.getBoundingClientRect())];
    Object.assign(at.gripc.style, { display: 'block', left: `${box.x + box.w / 2 - 14}px`, top: `${table.y - 6}px` });
    Object.assign(at.gripr.style, { display: gripAt.r ? 'block' : 'none', left: `${table.x - 5}px`, top: `${box.y + box.h / 2 - 14}px` });
  }
  listen(at.world, 'pointerleave', (e: PointerEvent) => { if (e.relatedTarget !== at.gripc && e.relatedTarget !== at.gripr) hideGrips(); });
  for (const grip of [at.gripc, at.gripr]) listen(grip, 'pointerdown', (e: PointerEvent) => {
    const spot = gripAt;
    const tile = spot && get(spot.id);
    if (!spot || !tile || e.button) return;
    e.preventDefault();
    e.stopPropagation();
    closeMenu();
    const across = grip === at.gripc;
    const [from_, a] = [across ? spot.c : spot.r, local(e)];
    let to = from_;
    let moved = false;
    follow(e, (p) => {
      const b = local(p);
      if (Math.hypot(b[0] - a[0], b[1] - a[1]) > 5) moved = true;
      if (!moved) return;
      const cells = [...tileEls.get(tile.id)!.querySelectorAll<HTMLElement>(across ? 'td[data-r="0"]' : 'td[data-c="0"]')].filter((el) => across || el.dataset.r !== '0');
      const over = cells.reduce((best, el) => { const [m, n] = [best, el].map((one) => { const r = inPage(one.getBoundingClientRect()); return Math.abs(across ? r.x + r.w / 2 - b[0] : r.y + r.h / 2 - b[1]); }); return n < m ? el : best; });
      to = +(across ? over.dataset.c! : over.dataset.r!);
      const [box, table] = [inPage(over.getBoundingClientRect()), inPage(over.closest('table')!.getBoundingClientRect())];
      const after = to > from_;
      at.edge.className = 'ut-edge';
      Object.assign(at.edge.style, across ? { display: to === from_ ? 'none' : 'block', left: `${box.x + (after ? box.w : 0) - 2}px`, top: `${table.y}px`, width: '4px', height: `${table.h}px` } : { display: to === from_ ? 'none' : 'block', left: `${table.x}px`, top: `${box.y + (after ? box.h : 0) - 2}px`, width: `${table.w}px`, height: '4px' });
    }, () => {
      at.edge.style.display = 'none';
      const box = inPage(grip.getBoundingClientRect());
      hideGrips();
      if (!moved) return openMenu(across ? columnMenu(tile, from_) : rowMenu(tile, from_), { x: box.x, y: box.y + box.h + 4, above: box.y - 4 });
      if (to === from_) return;
      if (across) moveColumn(tile, from_, to);
      else tile.rows!.splice(to, 0, ...tile.rows!.splice(from_, 1));
      changed(tile);
    });
  });
  /** The column whose right border is under the pointer. */
  function borderAt(e: PointerEvent): { tile: Tile; c: number; w: number } | null {
    const td = (e.target as Element).closest?.<HTMLElement>('.ut-stage td[data-r]');
    if (!td || live || far() || e.pointerType === 'touch') return null;
    const [box, tile, c] = [td.getBoundingClientRect(), own(td)!, +td.dataset.c!];
    if (box.right - e.clientX < 6) return { tile, c, w: td.offsetWidth };
    const before = e.clientX - box.left < 4 && td.previousElementSibling as HTMLElement | null;
    return before ? { tile, c: c - 1, w: before.offsetWidth } : null;
  }
  function dragBorder(e: PointerEvent, { tile, c, w }: { tile: Tile; c: number; w: number }) {
    e.preventDefault();
    let moved = false;
    follow(e, (p) => {
      if (!moved && Math.abs(p.clientX - e.clientX) < 3) return;
      moved = true;
      setHead(tile, c, { w: Math.max(50, Math.min(800, Math.round(w + (p.clientX - e.clientX) / view.z))) });
      render();
    }, () => {
      if (!moved) return;
      makeRoom(tile);
      commit();
    });
  }

  function boardColumnMenu(tile: Tile, x: number): Menu {
    const col = tile.cols![x];
    const then = (run: () => void) => () => { run(); changed(tile); };
    return [
      { icon: 'pen', label: 'Rename', run: () => field(tileEls.get(tile.id)!.querySelector<HTMLElement>(`[data-ct="${x}"]`), true) },
      ...HUE_NAMES.map((label, n): MenuItem => ({ label, swatch: n, run: then(() => { if (col.hue === n) delete col.hue; else col.hue = n; }) })),
      { icon: 'minus', label: 'At most…', hint: col.max ? String(col.max) : '', run: () => undefined, more: () => [
        { icon: col.max ? 'none' : 'done', label: 'Any number', run: then(() => { delete col.max; }) },
        ...[1, 2, 3, 5, 8].map((n): MenuItem => ({ icon: col.max === n ? 'done' : 'none', label: n === 1 ? '1 card' : `${n} cards`, run: then(() => { col.max = n; }) })),
      ] },
      { icon: 'plus', label: 'Add a column after', run: then(() => tile.cols!.splice(x + 1, 0, { n: 'New column', cards: [] })) },
      ...(x ? [{ icon: 'back' as const, label: 'Move left', run: then(() => tile.cols!.splice(x - 1, 0, ...tile.cols!.splice(x, 1))) }] : []),
      ...(tile.cols!.length > 1 ? ['-' as const, { icon: 'bin' as const, label: 'Remove this column', danger: true, run: () => { const n = col.cards.length; tile.cols!.splice(x, 1); changed(tile); if (n) toast(`Removed with its ${n} card${n === 1 ? '' : 's'}`, true); } }] : []),
    ];
  }
  function cardMenu(tile: Tile, x: number, n: number): Menu {
    const card = tile.cols![x].cards[n];
    const then = (run: () => void) => () => { run(); changed(tile); };
    const due = dueIn(cardTitle(card));
    const bare = due ? bareTask(cardTitle(card), due.raw) : cardTitle(card);
    return [
      { icon: 'open', label: 'Open', run: () => openCard(tile, x, n) },
      ...timerItem(cardTitle(card)),
      { icon: 'day', label: due ? 'Change its day' : 'Give it a day', run: () => undefined, more: () => [
        ...(due ? [{ icon: 'minus' as const, label: 'No day', run: then(() => { tile.cols![x].cards[n] = withTitle(card, bare); }) }] : []),
        ...dayMenu((words_) => { tile.cols![x].cards[n] = withTitle(card, `${bare} ${words_}`); changed(tile); }).slice(0, -1),
      ] },
      ...(tile.cols!.length > 1 ? [{ icon: 'go' as const, label: 'Move to', run: () => undefined, more: () => tile.cols!.flatMap((col, to): Menu => (to === x ? [] : [{ icon: 'board', label: col.n || 'Column', run: then(() => { tile.cols![x].cards.splice(n, 1); col.cards.push(card); }) }])) }] : []),
      { icon: 'pen', label: 'Make it a note', run: () => {
        tile.cols![x].cards.splice(n, 1);
        make({ k: 'text', html: clean(fromMarkdown(card)), w: 260, hue: tile.hue });
        commit();
      } },
      '-', { icon: 'bin', label: 'Delete', danger: true, run: () => { tile.cols![x].cards.splice(n, 1); changed(tile); toast('Card deleted', true); } },
    ];
  }

  /* ---------- a card, opened ---------- */
  let carded: { id: string; x: number; n: number; card: string } | null = null;
  function openCard(tile: Tile, x: number, n: number) {
    stopTyping();
    const card = tile.cols![x].cards[n];
    carded = { id: tile.id, x, n, card };
    const due = dueIn(cardTitle(card));
    const { steps, notes } = cardMore(card);
    const pad = (v: number) => String(v).padStart(2, '0');
    const step = (s: { text: string; done: boolean }) => `<label class="ut-step"><input type="checkbox"${s.done ? ' checked' : ''} aria-label="Done"><input class="words" value="${esc(s.text)}" placeholder="A step" aria-label="Step" autocomplete="off"></label>`;
    at.paper.innerHTML = `<textarea class="name" rows="1" aria-label="Card">${esc(due ? bareTask(cardTitle(card), due.raw) : cardTitle(card))}</textarea>
      <label class="day">${icon('day', 16)}<span>${due ? esc(due.label) : 'Add a day'}</span><input type="date" aria-label="Day" value="${due ? `${due.date.getFullYear()}-${pad(due.date.getMonth() + 1)}-${pad(due.date.getDate())}` : ''}"></label>
      <div class="steps">${steps.map(step).join('')}</div><button data-sheet="step">${icon('plus', 15)}Add a step</button>
      <textarea class="notes" rows="3" placeholder="Notes" aria-label="Notes">${esc(notes)}</textarea><div class="end"><button data-sheet="close" class="main">Done</button></div>`;
    at.sheet.style.display = 'block';
    at.paper.querySelectorAll('textarea').forEach(tall);
    if (!coarse) at.paper.querySelector<HTMLElement>('.name')!.focus();
  }
  const tall = (el: HTMLTextAreaElement) => { el.style.height = 'auto'; el.style.height = `${el.scrollHeight}px`; };
  function saveCard(step: 'push' | 'merge' = 'push') {
    const tile = carded && get(carded.id);
    if (!carded || !tile) return;
    const { x, n } = carded;
    // It may have moved while it was open here, on another device.
    if (tile.cols?.[x]?.cards[n] !== carded.card) return;
    const paper = at.paper;
    const due = dueIn(cardTitle(carded.card));
    const [y, m, d] = paper.querySelector<HTMLInputElement>('.day input')!.value.split('-').map(Number);
    const when = y ? stamp({ date: new Date(y, m - 1, d), time: due?.time ?? null, minutes: due?.minutes ?? null }) : '';
    const more: CardMore = {
      steps: [...paper.querySelectorAll('.ut-step')].map((el) => ({ text: el.querySelector<HTMLInputElement>('.words')!.value, done: el.querySelector<HTMLInputElement>('[type=checkbox]')!.checked })),
      notes: paper.querySelector<HTMLTextAreaElement>('.notes')!.value,
    };
    const next = writeCard([stampAll(paper.querySelector<HTMLTextAreaElement>('.name')!.value.trim()) || 'Untitled', when].filter(Boolean).join(' '), more);
    if (next === carded.card) return;
    tile.cols![x].cards[n] = next;
    carded.card = next;
    changed(tile, step);
  }
  function closeCard() {
    saveCard();
    carded = null;
    at.sheet.style.display = 'none';
  }
  const addStep = (after?: Element | null) => {
    const holder = document.createElement('template');
    holder.innerHTML = '<label class="ut-step"><input type="checkbox" aria-label="Done"><input class="words" placeholder="A step" aria-label="Step" autocomplete="off"></label>';
    const made = holder.content.firstElementChild!;
    if (after) after.after(made);
    else at.paper.querySelector('.steps')!.append(made);
    made.querySelector<HTMLInputElement>('.words')!.focus();
  };
  listen(at.sheet, 'click', (e: MouseEvent) => {
    e.stopPropagation();
    const what = (e.target as Element).closest<HTMLElement>('[data-sheet]')?.dataset.sheet;
    if (what === 'step') addStep();
    if (what === 'close' || e.target === at.sheet) closeCard();
  });
  listen(at.sheet, 'input', (e: Event) => {
    if (e.target instanceof HTMLTextAreaElement) tall(e.target);
    const day = e.target as HTMLInputElement;
    if (day.type !== 'date') return;
    const [y, m, d] = day.value.split('-').map(Number);
    day.previousElementSibling!.textContent = y ? stamp({ date: new Date(y, m - 1, d), time: null, minutes: null }).slice(1) : 'Add a day';
  });
  listen(at.sheet, 'keydown', (e: KeyboardEvent) => {
    const line = (e.target as Element).closest('.ut-step');
    if (e.key === 'Enter' && line) { e.preventDefault(); addStep(line); }
    if (e.key === 'Backspace' && line && !(e.target as HTMLInputElement).value && (e.target as Element).classList.contains('words')) {
      e.preventDefault();
      const before = line.previousElementSibling?.querySelector<HTMLInputElement>('.words');
      line.remove();
      before?.focus();
    }
    if (e.key === 'Enter' && (e.target as Element).classList.contains('name')) { e.preventDefault(); closeCard(); }
  });

  /* ---------- graphs, diagrams and pages of a document ---------- */
  /** A formula in this note that has a graph. */
  function graphIn(tile: Tile) {
    if (tile.k !== 'text') return null;
    const said = [...toDom(tile.html!).querySelectorAll('.math')].map((el) => el.textContent ?? '');
    const lines = said.length ? said : linesOf(tile.html!).filter((line) => /^\s*(y|f\(x\))\s*=/i.test(line));
    return lines.map((line) => (/x/i.test(line) ? readPlot(line) : null)).find(Boolean) ?? null;
  }
  listen(at.world, 'input', (e: Event) => {
    const input = e.target as HTMLInputElement;
    const tile = input.dataset.letter && own(input);
    if (!tile) return;
    tile.plot!.v[input.dataset.letter!] = +input.value;
    input.previousElementSibling!.querySelector('b')!.textContent = input.value;
    tileEls.get(tile.id)!.querySelector('.ut-plot')!.innerHTML = plotSvg(tile.plot!, Math.round(tile.w), Math.round(tile.w * 0.62));
  });
  listen(at.world, 'change', (e: Event) => { if ((e.target as HTMLElement).dataset.letter) commit(); });
  /** `a -> b` on every line, as notes with arrows between them. */
  function diagram(tile: Tile) {
    const names = new Map<string, Set<string>>();
    const said = new Map<string, string>();
    for (const line of linesOf(tile.html!)) {
      const [chain, label] = /->|→/.test(line) ? line.split(/:\s(?!.*(?:->|→))/) : ['', ''];
      const parts = chain.split(/\s*(?:-+>|→)\s*/).map((one) => one.trim()).filter(Boolean);
      parts.forEach((one, n) => {
        if (!names.has(one)) names.set(one, new Set());
        const next = parts[n + 1];
        if (!next || next === one) return;
        names.get(one)!.add(next);
        if (label) said.set(`${one}\u0000${next}`, label.trim());
      });
    }
    if (names.size < 2) return toast('Write lines like: rain -> river -> sea');
    // Each one goes a step after whatever points at it. A circle stops counting after a while.
    const level = new Map([...names.keys()].map((name) => [name, 0]));
    for (let n = 0; n < names.size; n += 1) for (const [one, nexts] of names) for (const next of nexts) if (level.get(next)! <= level.get(one)! && level.get(one)! < names.size - 1 && n < names.size - 1) level.set(next, level.get(one)! + 1);
    const steps = [...new Set(level.values())].sort((a, b) => a - b);
    const box = around(group(tile));
    const ids = new Map([...names.keys()].map((name) => [name, uid()]));
    const made: Tile[] = [...names].map(([name, nexts]) => {
      const step = steps.indexOf(level.get(name)!);
      const row = [...names.keys()].filter((one) => level.get(one) === level.get(name)).indexOf(name);
      return { id: ids.get(name)!, k: 'text', x: box.x + box.w + 80 + step * 330, y: box.y + row * 130, w: 200, hue: tile.hue, tone: 1, p: null, at: clock(), html: `<div>${esc(name)}</div>`, ...(nexts.size && { links: [...nexts].map((next): Link => ({ to: ids.get(next)!, dir: 1, ...(said.get(`${name}\u0000${next}`) && { label: said.get(`${name}\u0000${next}`) }) })) }) };
    });
    items.push(...made);
    selected = new Set(made.map((one) => one.id));
    commit();
    show([tile, ...made]);
    toast('Drawn from your lines', true);
  }
  /** Words picked on an opened page become a note beside it. */
  listen(document, 'selectionchange', () => {
    const selection = getSelection();
    const on = reading && selection && !selection.isCollapsed && at.page.querySelector('.ut-said')?.contains(selection.anchorNode);
    if (!on || readOnly) return void (at.quote.style.display = 'none');
    const box = inPage(selection.getRangeAt(0).getBoundingClientRect());
    Object.assign(at.quote.style, { display: 'flex', left: `${Math.max(70, Math.min(W() - 90, box.x + box.w / 2))}px`, top: `${Math.min(H() - 60, box.y + box.h + 10)}px` });
  });
  listen(at.quote, 'pointerdown', (e: PointerEvent) => e.preventDefault());
  function noteDown() {
    const tile = get(reading ?? '');
    const selection = getSelection();
    if (!tile || !selection || selection.isCollapsed) return;
    const all = [...at.page.querySelectorAll('.ut-said span')].filter((el) => selection.containsNode(el, true));
    const range = selection.getRangeAt(0);
    const said = all.length > 1 ? all.map((el) => {
      const part = document.createRange();
      part.selectNodeContents(el);
      if (el.contains(range.startContainer)) part.setStart(range.startContainer, range.startOffset);
      if (el.contains(range.endContainer)) part.setEnd(range.endContainer, range.endOffset);
      return part.toString().trim();
    }).join(' ').replace(/(\p{Ll})- (?=\p{Ll})/gu, '$1') : selection.toString();
    selection.removeAllRanges();
    if (!said.trim()) return;
    const name = tile.page ? `Page ${tile.page}` : tile.cap || 'Where it is from';
    const p = kids(tile.id).filter((i) => i.p!.s === 'b').length;
    make({ k: 'text', w: tile.w, hue: tile.hue, html: `<blockquote>${esc(said.trim())}</blockquote><div>${pageAnchor(options.noteId, name, tile.id)}</div>`, p: { id: tile.id, s: 'b', o: p } });
    commit();
    refreshPage();
    toast('Noted under the page', true);
  }

  /* ---------- controls ---------- */
  const hideHandles = () => [at.size, at.sizel, at.frame].forEach((el) => { el.style.display = 'none'; });
  let barDrawn = '';
  /** The box around several that are selected. Inside it they are one thing: it is dragged, and has its own menu. */
  const packed = (): Box | null => (selected.size > 1 && !readOnly && !live ? frameOf([...selected].flatMap((id) => boxes.get(id) ?? []).concat(alongAreas().map(areaBox))) : null);
  const inPack = (e: { clientX: number; clientY: number }) => { const b = packed(); const [x, y] = toWorld(...local(e)); return Boolean(b && overlaps(b, { x, y, w: 0, h: 0 }, 8 / view.z)); };
  function drawPack() {
    const b = packed();
    at.pack.style.display = b ? 'block' : 'none';
    if (!b) return;
    const [x, y] = toScreen(b.x, b.y);
    Object.assign(at.pack.style, { left: `${x - 8}px`, top: `${y - 8}px`, width: `${b.w * view.z + 16}px`, height: `${b.h * view.z + 16}px` });
  }
  function bar() {
    tellWhere();
    drawPack();
    const list = [...selected].flatMap((id) => get(id) ?? []);
    if (!list.length && !live && areas.bar()) {
      barDrawn = '';
      return hideHandles();
    }
    delete at.bar.dataset.of;
    if (!list.length || reading || drawing || testing || covering || cropping || readOnly || live) {
      at.bar.style.display = 'none';
      hideHandles();
      return;
    }
    const tile = list[0];
    const one = list.length === 1;
    const toneLabels = ['Deep', 'Vivid', 'Pastel'] as const;
    const toneName = toneLabels[tile.tone] ?? 'Vivid';
    const button = (act: string, name: IconName, label: string) => `<button data-act="${act}" aria-label="${label}" title="${label}">${icon(name, 17)}</button>`;
    const html = `${HUE_NAMES.map((name, n) => `<button class="ut-dot" data-hue="${n}" aria-label="${name}" aria-pressed="${tile.hue === n}" title="${name}"><i style="--c:${HUES[n][tile.tone]}"></i></button>`).join('')}<button class="ut-tone" data-act="tone" aria-label="Tone: ${toneName}. Click to switch Deep, Vivid, Pastel" title="Tone: ${toneName}">${toneName}</button><hr>${
      one ? (tile.k === 'file' || tile.k === 'link' ? button('open', 'open', 'Open') : '') + (beside(tile).length ? button('pull', 'apart', 'Pull out') : '') : button('joinall', 'joined', 'Join into one shape') + button('area', 'area', 'Put in an area') + (list.length === 2 ? button('link', 'link', 'Link') : '')
    }${button('del', 'bin', 'Delete')}<button data-act="more" aria-label="More" title="More" aria-expanded="false">${icon('more', 17)}</button>`;
    if (html !== barDrawn) {
      at.bar.innerHTML = html;
      barDrawn = html;
    }
    const b = around(list);
    const [x, y] = toScreen(b.x, b.y);
    const [w, h] = [b.w * view.z, b.h * view.z];
    at.bar.style.display = 'flex';
    const [bw, bh] = [at.bar.offsetWidth, at.bar.offsetHeight];
    const left = Math.max(8, Math.min(W() - bw - 8, x + w / 2 - bw / 2));
    const covers = (top: number) => items.some((i) => {
      if (selected.has(i.id)) return false;
      const o = boxes.get(i.id)!;
      const [ox, oy] = toScreen(o.x, o.y);
      return overlaps({ x: left, y: top, w: bw, h: bh }, { x: ox, y: oy, w: o.w * view.z, h: o.h * view.z });
    });
    const whole = one ? around(group(tile)) : b;
    const [, wholeTop] = toScreen(0, whole.y);
    const [, wholeEnd] = toScreen(0, whole.y + whole.h);
    const top = [y - bh - 18, y + h + 38, wholeTop - bh - 18, wholeEnd + 38].find((v) => v > 58 && v + bh < H() - 62 && !covers(v)) ?? Math.max(58, Math.min(H() - bh - 70, y - bh - 18));
    at.bar.style.left = `${left}px`;
    at.bar.style.top = `${top}px`;
    if (!one || unstuck || tiny(b)) return hideHandles();
    const fixed = tile.k === 'table' || tile.k === 'board' || tile.lock;
    // Corners make it bigger, the middles of its sides begin an arrow. Where there is no room, or another note is joined, there is none.
    const taken_ = new Set(beside(tile).map((i) => touching(tile, i)?.s));
    at.frame.style.display = 'block';
    for (const el of at.frame.children as HTMLCollectionOf<HTMLElement>) {
      const { corner, pull: side } = el.dataset;
      const on = corner ? !fixed && !(tile.p?.s === 'r' && corner[1] === 'l') && (!coarse || corner === 'br' || Math.min(w, h) >= 84) : !tile.lock && !taken_.has(side as Side) && (side === 't' || side === 'b' ? w : h) >= (coarse ? 84 : 46);
      const [fx, fy] = corner ? [corner[1] === 'l' ? 0 : 1, corner[0] === 't' ? 0 : 1] : [side === 'l' ? 0 : side === 'r' ? 1 : 0.5, side === 't' ? 0 : side === 'b' ? 1 : 0.5];
      Object.assign(el.style, { display: on ? 'block' : 'none', left: `${x + fx * w}px`, top: `${y + fy * h}px` });
    }
    if (tile.k === 'table' || tile.k === 'board' || tile.lock) return [at.size, at.sizel].forEach((el) => { el.style.display = 'none'; });
    Object.assign(at.size.style, { display: 'block', left: `${x + w - 9}px`, top: `${y}px`, height: `${h}px` });
    Object.assign(at.sizel.style, { display: tile.p?.s === 'r' ? 'none' : 'block', left: `${x - 5}px`, top: `${y}px`, height: `${h}px` });
  }
  function moreMenu(tile: Tile): Menu {
    const spot = cell?.id === tile.id ? cell : null;
    const menu: Menu = [];
    const add = (name: IconName, label: string, act: string, hint?: string) => menu.push({ icon: name, label, hint, run: () => act_(act) });
    if ((tile.k === 'image' || tile.k === 'draw') && !tile.cap) add('text', 'Add a caption', 'cap', 'Enter');
    if (tile.k === 'image' && tile.ocr) add('text', 'Get its text', 'gettext');
    if (tile.k === 'image') {
      add('cards', tile.cover ? 'Change what is covered' : 'Cover parts to study', 'cover');
      menu.push({ icon: 'picture', label: 'Change the picture', run: () => undefined, more: () => [
        { icon: 'crop', label: 'Cut to size', run: () => startCovering(tile, true) },
        { icon: 'turn', label: 'Turn it', run: () => void remake(tile, { turn: true }) },
        { icon: 'near', label: 'Clean up a board or page', run: () => void remake(tile, { clear: true }) },
      ] });
    }
    if (tile.k === 'file' && tile.mime === 'application/pdf' && options.readPdf) menu.push({ icon: 'page', label: 'Lay out its pages', run: () => void layPages(tile.id) });
    if (tile.k === 'plot') {
      add('zoomOut', 'Show more of it', 'plotOut');
      add('zoomIn', 'Show less of it', 'plotIn');
    }
    if (tile.k === 'text') {
      add('text', 'Turn into plain words', 'toWords');
      add('list', 'Turn into a list', 'toList');
      add('numbers', 'Turn into numbers', 'toNumbers');
      add('tasks', 'Turn into tasks', 'toTasks');
      add('quote', 'Turn into a quote', 'toQuote');
      add('code', 'Turn into code', 'toCode');
      add('cards', 'Turn into study cards', 'toCards');
      if (linesOf(tile.html!).length > 1) add('board', 'Turn into a board', 'toBoard');
      if (/-&gt;|→/.test(tile.html!)) add('near', 'Turn into a diagram', 'toDiagram');
      if (graphIn(tile)) add('plot', 'Turn into a graph', 'toGraph');
    }
    if (tile.k === 'table') {
      if (spot) menu.push({ icon: 'columns', label: 'This column', more: () => columnMenu(tile, spot.c), run: () => undefined }, { icon: 'rows', label: 'This row', more: () => rowMenu(tile, spot.r), run: () => undefined });
      else {
        add('plus', 'Add a row', 'row');
        add('plus', 'Add a column', 'column');
      }
      if (tile.chart || chartSvg(tile.rows!, 420)) add('chart', tile.chart ? 'Show the table' : 'Show as a chart', 'chart');
    }
    if (tile.k === 'board') add('plus', 'Add a column', 'boardColumn');
    if (menu.length) menu.push('-');
    add('near', 'Find related', 'related', 'Space');
    add('copy', 'Duplicate', 'duplicate', 'Ctrl D');
    menu.push({ icon: 'out', label: 'Export this', run: () => { closeMenu(); dropFrom(at.bar.querySelector<HTMLElement>('[data-act="more"]')!, exportMenu()); } });
    return menu;
  }
  function act_(act: string) {
    const tile = get([...selected][0] ?? '');
    if (!tile) return;
    const spot = cell?.id === tile.id ? cell : null;
    switch (act) {
      case 'tone': return cycleTone();
      case 'open': return openTile(tile);
      case 'fold': return unfold(tile);
      case 'del': return remove([...selected], alongAreas());
      case 'cap': return start(tile);
      case 'cover': return startCovering(tile);
      case 'related': return openFind('', tile);
      case 'duplicate': return duplicate([tile]);
      case 'link': return addLink_(...([...selected].map((id) => get(id)!) as [Tile, Tile]));
      case 'area': return areas.around([...selected].map((id) => get(id)!));
      case 'joinall': return joinAll([...selected].map((id) => get(id)!));
      case 'gettext': return void newText(clean(fromMarkdown(tile.ocr!)), { join: { to: tile, side: 'r' }, done: true });
      case 'pull': {
        pull(tile);
        const b = boxes.get(tile.id)!;
        [tile.x, tile.y] = freeSpot(b.x + b.w + 48, b.y, b.w, b.h);
        commit();
        bringIn(tile);
        return toast('Pulled out', true);
      }
      case 'lock': {
        const locked = !group(tile).some((i) => i.lock);
        group(tile).forEach((i) => { if (locked) i.lock = true; else delete i.lock; });
        return commit();
      }
      case 'toWords':
      case 'toList':
      case 'toNumbers':
      case 'toQuote':
      case 'toCode':
      case 'toCards': {
        const lines = [...toDom(tile.html!).querySelectorAll('div,li,h1,h2,h3,blockquote')].filter((el) => !el.querySelector('div,li') && el.textContent!.trim());
        const first = lines[0];
        const titled = lines.length > 1 && /^(DIV|H\d)$/.test(first.tagName) && isTitle(first.textContent!);
        const rest = titled ? lines.slice(1) : lines;
        const all = (tag: string) => rest.map((el) => `<${tag}>${el.innerHTML}</${tag}>`).join('');
        tile.html = clean((titled ? first.outerHTML : '') + (act === 'toList' ? `<ul>${all('li')}</ul>` : act === 'toNumbers' ? `<ol>${all('li')}</ol>` : act === 'toQuote' ? all('blockquote') : act === 'toCode' ? rest.map((el) => `<div><code>${esc(el.textContent)}</code></div>`).join('') : act === 'toCards' ? rest.map((el) => (/::/.test(el.textContent!) ? `<div>${el.innerHTML}</div>` : `<div>${el.innerHTML} :: </div>`)).join('') : all('div')));
        changed(tile);
        if (act === 'toCards') editDoc(tile);
        return;
      }
      case 'toTasks':
      case 'toBoard': {
        const from = toDom(tile.html!);
        const lines = linesOf(tile.html!);
        const top = from.firstElementChild;
        const title = top && !/^(UL|OL)$/.test(top.tagName) ? lines.shift()! : '';
        const done = [...from.querySelectorAll('.tasks li.done')].map((li) => li.textContent!.trim());
        if (act === 'toTasks') tile.html = (title && `<div>${esc(title)}</div>`) + `<ul class="tasks">${lines.map((line) => `<li${done.includes(line) ? ' class="done"' : ''}>${esc(line)}</li>`).join('')}</ul>`;
        else {
          delete tile.html;
          Object.assign(tile, { k: 'board', title, tone: 2, cols: [{ n: 'To do', cards: lines.filter((line) => !done.includes(line)) }, { n: 'Doing', cards: [] }, { n: 'Done', cards: done }] });
        }
        return changed(tile);
      }
      case 'chart': if (tile.chart) delete tile.chart; else tile.chart = true; break;
      case 'showAll': delete tile.only; break;
      case 'plotOut': tile.plot!.r = Math.min(1e6, tile.plot!.r * 2); break;
      case 'plotIn': tile.plot!.r = Math.max(0.01, tile.plot!.r / 2); break;
      case 'toGraph': {
        const plot = graphIn(tile)!;
        make({ k: 'plot', plot, ar: 1.5, w: 360, hue: tile.hue, p: { id: tile.id, s: 'r', o: 0 } });
        return commit();
      }
      case 'toDiagram': return diagram(tile);
      case 'copyCode': {
        const lines = [...toDom(tile.html!).querySelectorAll('div > code:only-child')].map((el) => el.textContent!.replace(/\u00a0/g, ' '));
        return void navigator.clipboard.writeText(lines.join('\n')).then(() => toast('Code copied'), () => toast('This browser does not allow copying from here'));
      }
      case 'row': tile.rows!.splice(spot ? spot.r + 1 : tile.rows!.length, 0, tile.rows![0].map(() => '')); break;
      case 'column': addColumn(tile, spot ? spot.c + 1 : tile.rows![0].length); break;
      case 'boardColumn': tile.cols!.splice(Math.max(1, tile.cols!.length - 1), 0, { n: 'New column', cards: [] }); break;
      default: return;
    }
    changed(tile);
  }
  for (const el of [at.bar, at.fmt, at.lbar]) listen(el, 'pointerdown', (e: PointerEvent) => e.preventDefault());
  let toolsDrawn = '';
  function tools() {
    const sharing_ = options.share?.() ?? null;
    const { bg, gridStyle } = readPageStyle();
    const due = Math.min(settings.aDay, studyCards().filter(({ memory }) => isDue(memory)).length);
    const styleBtn = readOnly ? '' : `<button data-tool="style" aria-label="Page background and grid" title="Background, grid & colors" aria-expanded="false"><i class="ut-swatch-dot" style="background:${esc(bg)}"></i><span>Style</span>${gridStyle !== 'none' ? '<em>•</em>' : ''}</button>`;
    const moreBtn = `<button data-tool="more" aria-label="Page options" title="More page options" aria-expanded="false">${icon('more', 17)}</button>`;
    const html = `${studyCards().length && !readOnly ? `<button data-tool="study" title="${due ? `${due} card${due === 1 ? '' : 's'} ready, about ${Math.max(1, Math.round(due / 3))} minute${due < 5 ? '' : 's'}` : 'Study the cards on this page'}">${icon('cards', 17)}${due ? `${due} to study` : 'Study'}</button><hr>` : ''}${styleBtn}<button data-tool="find" aria-label="Find" title="Find  Ctrl K">${icon('find', 17)}</button><button data-tool="export" aria-label="Export" title="Export" aria-expanded="false">${icon('out', 17)}</button>${!toolbar && sharing_ ? `<button data-tool="share" aria-label="Share" title="${sharing_.on ? 'Others can read this note' : 'Share'}">${icon('go', 17)}${sharing_.on ? 'Shared' : ''}</button>` : ''}${readOnly ? '' : moreBtn}`;
    if (html === toolsDrawn) return;
    toolsDrawn = html;
    at.tools.innerHTML = html;
  }

  function renderStylePop() {
    const { bg, gridStyle, gridSize, snap, itemColorMode } = readPageStyle();
    const activeColorMode: ItemColorMode = itemColorMode ?? options.notebookStyle?.()?.itemColorMode ?? 'smart';
    const lightSurfaces = NOTE_SURFACES.filter((s) => s.group === 'light');
    const darkSurfaces = NOTE_SURFACES.filter((s) => s.group === 'dark');
    const swatchBtn = (s: typeof NOTE_SURFACES[number]) =>
      `<button type="button" class="ut-sp-sw" data-sp-bg="${s.value}" aria-label="${s.label}" title="${s.label}" aria-pressed="${bg.toLowerCase() === s.value}"><i style="background:${s.value}"></i></button>`;
    const gridBtns = GRID_STYLES.map((g) =>
      `<button type="button" class="ut-sp-chip" data-sp-grid="${g.id}" aria-pressed="${gridStyle === g.id}">${g.label}</button>`,
    ).join('');
    const sizeBtns = GRID_SIZES.map((s) =>
      `<button type="button" class="ut-sp-chip" data-sp-size="${s.size}" aria-pressed="${gridSize === s.size}">${s.label}</button>`,
    ).join('');
    const colorModes: Array<[ItemColorMode, string]> = [
      ['smart', 'Contrast mix'],
      ['single', 'One color'],
      ['by-kind', 'By type'],
      ['palette', 'Custom pool'],
    ];
    const modeBtns = colorModes.map(([id, label]) =>
      `<button type="button" class="ut-sp-chip" data-sp-cm="${id}" aria-pressed="${activeColorMode === id}">${label}</button>`,
    ).join('');

    at.stylePop.innerHTML = `
      <div class="ut-sp-sec">
        <div class="ut-sp-head"><span>Background</span><label class="ut-sp-custom" title="Custom color"><input type="color" value="${/^#[0-9a-f]{6}$/i.test(bg) ? bg : '#d3e2e1'}" data-sp-hex aria-label="Custom background hex color"><span>Custom</span></label></div>
        <div class="ut-sp-grid">${lightSurfaces.map(swatchBtn).join('')}${darkSurfaces.map(swatchBtn).join('')}</div>
      </div>
      <div class="ut-sp-sec">
        <div class="ut-sp-head"><span>Grid</span><div class="ut-sp-inline">${sizeBtns}<button type="button" class="ut-sp-chip" data-sp-snap aria-pressed="${snap}">Snap</button></div></div>
        <div class="ut-sp-chips">${gridBtns}</div>
      </div>
      <div class="ut-sp-sec">
        <div class="ut-sp-head"><span>New tile colors</span>${options.onOpenNotebookStyle ? '<button type="button" class="ut-sp-link" data-sp-rules>Notebook rules…</button>' : ''}</div>
        <div class="ut-sp-chips">${modeBtns}</div>
        ${items.length ? '<button type="button" class="ut-sp-action" data-sp-recolor>Recolor tiles to fit surface</button>' : ''}
      </div>
    `;
  }

  function openStylePop(button: HTMLElement) {
    const wasOpen = at.stylePop.style.display === 'block';
    closeMenu();
    if (wasOpen) return;
    renderStylePop();
    at.stylePop.style.display = 'block';
    button.setAttribute('aria-expanded', 'true');
    const b = inPage(button.getBoundingClientRect());
    const pw = at.stylePop.offsetWidth || 300;
    const ph = at.stylePop.offsetHeight || 320;
    at.stylePop.style.left = `${Math.max(8, Math.min(W() - pw - 8, b.x + b.w - pw))}px`;
    at.stylePop.style.top = `${Math.max(8, Math.min(H() - ph - 8, b.y + b.h + 8))}px`;
  }

  listen(at.stylePop, 'click', (e: MouseEvent) => {
    const btn = (e.target as Element).closest<HTMLElement>('button');
    if (!btn) return;
    e.stopPropagation();
    const d = btn.dataset;
    const look = arrows.chip(d);
    const line = pickedLine();
    if (look && line) {
      arrows.change(line, look);
      at.stylePop.innerHTML = arrows.popHtml(pickedLine()!);
      return;
    }
    if (d.spBg) setPageStyle({ bg: d.spBg });
    if (d.spGrid) setPageStyle({ gridStyle: d.spGrid as GridStyleId });
    if (d.spSize) setPageStyle({ gridSize: Number(d.spSize) });
    if (d.spSnap !== undefined) setPageStyle({ snap: !readPageStyle().snap });
    if (d.spCm) setPageStyle({ itemColorMode: d.spCm as ItemColorMode });
    if (d.spRecolor !== undefined) recolorAllTiles();
    if (d.spRules !== undefined) {
      closeMenu();
      options.onOpenNotebookStyle?.();
    }
  });
  listen(at.stylePop, 'input', (e: Event) => {
    const inp = (e.target as Element).closest<HTMLInputElement>('input[data-sp-hex]');
    if (inp) setPageStyle({ bg: inp.value });
  });
  /** Colours, thin and thick, a highlighter and a rubber. The colours belong to whichever of the two is in hand. */
  const penBar = () => `${(pen.marker ? MARKER_COLOURS : PEN_COLOURS).map((colour, n) => `<button class="ut-dot" data-pen="${n}" aria-label="${PEN_NAMES[n]}" title="${PEN_NAMES[n]}" aria-pressed="${!rubber && pen.colour === n}"><i style="--c:${colour}"></i></button>`).join('')}<hr>${
    [[2.5, 'Thin'], [5, 'Thick']].map(([w, label]) => `<button data-width="${w}" aria-label="${label}" title="${label}" aria-pressed="${pen.width > 3 === +w > 3}"><i class="ut-wide" style="height:${w}px"></i></button>`).join('')}<hr><button data-kind="marker" aria-label="Highlighter" title="Highlighter" aria-pressed="${pen.marker && !rubber}">${icon('mark', 17)}</button><button data-kind="rubber" aria-label="Rubber" title="Rubber" aria-pressed="${rubber}">${icon('rubber', 17)}</button><hr><button data-new="done" class="on">Done</button>`;
  function dock() {
    const all: [string, IconName, string][] = [['text', 'pen', 'Write'], ['tasks', 'tasks', 'Tasks'], ['board', 'board', 'Board'], ['table', 'table', 'Table'], ['maths', 'maths', 'Maths'], ['file', 'picture', 'Picture or file'], ['draw', 'draw', 'Draw'], ['arrow', 'arrow', 'Arrow'], ['area', 'area', 'Area']];
    at.dock.style.display = readOnly ? 'none' : 'flex';
    at.dock.innerHTML = testing ? `<button data-new="reveal">${icon('open')}<b>Show all</b></button><button data-new="tested" class="on">Done</button>`
      : covering ? `${options.findWords ? `<button data-new="suggest">${icon('text')}<b>Cover the words</b></button>` : ''}<button data-new="covered" class="on">Done covering</button>`
      : cropping ? '<span class="ut-say">Drag over what to keep</span><button data-new="covered">Cancel</button>'
      : several ? '<span class="ut-say">Tap notes, or drag around them</span><button data-new="picked" class="on">Done</button>'
      : arrows.drawing() ? '<span class="ut-say">Drag an arrow</span><button data-new="unarrow">Cancel</button>'
      : areas.framing() ? '<span class="ut-say">Drag around what belongs together</span><button data-new="unframe">Cancel</button>'
      : drawing ? penBar() : all.map(([key, name, label]) => `<button data-new="${key}" aria-label="${label}" title="${label}">${icon(name)}<span>${label}</span></button>`).join('');
  }
  const SHORTCUTS: [string, [string, string][]][] = [
    ['The page', [['Start a note', coarse ? 'Tap the pen, or drag it where you want it' : 'Just type'], ['Place something new', 'Drag it out of the bar'], ['What can I do here', coarse ? 'Hold a finger there' : 'Right-click'], ['Find, or do anything', 'Ctrl K'], ['Move the page', coarse ? 'Drag it' : 'Drag with the right button, or Space and drag'], ['Zoom', coarse ? 'Two fingers' : 'Ctrl and scroll, or Ctrl + and -'], ['Fit everything', 'Shift 1'], ['Go to what is selected', 'Shift 2'], ...(coarse ? [] : [['Move around with the map', 'Drag its frame, or press where to go'] as [string, string]]), ['Real size', 'Shift 0'], ['Undo, redo', 'Ctrl Z, Ctrl Shift Z']]],
    ['Notes', [['Join two', 'Push them together'], ['Put them close, not joined', 'Ctrl while dragging'], ['Add one joined', coarse ? 'Tap beside an edge, twice' : 'Click beside an edge'], ['Separate, or add between', coarse ? 'Tap a seam' : 'Rest on a seam'], ['Slide one along', coarse ? 'Tap it, then drag' : 'Click it, then drag. Or drag the scissors'], ['Pull one out', coarse ? 'Tap it, then drag it away' : 'Click it, then drag it away'], ['Or shake it loose', 'Drag it quickly from side to side'], ['Send it off', 'Throw it'], ['Delete it', 'Drag it down to Delete'], ['Put it back while dragging', 'Esc'], ['Link two', 'Press one, drag a dot on its side to the other'], ['Make one bigger', 'Press it, drag a corner'], ['Draw an arrow', 'Drag a dot on a side, or Arrow, then drag'], ['Point it elsewhere', 'Press it, drag an end'], ['Copy one', 'Alt and drag, or Ctrl D'], ['Nudge', 'Arrows, Shift for more'], ['Walk to the next one', 'Ctrl and arrows'], ['Select several', coarse ? 'Hold the page, Select several' : 'Drag around them, or Shift click'], ['See what is related', 'Space']]],
    ['Areas', [['Put notes in one', 'Area, then drag around them'], ['Move it with its notes', 'Drag its name'], ['Name it', 'Press its name twice'], ['Pull a side in or out', 'Press the area, drag the side'], ['Reshape it', 'Drag a corner'], ['Add a corner', 'Pull the dot between two'], ['Remove a corner', coarse ? 'Tap it twice' : 'Double-click it'], ...(coarse ? [] : [['Resize it all', 'Shift and drag a corner'] as [string, string]])]],
    ['Writing', [['Everything you can add', '/'], ['Next note, joined below', 'Ctrl Enter'], ['Split the note here', 'Ctrl Shift Enter'], ['Move the line', 'Alt and up or down'], ['Heading, list, tasks', '#  -  []'], ['Bold, italic', '**text**  *text*'], ['Highlight', '==text=='], ['Important, ask about', '==!text==  ==?text=='], ['A box', '! and a space'], ['Formula', '$x^2/2$'], ['Chemistry', '$\\ce{H2O}$'], ['Work out a sum', '12*4.5='], ['Link to a page', '[['], ['Undo what was turned into something', 'Backspace right after']]],
    ['Tasks and study', [['Due day and time', '@fri 3pm 45m'], ['Study card', 'Question :: Answer'], ['A gap to fill', '==word==']]],
  ];
  if (toolbar) {
    listen(at.tools, 'click', (e: MouseEvent) => pressed(e));
    // A press anywhere else in the app closes an open menu too.
    listen(document, 'pointerdown', (e: PointerEvent) => {
      if (!root.contains(e.target as Node) && !(e.target as Element).closest?.('[aria-expanded]')) closeMenu();
    });
  }
  listen(root, 'click', (e: MouseEvent) => {
    // Links are followed by the page itself, or a drag that starts on one would open it.
    const link = (e.target as Element).closest<HTMLAnchorElement>('.ut-doc a');
    if (link) {
      e.preventDefault();
      if (readOnly || (live?.contains(link) && (e.ctrlKey || e.metaKey))) follow_(link);
    }
    pressed(e);
  });
  /* Resting on a link to a page shows how that page begins. */
  let peekTimer = 0;
  listen(root, 'pointerover', (e: PointerEvent) => {
    const link = (e.target as Element).closest?.<HTMLAnchorElement>('a[href^="undone:page/"]');
    clearTimeout(peekTimer);
    if (!link || e.pointerType === 'touch' || (live?.contains(link) && !e.ctrlKey)) return void (at.peek.style.display = 'none');
    peekTimer = window.setTimeout(() => void (async () => {
      await loadOthers();
      const [, id, tile] = (link.getAttribute('href') ?? '').match(PAGE_LINK) ?? [];
      const page = others?.find((one) => one.id === id);
      if (!page || !link.isConnected || !link.matches(':hover')) return;
      const list = tile ? page.tiles.filter((i) => i.id === tile) : [...page.tiles].sort((a, b) => a.y - b.y || a.x - b.x).slice(0, 3);
      at.peek.innerHTML = `<small>${esc(page.name)}</small>${list.map((i) => { const [first = '', ...more] = tileWords(i).split('\n').filter(Boolean); return `<b>${esc(first.slice(0, 80))}</b>${esc(more.join(' ').slice(0, 160))}`; }).map((html) => `<p>${html}</p>`).join('') || '<p>Nothing on it yet</p>'}`;
      at.peek.style.display = 'block';
      const box = inPage(link.getBoundingClientRect());
      const [w, h] = [at.peek.offsetWidth, at.peek.offsetHeight];
      Object.assign(at.peek.style, { left: `${Math.max(8, Math.min(W() - w - 8, box.x))}px`, top: `${box.y + box.h + 8 + h > H() ? Math.max(8, box.y - h - 8) : box.y + box.h + 8}px` });
    })(), 450);
  });
  function pressed(e: MouseEvent) {
    const button = (e.target as Element).closest<HTMLElement>('button');
    if (!button) return;
    const d = button.dataset;
    if (at.bar.contains(button) && areas.chosen()) return areas.act(button);
    if (d.style) return style(d.style as Style);
    if (d.hue !== undefined) return recolour(+d.hue);
    if (d.add !== undefined) return addCard(own(button)!, +d.add);
    if (d.act) {
      if (d.act === 'more') return dropFrom(button, only() ? moreMenu(only()!) : groupMenu());
      const id = button.closest<HTMLElement>('.ut-tile')?.dataset.id;
      if (id) selected = new Set([id]);
      stopTyping();
      return act_(d.act);
    }
    if (d.page) return options.openPage?.(d.page);
    if (d.pen || d.width || d.kind) {
      if (d.pen) { pen = { ...pen, colour: +d.pen }; rubber = false; }
      if (d.width) pen = { ...pen, width: +d.width };
      if (d.kind === 'marker') { pen = { ...pen, marker: rubber || !pen.marker, colour: 0 }; rubber = false; }
      if (d.kind === 'rubber') rubber = !rubber;
      return dock();
    }
    if (d.z) {
      if (d.z === 'map') {
        mapOn = !mapOn;
        try {
          localStorage.setItem('undone_notes_map', mapOn ? 'on' : 'off');
        } catch { /* Then only until the page closes. */ }
        drawMap();
        mapView();
      } else if (d.z === 'fit') show(items);
      else zoomAt(W() / 2, H() / 2, d.z === 'in' ? 1.3 : 1 / 1.3);
      return;
    }
    if (button === at.cut || button === at.slip) {
      if (Date.now() - slidAt < 60) return;
      const now = hinted;
      hint(null);
      if (!now || !('cut' in now)) return;
      if (button === at.cut) cut(now.cut);
      else newText('', { spot: now });
      return;
    }
    if (button === at.lost) return show(items);
    if (button === at.quote) return noteDown();
    if (button === at.snip) return cutLink(at.snip.dataset.key!);
    if (d.linePaint !== undefined) { const line = pickedLine(); return line ? arrows.change(line, { paint: d.linePaint === '' ? undefined : +d.linePaint }) : undefined; }
    if (d.line) return lineAct(d.line, button);
    if (button.classList.contains('ut-x')) return closeOver();
    if (d.tool) {
      stopTyping();
      if (d.tool === 'style') return openStylePop(button);
      if (d.tool === 'tidy') flow(tidy, { time: 420 });
      if (d.tool === 'find') openFind('');
      if (d.tool === 'study') openStudy();
      if (d.tool === 'share') options.share?.()?.open();
      if (d.tool === 'export') {
        const others_ = !toolbar ? options.share?.() : null;
        dropFrom(button, [...(others_ ? [{ icon: 'go' as const, label: others_.on ? 'Change who can read it' : 'Let others read it', run: others_.open }, '-' as const] : []), ...exportMenu()]);
      }
      if (d.tool === 'more') {
        dropFrom(button, [
          { icon: 'tidy', label: 'Tidy up', run: () => flow(tidy, { time: 420 }) },
          { icon: 'fit', label: 'Fit everything', hint: 'Shift 1', run: () => show(items) },
          ...(options.onOpenNotebookStyle ? [{ icon: 'palette' as const, label: 'Notebook color rules…', run: () => options.onOpenNotebookStyle?.() }] : []),
          '-',
          { icon: 'help', label: 'Keyboard shortcuts', hint: '?', run: openHelp },
        ]);
      }
      if (d.tool === 'help') openHelp();
      return;
    }
    if (!d.new || Date.now() - carried < 350) return;
    stopTyping();
    mouse = [W() / 2 - 150, H() * 0.28];
    create(d.new);
  }
  function create(kind: string) {
    if (kind === 'done') endDrawing();
    if (kind === 'tested') test(false);
    if (kind === 'reveal') at.world.querySelectorAll('.ut-cov, .ut-mask').forEach((el) => el.classList.add('seen'));
    if (kind === 'covered') stopCovering();
    if (kind === 'suggest') void suggestCovers();
    if (kind === 'text') newText();
    if (kind === 'tasks') { newText(); style('tasks'); }
    if (kind === 'board') into(newBoard(), '.ut-strip');
    if (kind === 'table') into(newTable(blankTable()), 'td');
    if (kind === 'maths') { newText(); newMaths(); }
    if (kind === 'file') at.file.click();
    if (kind === 'draw') startDrawing();
    if (kind === 'unframe') areas.stopFraming();
    if (kind === 'unarrow') arrows.stop();
    if (kind === 'arrow') arrows.start();
    if (kind === 'picked') stopPicking();
    if (kind === 'area') {
      if (selected.size > 1) areas.around([...selected].map((id) => get(id)!));
      else areas.startFraming();
    }
    if (kind === 'plot') {
      const made = make({ k: 'plot', plot: readPlot('x^2')!, ar: 1.5, w: 360 });
      commit();
      field(tileEls.get(made.id)!.querySelector<HTMLElement>('.ut-formula'), true);
    }
  }

  /* ---------- a menu for every place ---------- */
  const THINGS: [string, IconName, string][] = [['text', 'pen', 'Write'], ['tasks', 'tasks', 'Tasks'], ['table', 'table', 'Table'], ['board', 'board', 'Board'], ['maths', 'maths', 'Maths'], ['plot', 'plot', 'Graph'], ['file', 'picture', 'Picture or file'], ['draw', 'draw', 'Draw'], ['arrow', 'arrow', 'Arrow'], ['area', 'area', 'Area']];
  let copied: { text: string; ours: string } | null = null;
  let pasting = false;
  async function pasteAt(point: [number, number]) {
    // Reading a large picture takes a moment. Pressing again meanwhile would paste it twice.
    if (pasting) return;
    pasting = true;
    const here = toWorld(...point);
    const wait = window.setTimeout(() => toast('Pasting…'), 250);
    const data = new DataTransfer();
    const keys = coarse ? 'This browser does not allow pasting from here' : 'Point where it should go and press Ctrl V';
    try {
      for (const item of await navigator.clipboard.read()) for (const type of item.types) {
        const blob = await item.getType(type).catch(() => null);
        if (!blob) continue;
        if (type.startsWith('image/')) {
          if (!data.files.length) data.items.add(new File([blob], 'Picture.png', { type }));
        } else if (/^text\/(plain|html)$/.test(type)) data.setData(type, await blob.text());
      }
    } catch {
      return toast(keys);
    } finally {
      pasting = false;
      clearTimeout(wait);
    }
    if (off.signal.aborted) return;
    // Files copied from a folder are only handed over to the keys.
    if (!data.files.length && !data.getData('text/plain').trim()) return toast(keys);
    hideToast();
    // The clipboard forgets our own kind of copy, so it is remembered here.
    const same = (text: string) => text.replace(/\s+/g, ' ').trim();
    if (copied && !data.files.length && same(copied.text) === same(data.getData('text/plain'))) data.setData('application/x-undone', copied.ours);
    pasteOnPage(data, new Event('paste', { cancelable: true }), here);
  }
  /** What can be done right here: on the page, by an edge, on a seam, on a note or on several. */
  function placeMenu(e: { clientX: number; clientY: number; target: EventTarget | null }, touch = false) {
    const t = e.target as Element;
    const id = t.closest<HTMLElement>('.ut-tile')?.dataset.id;
    const td = t.closest<HTMLElement>('td[data-r]');
    stopTyping();
    closeMenu();
    hint(null);
    const point = local(e);
    const where = { x: point[0] + 2, y: point[1] + 2, above: point[1] - 2 };
    const spot = hintAt(e, touch);
    const at_ = (kind: string, dock_: Spot | null) => () => {
      mouse = point;
      last = null;
      joinNext = dock_;
      create(kind);
    };
    const line = t.closest<SVGElement>('[data-link]')?.dataset.link;
    if (line && pickedLine(line)) {
      selected.clear();
      pickedLink = line;
      render();
      return openMenu(lineMenu(line), where);
    }
    if (!touch && inPack(e) && (!id || selected.has(id))) return openMenu(groupMenu(), where);
    if (spot && 'cut' in spot) {
      return openMenu([
        { icon: 'plus', label: 'Add between', run: () => void newText('', { spot }) },
        { icon: 'swap', label: 'Swap the two', run: () => swap(spot.cut) },
        ...(spot.cut.every((i) => i.k === 'text') ? [{ icon: 'joined' as const, label: 'Merge into one note', run: () => merge(spot.cut) }] : []),
        { icon: 'cut', label: 'Separate', run: () => cut(spot.cut) },
      ], where);
    }
    if (spot) {
      return openMenu([
        ...THINGS.filter(([kind]) => kind !== 'draw' && kind !== 'area' && kind !== 'arrow').map(([kind, name, label]): MenuItem => ({ icon: name, label, run: at_(kind, spot) })),
        '-', { icon: 'paste', label: 'Paste', hint: 'Ctrl V', run: () => void pasteAt(point) },
      ], where);
    }
    const card = t.closest<HTMLElement>('.ut-card');
    const title = t.closest<HTMLElement>('.ut-ct');
    if (id && get(id) && !far() && selected.size < 2 && (card || title)) {
      selected = new Set([id]);
      render();
      return openMenu(card ? cardMenu(get(id)!, +card.dataset.col!, +card.dataset.n!) : boardColumnMenu(get(id)!, +title!.dataset.ct!), where);
    }
    const task = t.closest<HTMLElement>('.tasks li');
    if (task && id && get(id)?.k === 'text' && !far() && selected.size < 2) {
      selected = new Set([id]);
      return openMenu(taskMenu(task), where);
    }
    if (id && get(id)) {
      if (!selected.has(id)) selected = new Set([id]);
      pickedLink = null;
      cell = td ? { id, r: +td.dataset.r!, c: +td.dataset.c! } : null;
      render();
      return openMenu(selected.size > 1 ? groupMenu() : noteMenu(get(id)!), where);
    }
    const area = areas.at(t);
    if (area) {
      areas.choose(area.id);
      if (t.closest('.ut-tab')) return openMenu(areas.menu(area), where);
    }
    openMenu([
      { icon: 'pen', label: 'Write here', hint: 'Double-click', run: at_('text', null) },
      { icon: 'plus', label: 'Add', more: () => THINGS.slice(1).map(([kind, name, label]) => ({ icon: name, label, run: at_(kind, null) })), run: () => undefined },
      { icon: 'paste', label: 'Paste', hint: 'Ctrl V', run: () => void pasteAt(point) },
      ...(area ? ['-' as const, ...areas.menu(area)] : items.length ? [
        '-' as const,
        { icon: 'tidy' as const, label: 'Tidy up', run: () => void tidy() },
        { icon: 'joined' as const, label: 'Select everything', hint: 'Ctrl A', run: pickAll },
        ...(touch ? [{ icon: 'done' as const, label: 'Select several', run: startPicking }] : []),
        { icon: 'fit' as const, label: 'Fit everything', hint: 'Shift 1', run: () => show(items) },
        ...(studyCards().length ? [{ icon: 'cards' as const, label: 'Test me on the page', run: () => test(true) }] : []),
      ] : []),
    ], where);
  }
  const colours = (): Menu => HUE_NAMES.map((label, n) => ({ label, swatch: n, run: () => recolour(n) }));
  const copyPicked: MenuItem = { icon: 'copy', label: 'Copy', hint: 'Ctrl C', run: () => { document.execCommand('copy'); } };
  function noteMenu(tile: Tile): Menu {
    const act = (name: IconName, label: string, what: string, hint_?: string): MenuItem => ({ icon: name, label, hint: hint_, run: () => act_(what) });
    const [special] = [moreMenu(tile).slice(0, -3)];
    if (special.at(-1) === '-') special.pop();
    return [
      ...(tile.k === 'file' || tile.k === 'link' ? [act('open', 'Open', 'open')] : tile.said ? [act('text', 'Pick out its words', 'open')] : []),
      ...colours(), '-',
      ...(tile.k === 'text' && special.length ? [{ icon: 'heading' as const, label: 'Turn into', more: () => special.map((i) => (i === '-' ? i : { ...i, label: i.label.replace(/^Turn into (an? )?/, '').replace(/^./, (c) => c.toUpperCase()) })), run: () => undefined }] : special),
      ...(special.length && tile.k !== 'text' ? ['-' as const] : []),
      ...(coarse ? [{ icon: 'done' as const, label: 'Select more', run: startPicking }] : []),
      { icon: 'link', label: 'Link to…', run: () => startLinking([tile]) },
      ...(beside(tile).length ? [act('apart', 'Pull out', 'pull')] : []),
      act('area', 'Put in an area', 'area'),
      ...(tile.lesson?.link ? [{ icon: 'play' as const, label: 'Go to the lesson', run: () => location.assign(tile.lesson!.link!) }] : []), '-',
      copyPicked,
      act('copy', 'Duplicate', 'duplicate', 'Ctrl D'),
      { icon: 'more', label: 'More', run: () => undefined, more: () => [
        act('near', 'Find related', 'related', 'Space'),
        act('lock', group(tile).some((i) => i.lock) ? 'Unlock' : 'Lock in place', 'lock'),
        ...(options.address ? [{ icon: 'link' as const, label: 'Copy a link to this', run: () => void copyAddress(tile.id) }] : []),
        ...sending(() => group(tile)),
        { icon: 'out', label: 'Export this', more: exportMenu, run: () => undefined },
      ] },
      '-', { ...act('bin', 'Delete', 'del', 'Del'), danger: true },
    ];
  }
  /** Moving is for the whole shape: half of a joined thing means little elsewhere. */
  const sending = (list: () => Tile[]): MenuItem[] => (options.send ? [
    { icon: 'go', label: 'Move to a page', more: () => toPages(list, true), run: () => undefined },
    { icon: 'page', label: 'Copy to a page', more: () => toPages(list, false), run: () => undefined },
  ] : []);
  /** Each joined shape counts as one thing. Locked ones are not moved. */
  function lineUp(how: 'left' | 'middle' | 'right' | 'top' | 'centre' | 'bottom' | 'across' | 'down') {
    const shapes = [...new Set([...selected].map((id) => rootOf(get(id)!)))].filter((top) => !group(top).some((i) => i.lock)).map((top) => ({ top, b: around(group(top)) }));
    if (shapes.length < 2) return toast('There is nothing to line up with');
    const f = frameOf(shapes.map(({ b }) => b));
    flow(() => {
      if (how === 'across' || how === 'down') {
        const [at_, long] = how === 'across' ? ['x', 'w'] as const : ['y', 'h'] as const;
        shapes.sort((one, two) => one.b[at_] - two.b[at_]);
        // Even gaps in the same room, or small ones when there is no room.
        const gap = Math.max(16, (f[long] - shapes.reduce((sum, { b }) => sum + b[long], 0)) / (shapes.length - 1));
        let next = f[at_];
        for (const { top, b } of shapes) {
          top[at_] += Math.round(next - b[at_]);
          next += b[long] + gap;
        }
      } else for (const { top, b } of shapes) {
        if (how === 'left') top.x += f.x - b.x;
        if (how === 'right') top.x += f.x + f.w - b.x - b.w;
        if (how === 'middle') top.x += Math.round(f.x + f.w / 2 - b.x - b.w / 2);
        if (how === 'top') top.y += f.y - b.y;
        if (how === 'bottom') top.y += f.y + f.h - b.y - b.h;
        if (how === 'centre') top.y += Math.round(f.y + f.h / 2 - b.y - b.h / 2);
      }
      commit();
    });
  }
  function lockAll() {
    const all = new Set([...selected].flatMap((id) => group(get(id)!)));
    const locked = ![...all].some((i) => i.lock);
    all.forEach((i) => { if (locked) i.lock = true; else delete i.lock; });
    commit();
    toast(locked ? 'Locked in place' : 'Unlocked', true);
  }
  const groupMenu = (): Menu => [
    { icon: 'joined', label: 'Join into one shape', run: () => act_('joinall') },
    { icon: 'area', label: 'Put in an area', run: () => act_('area') },
    ...(selected.size === 2 ? [{ icon: 'link' as const, label: 'Link', run: () => { const [a, b] = [...selected].map((one) => get(one)!); addLink_(a, b); } }] : [{ icon: 'link' as const, label: 'Link all to…', run: () => startLinking([...selected].map((one) => get(one)!)) }]),
    { icon: 'tidy', label: 'Tidy these', run: () => tidy([...selected].map((one) => get(one)!)) },
    { icon: 'rows', label: 'Line up', run: () => undefined, more: () => ([['left', 'Left sides'], ['middle', 'Middles, in a column'], ['right', 'Right sides'], ['top', 'Tops'], ['centre', 'Middles, in a row'], ['bottom', 'Bottoms'], ['across', 'Even gaps across'], ['down', 'Even gaps down']] as const).map(([how, label]) => ({ label, run: () => lineUp(how) })) },
    ...colours(), '-',
    copyPicked,
    { icon: 'copy', label: 'Duplicate', hint: 'Ctrl D', run: () => duplicate([...selected].map((one) => get(one)!), undefined, alongAreas()) },
    { icon: 'lock', label: [...selected].some((one) => get(one)!.lock) ? 'Unlock' : 'Lock in place', run: lockAll },
    ...sending(() => [...selected].map((one) => get(one)!)),
    { icon: 'out', label: 'Export these', more: exportMenu, run: () => undefined },
    '-', { icon: 'bin', label: 'Delete', hint: 'Del', danger: true, run: () => act_('del') },
  ];
  const menuHere = (t: Element) => !(readOnly || !(t.closest('.ut-stage') || at.size.contains(t) || at.sizel.contains(t) || at.seam.contains(t)) || live?.contains(t) || drawing || arrows.drawing() || areas.framing() || testing || covering || cropping || overlay());
  listen(root, 'contextmenu', (e: PointerEvent) => {
    const t = e.target as Element;
    if (!menuHere(t)) return;
    e.preventDefault();
    if (e.pointerType !== 'touch') placeMenu(e); // A held finger has its own timer, the same on every phone.
  });
  /** The menu key, or Shift F10, for the note that is selected. */
  listen(document, 'keydown', (e: KeyboardEvent) => {
    const tile = get([...selected][0] ?? '');
    if (!(e.key === 'ContextMenu' || (e.key === 'F10' && e.shiftKey)) || !mine(e.target) || live || readOnly || !tile || overlay()) return;
    e.preventDefault();
    const b = boxes.get(tile.id)!;
    const [x, y] = toScreen(b.x + 20, b.y + 20);
    openMenu(selected.size > 1 ? groupMenu() : noteMenu(tile), { x, y });
  });
  function recolour(n: number) {
    new Set([...selected].flatMap((id) => group(get(id)!))).forEach((i) => { i.hue = n; });
    commit();
  }
  function cycleTone() {
    const list = new Set([...selected].flatMap((id) => group(get(id)!)));
    const first = [...list][0];
    if (!first) return;
    const nextTone = (first.tone + 1) % 3;
    list.forEach((i) => { i.tone = nextTone; });
    commit();
  }
  listen(at.file, 'change', () => {
    const input = at.file as HTMLInputElement;
    const files = [...(input.files ?? [])];
    input.value = '';
    void addFiles(files);
  });
  /** Words that are dragged out of a note go back. In the note that is being written they move as in any text. */
  let fromHere = false;
  listen(root, 'dragstart', () => { fromHere = true; });
  listen(document, 'dragend', () => { fromHere = false; });
  listen(root, 'dragover', (e: DragEvent) => {
    if (fromHere) return;
    e.preventDefault();
    const spot = hintAt(e);
    hint(spot && 'to' in spot ? spot : null);
  });
  listen(root, 'drop', (e: DragEvent) => {
    if (fromHere && live?.contains(e.target as Node)) return;
    e.preventDefault();
    if (fromHere) return;
    if (readOnly || !e.dataTransfer || overlay()) return;
    mouse = local(e);
    last = null;
    const to = hinted && 'to' in hinted ? hinted : null;
    joinNext = to;
    hint(null);
    pasteOnPage(e.dataTransfer, e, to ? undefined : underPointer());
  });
  let toastTimer = 0;
  function toast(words: string, then: boolean | { label: string; run: () => void } = false) {
    const action = then === true ? { label: 'Undo', run: () => void undo() } : then;
    at.toast.innerHTML = `${esc(words)}${action ? `<button>${esc(action.label)}</button>` : '<span></span>'}`;
    at.toast.style.display = 'flex';
    const button = at.toast.querySelector('button');
    if (button && action) {
      button.onpointerdown = (e) => e.preventDefault(); // Keeps the caret where it is.
      button.onclick = (e) => { e.stopPropagation(); hideToast(); action.run(); };
    }
    clearTimeout(toastTimer);
    toastTimer = window.setTimeout(hideToast, 4500);
  }
  const hideToast = () => { at.toast.style.display = 'none'; };

  /* ---------- reading one thing ---------- */
  function openTile(tile: Tile) {
    if (tile.k === 'link') return void (tile.url && window.open(tile.url, '_blank', 'noopener'));
    if (tile.k === 'file' && tile.mime !== 'application/pdf') return void fetch(picture(tile)).then((r) => r.blob()).then((blob) => download(blob, tile.name || 'File')).catch(() => toast('This file is not on this device'));
    stopTyping();
    hideToast();
    reading = tile.id;
    at.read.style.display = 'block';
    refreshPage();
    bar();
  }
  let pdf = '';
  function refreshPage() {
    if (!reading) return;
    const tile = get(reading);
    if (!tile) return closeOver();
    at.page.dataset.id = tile.id;
    paint(at.page, tile);
    at.page.className = `ut-page${tile.k === 'text' ? '' : ' wide'}`;
    at.page.style.width = tile.k === 'image' ? 'min(1200px, 94%)' : '';
    if (live && at.page.contains(live)) return;
    if (tile.k !== 'file') {
      at.page.innerHTML = body(tile);
      const pic = tile.said && at.page.querySelector('.ut-pic');
      if (pic) pic.insertAdjacentHTML('beforeend', `<div class="ut-said">${tile.said!.map(([x, y, w, h, words_]) => `<span style="left:${x * 100}%;top:${y * 100}%;width:${w * 100}%;height:${h * 100}%;font-size:${((h / tile.ar!) * 82).toFixed(2)}cqw">${esc(words_)}</span>`).join('')}</div>`);
      return;
    }
    at.page.innerHTML = '';
    void fetch(picture(tile)).then((r) => r.blob()).then((blob) => {
      URL.revokeObjectURL(pdf);
      pdf = URL.createObjectURL(new Blob([blob], { type: 'application/pdf' }));
      if (reading === tile.id) at.page.innerHTML = `<iframe src="${pdf}" title="${esc(tile.name)}" referrerpolicy="no-referrer"></iframe>`;
    }).catch(() => toast('This file is not on this device'));
  }
  function closeOver() {
    if (at.sheet.style.display === 'block') return closeCard();
    at.quote.style.display = 'none';
    stopTyping();
    const tile = reading ? get(reading) : undefined;
    reading = null;
    at.page.innerHTML = '';
    for (const el of [at.find, at.read, at.study]) el.style.display = 'none';
    if (elsewhere.size) tellElsewhere();
    render();
    if (tile) {
      makeRoom(tile);
      commit();
    }
  }

  /* ---------- finding, here and on other pages ---------- */
  let from: Tile | null = null;
  /** What Find is narrowed to. */
  const FILTERS: [string, string, (tile: Tile) => boolean][] = [
    ['picture', 'Pictures', (i) => i.k === 'image' || i.k === 'draw'], ['table', 'Tables', (i) => i.k === 'table'],
    ['tasks', 'Tasks', (i) => i.k === 'board' || Boolean(i.html?.includes('class="tasks"'))], ['mark', 'Highlights', (i) => Boolean(i.html?.includes('<mark'))],
    ['link', 'Links', (i) => i.k === 'link' || Boolean(i.html?.includes('<a '))],
  ];
  let narrowed: string | null = null;
  let replacing = false;
  const RECENT = 'undone_notes_recent_finds';
  const recentFinds = (): string[] => {
    try {
      const kept_ = JSON.parse(localStorage.getItem(RECENT) ?? '[]') as unknown;
      return Array.isArray(kept_) ? kept_.filter((one): one is string => typeof one === 'string').slice(0, 5) : [];
    } catch {
      return [];
    }
  };
  const keepFind = () => {
    const say = query.value.trim();
    if (say.length < 2) return;
    try {
      localStorage.setItem(RECENT, JSON.stringify([say, ...recentFinds().filter((one) => one.toLowerCase() !== say.toLowerCase())].slice(0, 5)));
    } catch { /* Then it is not remembered. */ }
  };
  interface Doing { icon: IconName; label: string; words?: string; hint?: string; run: () => void }
  /** Everything the page can do, by name. The one home for what is rarely used. */
  function doings(): Doing[] {
    const make_ = THINGS.map(([kind, name, label]): Doing => ({ icon: name, label: kind === 'text' ? 'New note' : kind === 'draw' ? 'Draw' : `New ${label.toLowerCase()}`, words: 'add create insert', run: () => { mouse = [W() / 2 - 150, H() * 0.28]; create(kind); } }));
    return [
      ...(readOnly ? [] : [...make_, { icon: 'tidy' as const, label: 'Tidy up', words: 'arrange clean', run: () => tidy() }]),
      { icon: 'fit', label: 'Fit everything', hint: 'Shift 1', words: 'zoom all', run: () => show(items) },
      ...(studyCards().length && !readOnly ? [{ icon: 'cards' as const, label: 'Study', words: 'revise flashcards learn', run: openStudy }, { icon: 'open' as const, label: 'Test me on the page', words: 'study cover hide recall quiz', run: () => test(true) }] : []),
      ...exportMenu().flatMap((i): Doing[] => (i === '-' || !items.length ? [] : [{ icon: i.icon ?? 'out', label: `Export: ${i.label}`, words: 'export save download print', run: i.run }])),
      ...(options.address ? [{ icon: 'link' as const, label: 'Copy a link to this page', words: 'share url', run: () => void copyAddress() }] : []),
      ...(options.send && items.length ? [{ icon: 'go' as const, label: 'Move everything to another page', words: 'merge pages combine', run: () => openMenu(toPages(() => items, true).slice(2), { x: W() / 2 - 134, y: 90 }) }] : []),
      ...(readOnly ? [] : [{ icon: 'help' as const, label: 'Shortcuts', words: 'keyboard help keys', run: openHelp }]),
    ];
  }
  /** Replaces words where they are written, never the tags around them. */
  function replaceAll_(wanted: string, by: string): number {
    let count = 0;
    const rule = new RegExp(wanted.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'gi');
    const swap_ = (say: string) => say.replace(rule, () => { count += 1; return by; });
    for (const tile of [...items, ...areas.list()]) {
      if (tile.html) {
        const dom = toDom(tile.html);
        const walker = document.createTreeWalker(dom, NodeFilter.SHOW_TEXT);
        while (walker.nextNode()) if (!walker.currentNode.parentElement!.closest('.math')) (walker.currentNode as Text).data = swap_((walker.currentNode as Text).data);
        tile.html = clean(dom.innerHTML);
      }
      if (tile.title) tile.title = swap_(tile.title);
      if (tile.cap) tile.cap = swap_(tile.cap);
      if (tile.rows) tile.rows = tile.rows.map((row) => row.map((value) => (value[0] === '=' ? value : swap_(value))));
      if (tile.cols) tile.cols.forEach((col) => { col.cards = col.cards.map(swap_); });
    }
    if (count) commit();
    return count;
  }
  /** Titles and headings, in reading order. */
  const contents = () => inSections(items).flat().flatMap((tile) => {
    const title = tileTitle(tile);
    const heads = tile.html ? [...toDom(tile.html).querySelectorAll('h1,h2,h3')].map((el) => el.textContent!.trim()).filter((one) => one && one !== title) : [];
    return title && isTitle(title) ? [{ tile, title, heads }] : [];
  });
  let doingNow: Doing[] = [];
  let hits: { tile: Tile; page: OtherPage | null; text: string; score: number }[] = [];
  const words = (tile: Tile) => tileWords(tile) + (tile.ocr ? `\n${tile.ocr}` : '');
  function openFind(text: string, tile: Tile | null = null) {
    closeMenu();
    hideToast();
    from = tile;
    narrowed = null;
    replacing = false;
    helping = false;
    at.find.style.display = 'block';
    query.value = text;
    query.placeholder = tile ? tileTitle(tile) || 'Related' : options.pages ? 'Find anything, or do something' : 'Find anything';
    runFind();
    if (tile) at.fm.querySelector('button')?.focus();
    else query.focus();
    others = null;
    void loadOthers().then(() => { if (at.find.style.display === 'block' && !helping) runFind(); });
  }
  /** Every shortcut, from one list, in the same place and with the same search. */
  let helping = false;
  function openHelp() {
    openFind('');
    helping = true;
    query.placeholder = 'Find a shortcut';
    runFind();
  }
  function runHelp() {
    const say = query.value.trim().toLowerCase();
    at.fm.innerHTML = '';
    at.res.innerHTML = SHORTCUTS.map(([title, rows]) => [title, rows.filter((row) => !say || `${title} ${row.join(' ')}`.toLowerCase().includes(say))] as const).filter(([, rows]) => rows.length)
      .map(([title, rows]) => `<section class="ut-keys"><h2>${title}</h2>${rows.map(([what, how]) => `<div><span>${esc(what)}</span><kbd>${esc(how)}</kbd></div>`).join('')}</section>`).join('') || '<p>Nothing by that name</p>';
  }
  function runFind() {
    if (helping) {
      at.more.innerHTML = '';
      return runHelp();
    }
    const text = query.value.trim().toLowerCase();
    const all = [...[...items, ...areas.list().filter((i) => i.title)].map((tile) => ({ tile, page: null as OtherPage | null })), ...(others ?? []).flatMap((page) => page.tiles.map((tile) => ({ tile, page: page as OtherPage | null })))]
      .map((hit) => ({ ...hit, text: words(hit.tile), score: 0 }));
    let marked: (word: string) => boolean = () => false;
    if (text) {
      from = null;
      const parts = text.split(/\s+/);
      hits = all.filter((hit) => parts.every((part) => hit.text.toLowerCase().includes(part)));
      marked = (word) => parts.some((part) => word.toLowerCase().includes(part));
    } else if (from) {
      const origin = from;
      const common = new Map<string, number>();
      all.forEach((hit) => new Set(keywords(hit.text)).forEach((word) => common.set(word, (common.get(word) ?? 0) + 1)));
      const wanted = new Set(keywords(words(origin)));
      const shape = new Set(group(origin));
      hits = all.map((hit) => ({
        ...hit,
        score: (hit.tile === origin ? 1e6 : 0) + (shape.has(hit.tile) ? 3 : 0) + [...new Set(keywords(hit.text))].filter((word) => wanted.has(word)).reduce((sum, word) => sum + Math.log(1 + all.length / common.get(word)!), 0),
      })).filter((hit) => hit.score > 1).sort((a, b) => b.score - a.score).slice(0, 24);
      marked = (word) => word.length > 3 && wanted.has(stem(word));
    } else hits = all.sort((a, b) => Number(Boolean(a.page)) - Number(Boolean(b.page)) || b.tile.at - a.tile.at).slice(0, 30);
    if (narrowed) hits = hits.filter((hit) => FILTERS.find(([key]) => key === narrowed)![2](hit.tile));
    hits = hits.slice(0, 80);
    doingNow = text && !narrowed ? doings().filter((one) => text.split(/\s+/).every((part) => `${one.label} ${one.words ?? ''}`.toLowerCase().split(' ').some((word) => word.startsWith(part)))).slice(0, 5) : [];
    const matching_ = text ? pageNames().filter((one) => one.name.toLowerCase().includes(text)).slice(0, 5) : [];
    doingNow.push(...matching_.map((one): Doing => ({ icon: 'page', label: one.name, hint: 'Page', run: () => options.openPage?.(one.id) })));

    const underline = (line: string) => line.split(/([\p{L}\d]+)/u).map((word) => (/[\p{L}\d]/u.test(word) && marked(word) ? `<u>${esc(word)}</u>` : esc(word))).join('');
    const here = hits.filter((hit) => !hit.page && hit.tile.k !== 'area').map((hit) => hit.tile.id);
    const count = text ? `${hits.length} found` : from ? `${hits.length - 1} related` : 'Most recent';
    at.fm.innerHTML = `<span>${count}${unread().length && options.readPicture ? `. Still reading ${unread().length} picture${unread().length > 1 ? 's' : ''}` : ''}</span>${(text || from) && here.length > 1 && !readOnly ? '<button>Join these into one shape</button>' : ''}`;
    const chips = `<div class="ut-chips">${FILTERS.map(([key, label]) => `<button data-narrow="${key}" aria-pressed="${narrowed === key}">${label}</button>`).join('')}</div>`;
    const recents = !text && !from && recentFinds().length ? `<div class="ut-chips">${icon('clock', 16)}${recentFinds().map((one) => `<button data-again="${esc(one)}">${esc(one)}</button>`).join('')}</div>` : '';
    const list_ = !text && !from && !narrowed ? contents() : [];
    const index = list_.length > 2 ? `<nav class="ut-index"><h2>On this page</h2>${list_.map(({ tile, title, heads }) => `<button data-tile="${tile.id}"><b>${esc(title)}</b></button>${heads.map((one) => `<button data-tile="${tile.id}" data-head="${esc(one)}">${esc(one)}</button>`).join('')}`).join('')}</nav>` : '';
    const swap_ = text.length < 2 || !here.length || readOnly ? '' : !replacing ? `<div class="ut-chips"><button data-replace>Replace…</button></div>` : `<form class="ut-swap"><input aria-label="Replace with" placeholder="Replace “${esc(query.value.trim())}” with…" autocomplete="off"><button>Replace on this page</button></form>`;
    at.more.innerHTML = `${chips}${recents}${doingNow.length ? `<div class="ut-do">${doingNow.map((one, n) => `<button data-do="${n}">${icon(one.icon)}<span>${esc(one.label)}</span>${one.hint ? `<em>${esc(one.hint)}</em>` : ''}</button>`).join('')}</div>` : ''}${index}${swap_}`;
    const joinThese = at.fm.querySelector('button');
    if (joinThese) joinThese.onclick = () => { closeOver(); joinAll(here.flatMap((id) => get(id) ?? [])); };
    at.res.innerHTML = hits.map(({ tile, page, text: all_ }, n) => {
      const lines = all_.split('\n').filter(Boolean);
      const title = lines.shift() ?? '';
      const matching = lines.filter((line) => line.split(/[^\p{L}\d]+/u).some(marked));
      const rest = (matching.length ? matching : lines).slice(0, 4).join('  ').replace(/\t/g, '  ').slice(0, 220);
      const image = tile.k === 'image' && !page ? picture(tile) : '';
      return `<button class="ut-hit" data-hit="${n}" style="--bg:${HUES[tile.hue][tile.tone]};--fg:${textOn(tile.hue, tile.tone)}">${image ? `<img src="${esc(image)}" alt="">` : ''}<div>${page ? `<small>${esc(page.name)}</small>` : ''}${title ? `<b>${underline(title)}</b>` : ''}${underline(rest)}</div></button>`;
    }).join('');
  }
  listen(query, 'input', runFind);
  listen(at.more, 'click', (e: MouseEvent) => {
    const button = (e.target as Element).closest<HTMLElement>('button');
    if (!button || button.closest('form')) return;
    e.stopPropagation();
    const d = button.dataset;
    if (d.narrow) {
      narrowed = narrowed === d.narrow ? null : d.narrow;
      return runFind();
    }
    if (d.replace !== undefined) {
      replacing = true;
      runFind();
      return at.more.querySelector('input')!.focus();
    }
    if (d.again) {
      query.value = d.again;
      return runFind();
    }
    if (d.do) {
      const doing = doingNow[+d.do];
      closeOver();
      return doing.run();
    }
    const tile = get(d.tile ?? '') ?? areas.find(d.tile ?? '');
    if (!tile) return;
    closeOver();
    goTo(tile);
    if (d.head) {
      const head = [...tileEls.get(tile.id)!.querySelectorAll<HTMLElement>('h1,h2,h3')].find((el) => el.textContent!.trim() === d.head);
      if (head && head.offsetTop > 400 && !unfolded.has(tile.id)) unfold(tile);
    }
  });
  listen(at.more, 'submit', (e: SubmitEvent) => {
    e.preventDefault();
    const by = (e.target as HTMLFormElement).querySelector('input')!.value;
    const wanted = query.value.trim();
    const count = replaceAll_(wanted, by);
    closeOver();
    toast(`${count} replaced`, count > 0);
  });
  listen(query, 'keydown', (e: KeyboardEvent) => {
    if (e.key === 'Escape') { e.stopPropagation(); closeOver(); }
    if (e.key === 'Enter') {
      keepFind();
      (at.more.querySelector<HTMLElement>('[data-do]') ?? at.res.querySelector<HTMLElement>('.ut-hit'))?.click();
    }
  });
  listen(at.res, 'click', (e: MouseEvent) => {
    const n = (e.target as Element).closest<HTMLElement>('.ut-hit')?.dataset.hit;
    if (n === undefined) return;
    e.stopPropagation();
    const { tile, page } = hits[+n];
    keepFind();
    closeOver();
    if (page) return options.openPage?.(page.id, tile.id);
    goTo(tile);
  });

  /* ---------- studying ---------- */
  type Asked = StudyCard & { tile: Tile; memory: Memory | undefined; page?: OtherPage };
  let cardCache: { key: string; cards: { tile: string; card: StudyCard }[] } = { key: '', cards: [] };
  const cardsOf = (tile: Tile): StudyCard[] => {
    if (tile.cover) return tile.cover.map((spot, cover) => ({ key: `cover ${spot.join(' ')}`, question: tile.cap || 'What is hidden here', answer: '', cover }));
    const all = tile.html && /::|<mark>/.test(tile.html) ? cardsIn(markedLines(tile.html), tileTitle(tile)) : [];
    return settings.bothWays ? all.flatMap((card) => (card.question.includes('_____') ? [card] : [card, turned(card)])) : all;
  };
  function studyCards(): Asked[] {
    const key = `${settings.bothWays}${items.map((i) => (i.html ?? '') + (i.cover ? JSON.stringify([i.cover, i.cap]) : '')).join('\u0000')}`;
    if (cardCache.key !== key) cardCache = { key, cards: items.flatMap((tile) => cardsOf(tile).map((card) => ({ tile: tile.id, card }))) };
    return cardCache.cards.flatMap(({ tile, card }) => { const one = get(tile); return one ? { ...card, tile: one, memory: one.sr?.[card.key] } : []; });
  }
  let deck: Asked[] = [];
  let shown = false;
  let learnt = 0;
  let typedAnswer = '';
  /** The whole notebook, or only this page. */
  let wide = false;
  /** What was remembered of other pages, written there when studying ends. */
  let elsewhere = new Map<string, Record<string, Record<string, Memory>>>();
  const nearCards = (): Asked[] => (others ?? []).filter((page) => page.near).flatMap((page) => page.tiles.flatMap((tile) => cardsOf(tile).filter((card) => card.cover === undefined || page.picture?.(tile)).map((card) => ({ ...card, tile, page, memory: tile.sr?.[card.key] }))));
  const exam = () => options.examOn?.() ?? null;
  function openStudy() {
    if (!others) void loadOthers().then(() => { if (at.study.style.display === 'block' && !learnt && !shown) drawCard(); });
    const all = [...studyCards(), ...(wide ? nearCards() : [])];
    const due = today(all, settings.aDay);
    deck = [...(due.length ? due : all.slice(0, settings.aDay))].map((card) => ({ card, r: Math.random() })).sort((a, b) => a.r - b.r).map(({ card }) => card);
    shown = false;
    learnt = 0;
    selected.clear();
    render();
    at.study.style.display = 'block';
    drawCard();
  }
  function drawCard() {
    const card = deck[0];
    if (!card) {
      at.card.innerHTML = `<div class="ut-flash" style="--bg:${HUES[2][0]};--fg:#fff">Done for today<em>${learnt} card${learnt === 1 ? '' : 's'} remembered. Each one comes back just before you would forget it${exam() ? ', and all of them before your exam' : ''}.</em></div><div class="ut-grades"><button class="main" data-grade="close">Back to the page</button></div>`;
    } else {
      const { tile } = card;
      const days = (grade: 'good' | 'easy') => { const n = daysUntil(grade, card.memory, exam()); return n === 1 ? 'tomorrow' : `in ${n} days`; };
      const minutes = Math.max(1, Math.round((deck.length * 20) / 60));
      const pic = card.cover === undefined ? '' : `<div class="ut-pic" style="aspect-ratio:${tile.ar}"><img src="${esc(card.page?.picture ? card.page.picture(tile) : picture(tile))}" alt="">${masks(tile).replace(`data-mask="${card.cover}"`, `data-mask="${card.cover}" data-asked${shown ? '="seen"' : ''}`)}</div>`;
      const typing_ = settings.typeAnswer && !pic;
      const right = shown && typing_ && typedAnswer ? sameAnswer(typedAnswer, card.answer) : null;
      at.card.innerHTML = `<p>${deck.length} left, about ${minutes} minute${minutes === 1 ? '' : 's'}${card.page ? `<br><small>${esc(card.page.name)}</small>` : ''}</p><button class="ut-flash" data-grade="show" style="--bg:${HUES[tile.hue][tile.tone]};--fg:${textOn(tile.hue, tile.tone)}"><span>${rich(card.question)}</span>${pic}${shown && !pic ? `<em>${rich(card.answer)}${right === null ? '' : `<small>${right ? 'You had it right' : `You wrote: ${esc(typedAnswer)}`}</small>`}</em>` : ''}</button>${typing_ && !shown ? '<input class="ut-answer" aria-label="Your answer" placeholder="Type the answer" autocomplete="off" spellcheck="false">' : ''}<div class="ut-grades">${
        shown ? `<button data-grade="again">Again</button><button class="main" data-grade="good">Got it, ${days('good')}</button><button data-grade="easy">Easy, ${days('easy')}</button>` : '<button class="main" data-grade="show">Show answer</button>'}</div>${shown || learnt ? '' : `<div class="ut-chips">${[['both', 'Both ways', settings.bothWays], ['type', 'Type answers', settings.typeAnswer], ...(nearCards().length ? [['wide', 'Whole notebook', wide]] : [])].map(([key, label, on]) => `<button data-study="${key}" aria-pressed="${on}">${label}</button>`).join('')}</div>`}`;
    }
    (at.card.querySelector<HTMLElement>('.ut-answer') ?? at.card.querySelector<HTMLElement>('.ut-grades .main'))?.focus();
  }
  function grade(kind: string) {
    if (kind === 'close') return closeOver();
    if (kind === 'show') {
      typedAnswer = at.card.querySelector<HTMLInputElement>('.ut-answer')?.value.trim() ?? '';
      shown = true;
      return drawCard();
    }
    const card = deck.shift()!;
    const tile = get(card.tile.id);
    const memory = remember(card.memory, kind as Grade, new Date(), exam());
    if (card.page) {
      const page = elsewhere.get(card.page.id) ?? {};
      page[card.tile.id] = { ...page[card.tile.id], [card.key]: memory };
      elsewhere.set(card.page.id, page);
      card.tile.sr = { ...card.tile.sr, [card.key]: memory };
    } else if (tile) {
      tile.sr = { ...tile.sr, [card.key]: memory };
      commit('skip');
    }
    if (kind === 'again') deck.splice(Math.min(3, deck.length), 0, { ...card, memory });
    else learnt += 1;
    shown = false;
    drawCard();
  }
  listen(at.study, 'click', (e: MouseEvent) => {
    const kind = (e.target as Element).closest<HTMLElement>('[data-grade]')?.dataset.grade;
    if (kind) { e.stopPropagation(); grade(kind); }
    const way = (e.target as Element).closest<HTMLElement>('[data-study]')?.dataset.study;
    if (!way) return;
    e.stopPropagation();
    if (way === 'both') settings.bothWays = !settings.bothWays;
    if (way === 'type') settings.typeAnswer = !settings.typeAnswer;
    if (way === 'wide') wide = !wide;
    keepSettings(settings);
    openStudy();
  });
  /** Other pages hear how their cards went once, at the end. */
  function tellElsewhere() {
    const all = elsewhere;
    elsewhere = new Map();
    if (!options.remember) return;
    void (async () => { for (const [page, how] of all) await options.remember!(page, how); })().catch(() => toast('Some cards on other pages could not be kept'));
  }
  function studyKey(e: KeyboardEvent) {
    if ((e.target as Element).classList?.contains('ut-answer') && e.key !== 'Enter' && e.key !== 'Escape') return e.stopPropagation();
    const kind = e.key === 'Escape' ? 'close' : !deck.length ? (e.key === 'Enter' ? 'close' : '') : !shown ? (e.key === ' ' || e.key === 'Enter' ? 'show' : '') : ({ '1': 'again', '2': 'good', ' ': 'good', Enter: 'good', '3': 'easy' } as Record<string, string>)[e.key];
    if (e.key !== 'Tab') e.stopPropagation();
    if (!kind) return;
    e.preventDefault();
    grade(kind);
  }

  /* ---------- words in pictures, tasks, export ---------- */
  const unread = () => items.filter((i) => i.k === 'image' && i.ocr === undefined && picture(i).startsWith('data:'));
  let readingPictures = false;
  async function readPictures() {
    if (readOnly || readingPictures || !options.readPicture) return;
    readingPictures = true;
    try {
      for (let next = unread()[0]; next && !off.signal.aborted; next = unread()[0]) {
        const found = await options.readPicture(picture(next));
        const tile = get(next.id);
        if (off.signal.aborted) return;
        if (!tile) continue;
        tile.ocr = found;
        commit('skip');
        if (at.find.style.display === 'block') runFind();
      }
    } catch { /* Offline, most likely. The next change tries again. */ } finally {
      readingPictures = false;
    }
  }
  let toldTasks = '';
  /** Every task here, ticked or not, with the way to tick it. */
  const eachTask = (run: (text: string, done: boolean, set: (done: boolean) => void, move: (raw: string, words: string) => void) => void) => {
    for (const tile of items) {
      if (tile.k === 'board') {
        const end = tile.cols!.length - 1;
        tile.cols!.forEach((col, x) => [...col.cards].forEach((text) => run(cardTitle(text), x === end && x > 0, (done) => {
          if (!end) return;
          col.cards.splice(col.cards.indexOf(text), 1);
          tile.cols![done ? end : 0].cards.push(text);
        }, (raw, words_) => {
          col.cards[col.cards.indexOf(text)] = withTitle(text, cardTitle(text).replace(raw, words_));
        })));
      }
      if (tile.k === 'text' && tile.html!.includes('class="tasks"')) {
        const dom = toDom(tile.html!);
        dom.querySelectorAll('.tasks li').forEach((li) => run(li.textContent!.trim(), li.classList.contains('done'), (done) => {
          li.classList.toggle('done', done);
          tile.html = clean(dom.innerHTML);
        }, (raw, words_) => {
          if (redate(li, raw, words_)) tile.html = clean(dom.innerHTML);
        }));
      }
    }
  };
  const bareTask = (text: string, raw: string) => text.replace(raw, '').replace(/\s+/g, ' ').trim();
  function tellTasks() {
    if (!options.onTasks || readOnly) return;
    const tasks: PageTask[] = [];
    eachTask((text, done) => {
      const due = dueIn(text);
      const title = due && bareTask(text, due.raw);
      if (due && title && !tasks.some((t) => t.title === title)) tasks.push({ title, year: due.date.getFullYear(), month: due.date.getMonth(), day: due.date.getDate(), time: due.time, minutes: due.minutes, ...(due.repeat && { repeat: due.repeat }), done });
    });
    const key = JSON.stringify(tasks);
    if (key === toldTasks) return;
    toldTasks = key;
    options.onTasks(tasks);
  }
  /** What the task list changed: ticked, unticked, or moved to a day written `2027-01-04`. */
  function setTasksDone(wanted: ReadonlyMap<string, boolean | string>) {
    if (readOnly) return;
    if (live) {
      waiting = wanted;
      return;
    }
    let any = false;
    eachTask((text, done, set, move) => {
      const due = dueIn(text);
      const want = due && wanted.get(bareTask(text, due.raw));
      if (due && typeof want === 'string') {
        const [y, m, d] = want.split('-').map(Number);
        const date = new Date(y, m - 1, d);
        if (date.getTime() === due.date.getTime()) return;
        move(due.raw, stamp({ ...due, date }));
        any = true;
        return;
      }
      if (typeof want !== 'boolean' || want === done) return;
      set(want);
      any = true;
    });
    if (any) commit();
  }

  const picked = () => (selected.size ? [...selected].map((id) => get(id)!) : items);
  /** Shape by shape, the way one reads. */
  function inOrder(list: Tile[]): Tile[][] {
    const seen = new Set<Tile>();
    const shapes: Tile[][] = [];
    for (const tile of list) {
      if (seen.has(tile)) continue;
      const shape = group(tile).filter((i) => list.includes(i));
      shape.forEach((i) => seen.add(i));
      shapes.push(shape);
    }
    const by = (a: Box, b: Box) => Math.round((a.y - b.y) / 120) || a.x - b.x;
    return shapes.sort((a, b) => by(around(a), around(b))).map((shape) => shape.sort((a, b) => by(boxes.get(a.id)!, boxes.get(b.id)!)));
  }
  /** The same with the name of each area before what is in it. */
  function inSections(list: Tile[]): Tile[][] {
    if (list !== items) return inOrder(list);
    const left = new Set(items);
    const parts = areas.units().filter(({ own: [area] }) => area.title).map(({ own: [area], notes }) => {
      const inside = inOrder(notes.filter((i) => left.delete(i)));
      return { b: areaBox(area), groups: inside.length ? [[area, ...inside[0]], ...inside.slice(1)] : [[area]] };
    });
    const loose = inOrder([...left]).map((shape) => ({ b: around(shape), groups: [shape] }));
    return [...parts, ...loose].sort((a, b) => Math.round((a.b.y - b.b.y) / 120) || a.b.x - b.b.x).flatMap((one) => one.groups);
  }
  const fileName = (name: string, end: string) => `${name.replace(/[\\/:*?"<>|\s]+/g, ' ').trim().slice(0, 80) || 'Untitled note'}.${end}`;
  function exportMenu(): Menu {
    const list = picked();
    const spaces = list === items ? beyond() : [];
    if (!list.length) return [{ icon: 'out', label: 'Nothing here to export yet', run: () => undefined }];
    const name = options.name();
    const guard = (run: () => Promise<void> | void) => async () => {
      try {
        await run();
      } catch (error) {
        console.error('[notes] export failed', error);
        toast('That export did not work in this browser');
      }
    };
    const pictureOf = (poster: boolean) => guard(async () => {
      toast('Making your picture…');
      const was = selected;
      selected = new Set();
      render();
      at.world.classList.toggle('far', poster);
      if (poster) fitPosters();
      layout();
      const making = toPicture(root, at.world, new Set([...list, ...spaces].map((i) => i.id)), spaces.length ? whole() : around(list), new Map([...boxes, ...spaces.map((i) => [i.id, boxOf(i)!] as const)]), poster);
      selected = was;
      render();
      download(await making, fileName(name, 'png'));
      toast('Picture saved');
    });
    const tables = list.filter((i) => i.k === 'table').slice(0, 6);
    return [
      { icon: 'printer', label: 'PDF or print', run: guard(() => printPage(name, toHtml(inSections(list), true, picture))) },
      { icon: 'picture', label: 'Picture', hint: 'As it is', run: pictureOf(false) },
      { icon: 'text', label: 'Poster', hint: 'Zoomed out', run: pictureOf(true) },
      '-',
      {
        icon: 'copy', label: 'Copy for Word or Docs', run: guard(async () => {
          const html = toHtml(inSections(list), false, picture);
          await navigator.clipboard.write([new ClipboardItem({ 'text/html': new Blob([html], { type: 'text/html' }), 'text/plain': new Blob([groupsToMarkdown(name, inSections(list))], { type: 'text/plain' }) })]);
          toast('Copied. Paste it into your document');
        }),
      },
      { icon: 'file', label: 'Markdown file', hint: '.md', run: guard(() => { download(new Blob([groupsToMarkdown(name, inSections(list))], { type: 'text/markdown' }), fileName(name, 'md')); toast('File saved'); }) },
      ...tables.map((tile): MenuItem => ({ icon: 'table', label: tile.title || 'Table', hint: '.csv', run: guard(() => { download(new Blob([toCsv(tile.rows!)], { type: 'text/csv' }), fileName(tile.title || 'Table', 'csv')); toast('File saved'); }) })),
    ];
  }

  /* ---------- start ---------- */
  const sizes = new ResizeObserver(() => {
    root.classList.toggle('narrow', W() < 1080);
    root.classList.toggle('phone', W() < 600);
    drawMap();
    showView();
  });
  sizes.observe(root);
  root.classList.toggle('narrow', W() < 1080);
  root.classList.toggle('phone', W() < 600);
  dock();
  load();
  hue = items.length ? (items[items.length - 1].hue + 1) % HUES.length : 2;
  // The last view may be from a wider screen: it is only good when something can be read in it, side to side.
  const inSight = () => [...items, ...beyond()].some((i) => {
    const b = boxOf(i)!;
    const [x, y] = toScreen(b.x, b.y);
    const w = b.w * view.z;
    return overlaps({ x, y, w, h: b.h * view.z }, { x: 0, y: 50, w: W(), h: H() - 110 }) && (w > W() - 16 ? x < 40 && x + w > W() - 40 : x > -8 && x + w < W() + 8);
  });
  const opening = () => { if (!sameView && items.length + beyond().length && (!hadView || readOnly || !inSight())) show(items); };
  opening();
  const wantedId = options.goTo?.() ?? '';
  const wantedTile = get(wantedId) ?? areas.find(wantedId);
  if (wantedTile) {
    if (wantedTile.k === 'area') areas.choose(wantedTile.id);
    else selected = new Set([wantedTile.id]);
    render();
    show([wantedTile]);
  }
  // Which pages point here is nice to know, never worth waiting for.
  const later = window.setTimeout(() => void loadOthers(), 2500);
  off.signal.addEventListener('abort', () => clearTimeout(later));
  void document.fonts?.ready.then(() => {
    if (off.signal.aborted) return;
    fitted.clear();
    drawnAs.clear();
    if (live) return;
    load();
    if (!hadView && !wantedTile) opening();
  });
  const unsubscribe = store.subscribe(({ origin }) => {
    if (applying) return;
    load();
    if (origin !== 'load') tellTasks();
  });
  void readPictures();

  return {
    setTasksDone,
    setPeople(people) {
      company = people;
      drawPeople();
    },
    refreshTools: tools,
    destroy() {
      stopTyping();
      off.abort();
      unsubscribe();
      sizes.disconnect();
      cancelAnimationFrame(moving);
      stopCoast();
      clearTimeout(viewTimer);
      if (W()) lastViews.set(options.noteId, { ...view, w: W() });
      clearTimeout(typingTimer);
      clearTimeout(toastTimer);
      URL.revokeObjectURL(pdf);
      root.replaceChildren();
      at.tools.remove();
    },
  };
}
