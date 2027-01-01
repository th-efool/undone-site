/**
 * Areas on the page: drawn around notes, which then belong together. An area has no list of its notes. Whatever stands in it is in it,
 * and goes along when it is moved by its name. Its sides and corners can be pulled, and its look is its own.
 */
import { contrastRatio } from '../surfaces';
import { play, SPRING, still } from '../feel';
import { areaBox, BORDERS, boundsOf, cornersOf, holds, isFlat, LEAST, lineUp, moveSide, outline, pattern, setCorners, SHADINGS, spread, wash, type Border, type Corner, type Shading } from './areas';
import { icon, type IconName } from './icons';
import type { Box } from './links';
import { escapeHtml as esc } from './richtext';
import { HUES, HUE_NAMES, INK, type Tile } from './tile';

interface Choice { icon?: IconName; label: string; hint?: string; danger?: boolean; more?: () => (Choice | '-')[]; run: () => void }

/** What the page lends to its areas. */
export interface AreaPage {
  root: HTMLElement;
  /** Behind the notes, in the page itself. */
  layer: HTMLElement;
  /** Over the notes, on the screen. */
  handles: HTMLElement;
  ink: HTMLElement;
  bar: HTMLElement;
  pop: HTMLElement;
  readOnly: boolean;
  coarse: boolean;
  listen: (target: EventTarget, type: string, run: (event: any) => void) => void; // eslint-disable-line @typescript-eslint/no-explicit-any -- as the page does.
  size: () => [number, number];
  zoom: () => number;
  toScreen: (x: number, y: number) => [number, number];
  toWorld: (x: number, y: number) => [number, number];
  local: (e: { clientX: number; clientY: number }) => [number, number];
  follow: (e: PointerEvent, move: (e: PointerEvent) => void, end: (e: PointerEvent) => void) => void;
  /** Runs when Esc is pressed while something is held. */
  onEsc: (run: (() => void) | null) => void;
  pushEdge: (b: [number, number] | null, moved?: (dx: number, dy: number) => void) => void;
  items: () => Tile[];
  /** Arrows that lie wholly in it, and one of them. */
  arrowsIn: (corners: readonly Corner[]) => Tile[];
  arrow: (id: string) => Tile | undefined;
  group: (tile: Tile) => Tile[];
  boxOf: (tile: Tile) => Box;
  /** The notes are no longer chosen: this is. */
  clear: () => void;
  render: () => void;
  layout: () => void;
  commit: (history?: 'push' | 'merge') => void;
  undo: () => void;
  pickNotes: (list: Tile[]) => void;
  copyNotes: (list: Tile[], x: number, y: number) => void;
  dropNotes: (list: Tile[]) => void;
  closeMenu: () => void;
  openMenu: (menu: (Choice | '-')[], where: { x: number; y: number; above?: number; right?: boolean }) => void;
  toast: (words: string, undo?: boolean) => void;
  tell: (key: string, words: string) => void;
  dock: () => void;
  /** Brings it into view. */
  show: (area: Tile) => void;
  id: () => string;
  clock: () => number;
}

type Look = Pick<Tile, 'tone' | 'shade' | 'edge' | 'sharp'>;
interface Drawn { el: HTMLElement; tab: HTMLElement; look: string }
const ROUND = 26;
let prints = 0;

export const areaColour = (area: Tile) => area.col ?? HUES[area.hue][area.tone];

export function mountAreas(page: AreaPage) {
  let areas: Tile[] = [];
  let chosen: string | null = null;
  let framing = false;
  let naming: string | null = null;
  /** The next one looks like the last one, in another colour. */
  let last: Look = { tone: 1 };
  const drawn = new Map<string, Drawn>();
  const mark = `ut-a${(prints += 1)}`;
  const find = (id: string | null) => areas.find((one) => one.id === id);
  const now = () => find(chosen);

  /* ---------- what is in it ---------- */
  /** Joined notes are in or out together, by where their middle is. */
  function shapesIn(corners: readonly Corner[]): Tile[][] {
    const seen = new Set<Tile>();
    const inside: Tile[][] = [];
    for (const tile of page.items()) {
      if (seen.has(tile)) continue;
      const shape = page.group(tile);
      shape.forEach((i) => seen.add(i));
      if (holds(corners, middle(shape))) inside.push(shape);
    }
    return inside;
  }
  function middle(shape: readonly Tile[]): Corner {
    const b = boundsOf(shape.flatMap((i) => { const o = page.boxOf(i); return [[o.x, o.y], [o.x + o.w, o.y + o.h]] as Corner[]; }));
    return [b.x + b.w / 2, b.y + b.h / 2];
  }
  const notesIn = (area: Tile) => shapesIn(cornersOf(area)).flat();
  /** Smaller areas that are wholly in this one. */
  const areasIn = (area: Tile) => {
    const own = cornersOf(area);
    return areas.filter((one) => one !== area && spread(cornersOf(one)) < spread(own) && cornersOf(one).every((c) => holds(own, c)));
  };

  /* ---------- drawing ---------- */
  function make(area: Tile): Drawn {
    const el = document.createElement('div');
    el.className = 'ut-area';
    el.dataset.area = area.id;
    el.innerHTML = '<svg width="1" height="1" aria-hidden="true"><defs></defs><path class="fill"/><path class="over"/><path class="rim" fill="none"/><g></g></svg><div class="ut-tab"></div>';
    page.layer.append(el);
    const tab = el.querySelector<HTMLElement>('.ut-tab')!;
    if (!page.readOnly) {
      tab.tabIndex = 0;
      tab.setAttribute('role', 'button');
    }
    return { el, tab, look: '' };
  }
  function draw() {
    for (const [id, one] of drawn) if (!find(id)) { one.el.remove(); drawn.delete(id); }
    if (chosen && !now()) chosen = null;
    // The smaller stands on the larger, so both can be pressed.
    const order = [...areas].sort((a, b) => spread(cornersOf(b)) - spread(cornersOf(a)));
    order.forEach((area, n) => {
      let one = drawn.get(area.id);
      if (!one) drawn.set(area.id, (one = make(area)));
      if (page.layer.children[n] !== one.el && !page.layer.contains(document.activeElement)) page.layer.insertBefore(one.el, page.layer.children[n] ?? null);
      paint(area, one);
    });
    view();
  }
  /** Changes what is there and never makes it anew: a finger that holds it would lose it. */
  function paint(area: Tile, { el, tab }: Drawn) {
    const one = drawn.get(area.id)!;
    const corners = cornersOf(area);
    const local = corners.map(([x, y]): Corner => [x - area.x, y - area.y]);
    Object.assign(el.style, { left: `${area.x}px`, top: `${area.y}px` });
    const open = chosen === area.id;
    el.classList.toggle('on', open);
    el.classList.toggle('held', Boolean(area.lock));
    const colour = areaColour(area);
    const look = JSON.stringify([local, colour, area.shade, area.edge, area.sharp, open, area.hue, area.tone]);
    if (one.look !== look) {
      one.look = look;
      const [defs, fill, over, rim, sides] = el.firstElementChild!.children as unknown as SVGElement[];
      const d = outline(local, area.sharp ? 0 : ROUND);
      const id = `${mark}-${area.id}`;
      defs.innerHTML = pattern(id, area.shade, colour);
      [fill, over, rim].forEach((part) => part.setAttribute('d', d));
      fill.setAttribute('fill', colour);
      fill.setAttribute('fill-opacity', String(wash(area.shade)));
      over.setAttribute('fill', defs.innerHTML ? `url(#${id})` : 'none');
      rim.setAttribute('stroke', area.col ?? HUES[area.hue][area.tone === 2 ? 1 : area.tone]);
      rim.setAttribute('class', `rim ${area.edge ?? 'line'}`);
      const sideCount = open && !page.readOnly && !area.lock ? local.length : 0;
      if (sides.children.length !== sideCount) sides.innerHTML = Array.from({ length: sideCount }, (_, n) => `<path data-side="${n}"/>`).join('');
      [...sides.children].forEach((side, n) => {
        const [[ax, ay], [bx, by]] = [local[n], local[(n + 1) % local.length]];
        side.setAttribute('d', `M${ax} ${ay}L${bx} ${by}`);
        (side as SVGElement).style.cursor = Math.abs(bx - ax) > Math.abs(by - ay) * 2 ? 'ns-resize' : Math.abs(by - ay) > Math.abs(bx - ax) * 2 ? 'ew-resize' : 'move';
      });
      const deep = area.col ?? HUES[area.hue][0];
      tab.style.background = deep;
      tab.style.color = contrastRatio(deep, '#ffffff') >= 4.5 ? '#fff' : INK;
    }
    // The name stands on the top edge like the tab of a folder, where that edge begins.
    // On a pointed top it sits over the point instead.
    const tops = corners.filter((c) => c[1] < area.y + 24);
    const [x, y] = tops.reduce((a, b) => (b[0] < a[0] ? b : a));
    const wide = Math.max(...tops.map((c) => c[0])) - x;
    const peak = wide < 90;
    tab.classList.toggle('peak', peak);
    Object.assign(tab.style, { left: `${x - area.x + (peak ? wide / 2 : area.sharp ? 0 : 14)}px`, top: `${y - area.y + (peak ? 6 : 0)}px`, maxWidth: `${peak ? 320 : Math.max(120, wide - 28)}px` });
    if (naming === area.id) return;
    const words = area.title || (open && !page.readOnly ? 'Name it' : '');
    tab.classList.toggle('blank', !area.title);
    tab.style.display = !words && page.readOnly ? 'none' : '';
    const html = `${area.lock ? icon('lock', 14) : ''}<span>${words ? esc(words) : '<i></i><i></i><i></i>'}</span>`;
    if (tab.innerHTML !== html) tab.innerHTML = html;
    tab.setAttribute('aria-label', `Area ${area.title || 'without a name'}`);
    tab.title = page.readOnly ? '' : 'Drag to move it with its notes';
  }

  /** What is drawn on the screen and not on the page: corners, and names that stay readable from far away. */
  function view() {
    page.layer.style.setProperty('--az', String(Math.max(1, 0.8 / page.zoom())));
    const area = now();
    const shown = area && !page.readOnly && !area.lock && !framing ? cornersOf(area) : [];
    const handles = page.handles.children as HTMLCollectionOf<HTMLElement>;
    // Each corner has the one dot after it, in the middle of the side: pulled out, it becomes a corner.
    while (handles.length < shown.length * 2) {
      const n = handles.length >> 1;
      const isMid = handles.length % 2;
      page.handles.insertAdjacentHTML('beforeend', isMid
        ? `<button class="ut-mid" data-mid="${n}" aria-label="Add a corner after corner ${n + 1}" title="Pull to add a corner"></button>`
        : `<button class="ut-corner" data-corner="${n}" aria-label="Corner ${n + 1}" title="Drag to reshape, double-click to remove"></button>`);
    }
    [...handles].forEach((el, i) => {
      const n = i >> 1;
      el.style.display = n < shown.length ? 'block' : 'none';
      if (n >= shown.length) return;
      const [a, b] = [shown[n], shown[(n + 1) % shown.length]];
      const c: Corner = i % 2 ? [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2] : a;
      if (i % 2 && Math.hypot(b[0] - a[0], b[1] - a[1]) * page.zoom() < (page.coarse ? 128 : 84)) el.style.display = 'none';
      const [x, y] = page.toScreen(...c);
      Object.assign(el.style, { left: `${x}px`, top: `${y}px` });
    });
  }

  const shadePicture = (area: Tile, shade: Shading, w: number, h: number) => {
    const id = `${mark}-s-${shade}-${w}`;
    const colour = areaColour(area);
    const over = pattern(id, shade, colour);
    return `<svg width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" aria-hidden="true"><defs>${over}</defs>${[[colour, wash(shade)], ...(over ? [[`url(#${id})`, 1]] : [])].map(([fill, strong]) => `<rect x="1" y="1" width="${w - 2}" height="${h - 2}" rx="6" fill="${fill}" fill-opacity="${strong}"/>`).join('')}<rect x="1" y="1" width="${w - 2}" height="${h - 2}" rx="6" fill="none" stroke="${area.col ?? HUES[area.hue][area.tone === 2 ? 1 : area.tone]}" stroke-width="2"/></svg>`;
  };
  function bar(): boolean {
    const area = now();
    if (!area || page.readOnly || framing) return false;
    const html = `${HUE_NAMES.map((name, n) => `<button class="ut-dot" data-hue="${n}" aria-label="${name}" title="${name}" aria-pressed="${!area.col && area.hue === n}"><i style="--c:${HUES[n][1]}"></i></button>`).join('')}<hr><button data-act="look" aria-label="Colour, shading and border" title="Colour, shading and border" aria-expanded="${page.pop.style.display === 'block'}">${shadePicture(area, area.shade ?? 'soft', 26, 18)}</button><button data-act="del" aria-label="Remove the area, keep its notes" title="Remove the area, keep its notes">${icon('bin', 17)}</button><button data-act="more" aria-label="More" title="More" aria-expanded="false">${icon('more', 17)}</button>`;
    if (page.bar.dataset.of !== html) {
      page.bar.innerHTML = html;
      page.bar.dataset.of = html;
    }
    const [W, H] = page.size();
    const b = areaBox(area);
    const [x, y] = page.toScreen(b.x, b.y);
    const [w, h] = [b.w * page.zoom(), b.h * page.zoom()];
    page.bar.style.display = 'flex';
    const [bw, bh] = [page.bar.offsetWidth, page.bar.offsetHeight];
    const tab = drawn.get(area.id)!.tab.offsetHeight * page.zoom();
    const top = [y - tab - bh - 12, y + h + 16].find((v) => v > 12 && v + bh < H - 66) ?? Math.max(12, Math.min(H - bh - 70, y + 14));
    Object.assign(page.bar.style, { left: `${Math.max(8, Math.min(W - bw - 8, x + w / 2 - bw / 2))}px`, top: `${top}px` });
    return true;
  }

  /* ---------- choosing and naming ---------- */
  function choose(id: string | null) {
    if (id) page.clear();
    chosen = id;
    page.render();
  }
  function name(area: Tile) {
    if (page.readOnly) return;
    if (chosen !== area.id) choose(area.id);
    naming = area.id;
    const { tab } = drawn.get(area.id)!;
    tab.classList.remove('blank');
    tab.innerHTML = `<input maxlength="200" aria-label="Name of the area" placeholder="Name it" value="${esc(area.title ?? '')}">`;
    const input = tab.firstElementChild as HTMLInputElement;
    const fit = () => { input.style.width = `${Math.max(8, input.value.length + 1)}ch`; };
    fit();
    input.oninput = fit;
    input.onkeydown = (e) => {
      if (e.key === 'Escape') input.value = area.title ?? '';
      if (e.key !== 'Escape' && e.key !== 'Enter') return;
      e.preventDefault();
      e.stopPropagation();
      input.blur();
    };
    input.onblur = () => {
      naming = null;
      const one = find(area.id);
      const title = input.value.replace(/\s+/g, ' ').trim();
      if (!one || title === (one.title ?? '')) return draw();
      one.title = title;
      page.commit();
    };
    input.focus({ preventScroll: true });
    input.select();
  }

  /* ---------- moving and shaping ---------- */
  /** One drag of a part of the area. `change` says what it does to it, and nothing is kept until it is let go. */
  function held(e: PointerEvent, area: Tile, change: (p: PointerEvent, moved: Corner) => void, done: (moved: boolean, p: PointerEvent) => void, back: () => void) {
    const from = page.local(e);
    let [moved, over] = [false, false];
    page.follow(e, (p) => {
      const b = page.local(p);
      if (over || (!moved && Math.hypot(b[0] - from[0], b[1] - from[1]) < 5)) return;
      if (!find(area.id)) { over = true; return; }
      if (!moved) {
        moved = true;
        if (chosen !== area.id) choose(area.id);
        page.root.classList.add('hauling');
        page.closeMenu();
        page.onEsc(() => {
          over = true;
          end();
          back();
          page.render();
        });
      }
      const step = () => {
        change(p, [(b[0] - from[0]) / page.zoom(), (b[1] - from[1]) / page.zoom()]);
        page.layout();
        draw();
      };
      page.pushEdge(b, (dx, dy) => { from[0] += dx; from[1] += dy; step(); });
      step();
    }, (p) => {
      if (over) return;
      end();
      if (moved && p.type === 'pointercancel') {
        back();
        return page.render();
      }
      done(moved, p);
    });
    const end = () => {
      page.pushEdge(null);
      page.onEsc(null);
      page.root.classList.remove('hauling');
      page.handles.querySelectorAll('.flat').forEach((el) => el.classList.remove('flat'));
    };
  }
  function haul(e: PointerEvent, area: Tile, tap: (p: PointerEvent) => void) {
    const box = (one: Tile) => ({ one: one.id, x: one.x, y: one.y });
    const inside = areasIn(area).filter((one) => !one.lock);
    const own = [area, ...inside].map(box);
    const lines = page.arrowsIn(cornersOf(area)).map(box);
    // What is locked stays where it is, also in here.
    const notes = shapesIn(cornersOf(area)).filter((shape) => !shape.some((i) => i.lock)).flat().filter((i) => !i.p || !page.items().some((o) => o.id === i.p!.id)).map(box);
    const put = (dx: number, dy: number) => {
      for (const { one, x, y } of own) { const at = find(one); if (at) [at.x, at.y] = [x + dx, y + dy]; }
      for (const { one, x, y } of lines) { const at = page.arrow(one); if (at) [at.x, at.y] = [x + dx, y + dy]; }
      for (const { one, x, y } of notes) { const at = page.items().find((i) => i.id === one); if (at) [at.x, at.y] = [x + dx, y + dy]; }
    };
    const snap = (n: number) => Math.round(n / 8) * 8;
    held(e, area, (_, [dx, dy]) => put(snap(dx), snap(dy)), (moved, p) => {
      if (moved) return page.commit();
      if (p.type === 'pointerup') tap(p);
    }, () => put(0, 0));
  }
  function shape(e: PointerEvent, area: Tile, change: (was: Corner[], moved: Corner, p: PointerEvent) => Corner[], done?: () => void, tap?: () => void) {
    const was = cornersOf(area);
    held(e, area, (p, moved) => setCorners(find(area.id)!, change(was, moved, p)), (moved, p) => {
      if (!moved) return p.type === 'pointerup' ? tap?.() : undefined;
      done?.();
      page.commit();
    }, () => { const one = find(area.id); if (one) setCorners(one, was); });
  }
  function dropCorner(area: Tile, n: number) {
    const corners = cornersOf(area);
    if (corners.length < 4) return page.toast('An area needs three corners');
    if (setCorners(area, corners.filter((_, i) => i !== n))) page.commit();
  }
  /** The second press of a double one would take away again what the first one added. */
  let addedAt = 0;
  function addCorner(area: Tile, n: number) {
    const corners = cornersOf(area);
    const [a, b] = [corners[n], corners[(n + 1) % corners.length]];
    corners.splice(n + 1, 0, [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]);
    if (!setCorners(area, corners)) return page.toast('That is as many corners as it can have');
    page.commit();
    (page.handles.children[(n + 1) * 2] as HTMLElement | undefined)?.focus({ preventScroll: true });
  }
  function dragCorner(e: PointerEvent, area: Tile, n: number, added = false) {
    const reach = 9 / page.zoom();
    const start = (was: Corner[]) => {
      if (!added) return was;
      const [a, b] = [was[n - 1], was[n % was.length]];
      return [...was.slice(0, n), [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2] as Corner, ...was.slice(n)];
    };
    shape(e, area, (was, [dx, dy], p) => {
      const all = start(was);
      const at = all[n];
      if (p.shiftKey && !added) {
        // The whole of it grows or shrinks from the other side.
        const b = boundsOf(all);
        const side = (c: number, low: number, long: number, by: number) => { const end = c > low + long / 2; const size = Math.max(0.05, (long + (end ? by : -by)) / long); return (o: number) => (end ? low + (o - low) * size : low + long - (low + long - o) * size); };
        const [sx, sy] = [side(at[0], b.x, b.w, dx), side(at[1], b.y, b.h, dy)];
        return all.map(([x, y]): Corner => [sx(x), sy(y)]);
      }
      const others = all.filter((_, i) => i !== n);
      const next = all.map((c, i): Corner => (i === n ? lineUp([at[0] + dx, at[1] + dy], others, reach) : c));
      page.handles.children[n * 2]?.classList.toggle('flat', isFlat(next, n, reach));
      return next;
    }, () => {
      const one = find(area.id)!;
      const corners = cornersOf(one);
      if (isFlat(corners, n, reach)) setCorners(one, corners.filter((_, i) => i !== n));
    }, () => {
      const one = find(area.id);
      if (!added || !one) return;
      addedAt = Date.now();
      addCorner(one, n - 1);
    });
  }
  page.listen(page.handles, 'pointerdown', (e: PointerEvent) => {
    const area = now();
    const { corner, mid } = (e.target as HTMLElement).dataset;
    if (!area || e.button !== 0 || (corner ?? mid) === undefined) return;
    // A finger's corner may reach over the name of a small area: closer to the name, it is the name.
    const tab = drawn.get(area.id)!.tab.getBoundingClientRect();
    const spot = (e.target as HTMLElement).getBoundingClientRect();
    const onTab = e.clientX > tab.left && e.clientX < tab.right && e.clientY > tab.top && e.clientY < tab.bottom;
    if (onTab && Math.hypot(e.clientX - spot.left - spot.width / 2, e.clientY - spot.top - spot.height / 2) > 9) return haul(e, area, () => name(area));
    try { page.handles.setPointerCapture?.(e.pointerId); } catch { /* The finger is gone already. */ }
    if (corner) dragCorner(e, area, +corner);
    else dragCorner(e, area, +mid! + 1, true);
  });
  page.listen(page.handles, 'click', (e: MouseEvent) => {
    const { mid } = (e.target as HTMLElement).dataset;
    // A drag that ends on its handle also counts as a click. A key on it has no place on the screen.
    if (mid !== undefined && now() && !e.detail) addCorner(now()!, +mid);
  });
  page.listen(page.handles, 'dblclick', (e: MouseEvent) => {
    const { corner } = (document.elementFromPoint?.(e.clientX, e.clientY) as HTMLElement | null)?.dataset ?? {};
    if (now() && corner !== undefined && Date.now() - addedAt > 600) dropCorner(now()!, +corner);
  });
  page.listen(page.handles, 'contextmenu', (e: MouseEvent) => {
    const { corner } = (e.target as HTMLElement).dataset;
    const area = now();
    e.preventDefault();
    if (!area || corner === undefined) return;
    const [x, y] = page.local(e);
    page.openMenu([{ icon: 'minus', label: 'Remove this corner', hint: 'Double-click', run: () => { const one = now(); if (one) dropCorner(one, +corner); } }], { x, y });
  });

  /* ---------- making and removing ---------- */
  function add(corners: Corner[], write: boolean) {
    const hue = HUES.map((_, n) => n).sort((a, b) => areas.filter((i) => i.hue === a).length - areas.filter((i) => i.hue === b).length || a - b)[0];
    const area: Tile = { id: page.id(), k: 'area', title: '', x: 0, y: 0, w: 300, h: 300, hue: areas.length ? hue : 2, p: null, at: page.clock(), ...last };
    setCorners(area, corners);
    areas.push(area);
    page.clear();
    chosen = area.id;
    page.commit();
    page.tell('area', 'Drag its name to move it all. Pull a side or a corner to reshape it');
    if (write) name(area);
  }
  const rect = (x: number, y: number, w: number, h: number): Corner[] => {
    const at = (n: number) => Math.round(n / 8) * 8;
    return [[at(x), at(y)], [at(x + w), at(y)], [at(x + w), at(y + h)], [at(x), at(y + h)]];
  };
  function around(list: Tile[], write = !page.coarse) {
    const b = boundsOf([...new Set(list.flatMap((i) => page.group(i)))].flatMap((i) => { const o = page.boxOf(i); return [[o.x, o.y], [o.x + o.w, o.y + o.h]] as Corner[]; }));
    add(rect(b.x - 32, b.y - 32, b.w + 64, b.h + 64), write);
  }
  function startFraming() {
    framing = true;
    chosen = null;
    page.clear();
    page.root.classList.add('framing');
    page.render();
    page.dock();
  }
  function stopFraming() {
    framing = false;
    page.ink.innerHTML = '';
    page.root.classList.remove('framing');
    mark_([]);
    page.render();
    page.dock();
  }
  /** Shows which notes it would hold. */
  function mark_(shapes: Tile[][]) {
    const ids = new Set(shapes.flat().map((i) => i.id));
    page.root.querySelectorAll<HTMLElement>('.ut-tile').forEach((el) => el.classList.toggle('within', ids.has(el.dataset.id!)));
  }
  function frame(e: PointerEvent) {
    const from = page.toWorld(...page.local(e));
    let to = from;
    let over = false;
    page.onEsc(() => { over = true; stopFraming(); });
    const made = (): Corner[] => rect(Math.min(from[0], to[0]), Math.min(from[1], to[1]), Math.abs(to[0] - from[0]), Math.abs(to[1] - from[1]));
    page.follow(e, (p) => {
      if (over) return;
      to = page.toWorld(...page.local(p));
      const shapes = shapesIn(made());
      const count = shapes.flat().length;
      const [[x, y], [x1, y1]] = [page.toScreen(...made()[0]), page.toScreen(...made()[2])];
      page.ink.innerHTML = `<rect x="${x}" y="${y}" width="${x1 - x}" height="${y1 - y}" rx="${Math.min(ROUND * page.zoom(), (x1 - x) / 2, (y1 - y) / 2)}" fill="currentColor" fill-opacity="0.08" stroke="currentColor" stroke-width="2" stroke-dasharray="7 6"/>${count ? `<text x="${x + 12}" y="${y - 10}" fill="currentColor" font-size="14" font-weight="700">${count} note${count > 1 ? 's' : ''}</text>` : ''}`;
      mark_(shapes);
    }, (p) => {
      if (over) return;
      page.onEsc(null);
      const b = boundsOf(made());
      const small = Math.max(b.w, b.h) * page.zoom() < 24;
      const shapes = shapesIn(made());
      stopFraming();
      if (p.type !== 'pointerup') return;
      if (small) {
        // Only pressed: one of a good size, there.
        const [W, H] = page.size();
        const [w, h] = [Math.min(480, (W * 0.8) / page.zoom()), Math.min(320, (H * 0.5) / page.zoom())];
        add(rect(from[0] - w / 2, from[1] - h / 2, Math.max(w, LEAST.w), Math.max(h, LEAST.h)), p.pointerType !== 'touch');
      } else {
        add(rect(b.x, b.y, Math.max(b.w, LEAST.w), Math.max(b.h, LEAST.h)), p.pointerType !== 'touch');
        if (shapes.length && !still()) shapes.flat().forEach((i) => play(page.root.querySelector(`.ut-tile[data-id="${i.id}"]`), [{ transform: 'scale(0.985)' }, { transform: 'none' }], 260, SPRING));
      }
    });
  }
  function remove(area: Tile, withNotes = false) {
    const notes = withNotes ? notesIn(area).filter((i) => !i.lock) : [];
    const gone = new Set([area, ...(withNotes ? areasIn(area) : [])]);
    areas = areas.filter((one) => !gone.has(one));
    chosen = null;
    page.closeMenu();
    if (notes.length) return page.dropNotes(notes);
    page.commit();
    page.toast('Area removed', true);
  }
  function duplicate(area: Tile) {
    const notes = notesIn(area);
    const all = [area, ...areasIn(area)];
    const b = areaBox(area);
    let dx = b.w + 48;
    const taken = [...page.items().map(page.boxOf), ...areas.map(areaBox)];
    for (let n = 0; n < 60 && taken.some((o) => o.x < b.x + dx + b.w && b.x + dx < o.x + o.w && o.y < b.y + b.h && b.y < o.y + o.h); n += 1) dx += 48;
    const copies = all.map((one): Tile => ({ ...structuredClone(one), id: page.id(), x: one.x + dx, at: page.clock() }));
    areas.push(...copies);
    if (notes.length) page.copyNotes(notes, Math.min(...notes.map((i) => i.x)) + dx, Math.min(...notes.map((i) => i.y)));
    page.clear();
    chosen = copies[0].id;
    page.commit('merge');
    page.show(copies[0]);
  }

  /* ---------- its look ---------- */
  function restyle(set: Partial<Tile>, step: 'push' | 'merge' = 'push') {
    const area = now();
    if (!area) return;
    Object.assign(area, set);
    for (const [key, plain] of [['shade', 'soft'], ['edge', 'line'], ['sharp', false], ['col', undefined]] as const) if (area[key] === plain || area[key] === undefined) delete area[key];
    last = { tone: area.tone, ...(area.shade && { shade: area.shade }), ...(area.edge && { edge: area.edge }), ...(area.sharp && { sharp: true }) };
    page.commit(step);
    if (page.pop.style.display === 'block') lookPop(false);
  }
  function lookPop(all = true) {
    const area = now()!;
    const colours = [1, 0, 2].map((tone) => HUE_NAMES.map((label, n) => `<button type="button" class="ut-sp-sw" data-ar-hue="${n}" data-ar-tone="${tone}" aria-label="${['Deep', 'Vivid', 'Pastel'][tone]} ${label.toLowerCase()}" title="${['Deep', 'Vivid', 'Pastel'][tone]} ${label.toLowerCase()}" aria-pressed="${!area.col && area.hue === n && area.tone === tone}"><i style="background:${HUES[n][tone]}"></i></button>`).join('')).join('');
    const chips = (key: string, list: readonly (readonly [string, string])[], on: string) => list.map(([id, label]) => `<button type="button" class="ut-sp-chip" data-ar-${key}="${id}" aria-pressed="${on === id}">${label}</button>`).join('');
    // The colour picker stays open while a colour is looked for, so its own field is never replaced.
    if (!all && page.pop.contains(document.activeElement) && document.activeElement?.matches('input')) return;
    const focus = (document.activeElement as HTMLElement | null)?.closest('.ut-style-pop') ? [...page.pop.querySelectorAll('button')].indexOf(document.activeElement as HTMLButtonElement) : -1;
    page.pop.innerHTML = `
      <div class="ut-sp-sec"><div class="ut-sp-head"><span>Color</span><label class="ut-sp-custom" title="Any color"><input type="color" value="${areaColour(area)}" data-ar-col aria-label="Any color"><span>Custom</span></label></div><div class="ut-sp-grid ut-ar-colours">${colours}</div></div>
      <div class="ut-sp-sec"><div class="ut-sp-head"><span>Shading</span></div><div class="ut-ar-shades">${SHADINGS.map(([id, label]) => `<button type="button" data-ar-shade="${id}" aria-pressed="${(area.shade ?? 'soft') === id}">${shadePicture(area, id, 76, 38)}<span>${label}</span></button>`).join('')}</div></div>
      <div class="ut-sp-sec ut-ar-two"><div><div class="ut-sp-head"><span>Border</span></div><div class="ut-sp-chips">${chips('edge', BORDERS, area.edge ?? 'line')}</div></div><div><div class="ut-sp-head"><span>Corners</span></div><div class="ut-sp-chips">${chips('sharp', [['round', 'Round'], ['sharp', 'Sharp']], area.sharp ? 'sharp' : 'round')}</div></div></div>`;
    if (focus >= 0) page.pop.querySelectorAll('button')[focus]?.focus({ preventScroll: true });
  }
  function openLook(button?: HTMLElement) {
    const wasOpen = page.pop.style.display === 'block';
    page.closeMenu();
    if (wasOpen || !now()) return;
    lookPop();
    page.pop.style.display = 'block';
    page.root.querySelector<HTMLElement>('.ut-toast')!.style.display = 'none';
    button?.setAttribute('aria-expanded', 'true');
    const root = page.root.getBoundingClientRect();
    const b = page.bar.getBoundingClientRect();
    const [W, H] = page.size();
    const [w, h] = [page.pop.offsetWidth, page.pop.offsetHeight];
    const [top, bottom] = [b.top - root.top, b.bottom - root.top];
    // On a phone it stands at the bottom, so that what it changes stays in sight.
    const at = W < 600 ? Math.max(8, H - h - 8) : bottom + 8 + h < H - 8 ? bottom + 8 : top - 8 - h > 8 ? top - 8 - h : Math.max(8, H - h - 8);
    Object.assign(page.pop.style, { left: `${Math.max(8, Math.min(W - w - 8, b.left - root.left + b.width / 2 - w / 2))}px`, top: `${at}px` });
  }
  page.listen(page.pop, 'click', (e: MouseEvent) => {
    const d = (e.target as Element).closest<HTMLElement>('button')?.dataset;
    if (!d || !now()) return;
    if (d.arHue) restyle({ hue: +d.arHue, tone: +d.arTone!, col: undefined });
    if (d.arShade) restyle({ shade: d.arShade as Shading });
    if (d.arEdge) restyle({ edge: d.arEdge as Border });
    if (d.arSharp) restyle({ sharp: d.arSharp === 'sharp' });
  });
  let picking = false;
  page.listen(page.pop, 'input', (e: Event) => {
    const input = e.target as HTMLInputElement;
    if (input.dataset.arCol === undefined) return;
    // All the colours that are tried one after another are one step to undo.
    restyle({ col: input.value }, picking ? 'merge' : 'push');
    picking = true;
  });
  page.listen(page.pop, 'change', () => { picking = false; });

  function menu(area: Tile): (Choice | '-')[] {
    const notes = notesIn(area);
    const on = (run: (one: Tile) => void) => () => { const one = find(area.id); if (one) run(one); };
    return [
      { icon: 'pen', label: area.title ? 'Rename' : 'Name it', run: on(name) },
      { icon: 'palette', label: 'Color and shading', run: on((one) => { if (chosen !== one.id) choose(one.id); openLook(); }) },
      ...(area.pts ? [{ icon: 'area' as const, label: 'Back to a rectangle', run: on((one) => { delete one.pts; page.commit(); }) }] : []),
      ...(notes.length ? [{ icon: 'joined' as const, label: 'Select its notes', run: on((one) => page.pickNotes(notesIn(one))) }] : []),
      { icon: 'copy', label: notes.length ? 'Duplicate with its notes' : 'Duplicate', hint: 'Ctrl D', run: on(duplicate) },
      { icon: 'lock', label: area.lock ? 'Unlock' : 'Lock in place', run: on((one) => { if (one.lock) delete one.lock; else one.lock = true; page.commit(); }) },
      '-',
      { icon: 'bin', label: notes.length ? 'Remove the area only' : 'Remove the area', hint: 'Del', run: on((one) => remove(one)) },
      ...(notes.length ? [{ icon: 'bin' as const, label: `Delete with its ${notes.length > 1 ? `${notes.length} notes` : 'note'}`, danger: true, run: on((one) => remove(one, true)) }] : []),
    ];
  }

  return {
    list: () => areas,
    find,
    chosen: now,
    framing: () => framing,
    load(list: Tile[]) { areas = list; },
    draw, view, bar, choose, name, menu, startFraming, stopFraming, frame, around, notesIn, areasIn,
    /** Another thing was chosen. */
    drop() { chosen = null; },
    at: (target: EventTarget | null) => find((target as Element | null)?.closest?.<HTMLElement>('[data-area]')?.dataset.area ?? null),
    /** A press on an area. False when the page should be moved instead. `tap` is a press that stays where it is. */
    press(e: PointerEvent, tap: (p: PointerEvent) => void): boolean {
      const target = e.target as Element;
      const area = this.at(target);
      if (!area || page.readOnly || e.shiftKey || target.closest('input')) return false;
      const tab = target.closest('.ut-tab');
      const pressed = () => {
        if (!tab) return tap(e);
        if (chosen === area.id) name(area);
        else choose(area.id);
      };
      if (area.lock || (!tab && chosen !== area.id)) {
        if (!tab) return false;
        page.follow(e, () => undefined, (p) => { if (p.type === 'pointerup') pressed(); });
        return true;
      }
      const side = target.closest<SVGElement>('[data-side]')?.dataset.side;
      if (side !== undefined) shape(e, area, (was, moved) => moveSide(was, +side, moved));
      else haul(e, area, pressed);
      return true;
    },
    /** A button of the small bar. */
    act(button: HTMLElement): void {
      const area = now();
      const { hue, act } = button.dataset;
      if (!area) return;
      if (hue !== undefined) restyle({ hue: +hue, col: undefined });
      if (act === 'look') openLook(button);
      if (act === 'del') remove(area);
      if (act === 'more') {
        const open = button.getAttribute('aria-expanded') === 'true';
        page.closeMenu();
        if (open) return;
        const root = page.root.getBoundingClientRect();
        const b = button.getBoundingClientRect();
        page.openMenu(menu(area), { x: b.right - root.left, y: b.bottom - root.top + 8, above: b.top - root.top - 8, right: true });
        button.setAttribute('aria-expanded', 'true');
      }
    },
    /** True when the key was for an area. */
    key(e: KeyboardEvent): boolean {
      const el = e.target as HTMLElement;
      const take = () => { e.preventDefault(); e.stopPropagation(); return true; };
      const press = e.key === 'Enter' || e.key === ' ';
      if (framing && e.key === 'Escape') { stopFraming(); return take(); }
      const tab = el.closest?.('.ut-tab') && this.at(el);
      if (tab && press) { if (chosen === tab.id) name(tab); else choose(tab.id); drawn.get(tab.id)?.tab.focus({ preventScroll: true }); if (naming) drawn.get(tab.id)!.tab.querySelector('input')?.focus(); return take(); }
      const area = now();
      if (!area) return false;
      const by: Corner = [({ ArrowLeft: -1, ArrowRight: 1 } as Record<string, number>)[e.key] ?? 0, ({ ArrowUp: -1, ArrowDown: 1 } as Record<string, number>)[e.key] ?? 0];
      const far = e.shiftKey ? 40 : 8;
      const corner = el.dataset?.corner;
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'd') { duplicate(area); return take(); }
      if (e.ctrlKey || e.metaKey || e.altKey) return false;
      if (e.key === 'Escape') { choose(null); return take(); }
      if (e.key === 'Delete' || e.key === 'Backspace') { if (corner !== undefined) dropCorner(area, +corner); else remove(area); return take(); }
      if (by[0] || by[1]) {
        if (area.lock) return take();
        if (corner !== undefined) setCorners(area, cornersOf(area).map((c, n): Corner => (n === +corner ? [c[0] + by[0] * far, c[1] + by[1] * far] : c)));
        else {
          const notes = shapesIn(cornersOf(area)).filter((one) => !one.some((i) => i.lock)).flat();
          [area, ...areasIn(area).filter((one) => !one.lock), ...page.arrowsIn(cornersOf(area)), ...notes].forEach((i) => { i.x += by[0] * far; i.y += by[1] * far; });
        }
        page.commit(e.repeat ? 'merge' : 'push');
        return take();
      }
      if (e.key === 'Enter' && !el.closest?.('button')) { name(area); return take(); }
      return false;
    },
    /** While notes are held: the areas they would be in light up. */
    hover(held_: Tile[] | null) {
      const spot = held_?.length ? middle(held_) : null;
      for (const area of areas) drawn.get(area.id)?.el.classList.toggle('in', Boolean(spot && holds(cornersOf(area), spot)));
    },
    /** What is moved as one when the page is tidied: an area with all that is in it. */
    units() {
      const inner = new Set(areas.flatMap(areasIn));
      return areas.filter((one) => !inner.has(one)).map((area) => {
        const own = [area, ...areasIn(area)];
        const notes = notesIn(area);
        return { own, notes, lock: own.some((i) => i.lock) || notes.some((i) => i.lock) };
      });
    },
    /** What belongs to each area now, and later: a note that grew out of its area makes it longer, and what is below moves down. */
    homes: () => areas.map((area) => ({ area, notes: new Set(notesIn(area).map((i) => i.id)) })),
    hug(homes: { area: Tile; notes: ReadonlySet<string> }[], grown: Tile) {
      // From the inside out, so that an area around another one grows with it.
      for (const { area, notes } of [...homes].sort((a, b) => spread(cornersOf(a.area)) - spread(cornersOf(b.area)))) {
        if (area.lock || !notes.has(grown.id) || !find(area.id)) continue;
        const b = areaBox(area);
        const low = Math.max(...page.items().filter((i) => notes.has(i.id)).map((i) => { const o = page.boxOf(i); return o.y + o.h; }));
        const by = Math.ceil((low + 24 - b.y - b.h) / 8) * 8;
        if (!(by > 0) || low <= b.y + b.h) continue;
        const half = b.y + b.h / 2;
        const under = (o: Box) => o.y >= b.y + b.h - 1 && o.x < b.x + b.w && b.x < o.x + o.w;
        const out = page.items().filter((i) => !i.p && !notes.has(i.id) && page.group(i).every((k) => !k.lock) && page.group(i).some((k) => under(page.boxOf(k))));
        areas.filter((one) => one !== area && !one.lock && under(areaBox(one))).forEach((one) => { one.y += by; });
        out.forEach((i) => { i.y += by; });
        setCorners(area, cornersOf(area).map(([x, y]): Corner => [x, y > half ? y + by : y]));
      }
      page.layout();
    },
    /** They slide along when undo or tidying puts them somewhere else. */
    spots: () => new Map(areas.map((i) => [i.id, [i.x, i.y] as Corner])),
    slide(was: ReadonlyMap<string, Corner>, time: number) {
      for (const area of areas) {
        const from = was.get(area.id);
        if (from && Math.abs(from[0] - area.x) + Math.abs(from[1] - area.y) > 1) play(drawn.get(area.id)?.el, [{ transform: `translate(${from[0] - area.x}px, ${from[1] - area.y}px)` }, { transform: 'none' }], time);
      }
    },
  };
}
