/** Drawing arrows by hand, moving their ends, and the small bar and panel with how a line looks. */
import { DASHES, FORMS, HEADS, lineOfArrow, setEnds, shapeOf, WEIGHTS, type Hold, type LineLook } from './arrows';
import type { Box, Curve, Link, Point } from './links';
import { arrowAt } from './links';
import { icon, type IconName } from './icons';
import { escapeHtml as esc } from './richtext';
import { HUES, HUE_NAMES, INK, type Tile } from './tile';

interface Choice { icon?: IconName; label: string; hint?: string; danger?: boolean; more?: () => (Choice | '-')[]; run: () => void }
/** The line that is picked: a link between two notes, or an arrow. */
export interface Picked { look: LineLook; link?: Link; arrow?: Tile; form: LineLook['form'] }

export interface ArrowPage {
  root: HTMLElement;
  /** Over the notes, in the page itself. */
  layer: SVGElement;
  /** Over everything, on the screen: the two ends. */
  handles: HTMLElement;
  ink: HTMLElement;
  pop: HTMLElement;
  readOnly: boolean;
  listen: (target: EventTarget, type: string, run: (event: any) => void) => void; // eslint-disable-line @typescript-eslint/no-explicit-any -- as the page does.
  zoom: () => number;
  toScreen: (x: number, y: number) => [number, number];
  toWorld: (x: number, y: number) => [number, number];
  local: (e: { clientX: number; clientY: number }) => [number, number];
  follow: (e: PointerEvent, move: (e: PointerEvent) => void, end: (e: PointerEvent) => void) => void;
  onEsc: (run: (() => void) | null) => void;
  pushEdge: (b: [number, number] | null, moved?: () => void) => void;
  boxOf: (id: string) => Box | undefined;
  noteAt: (x: number, y: number) => Tile | undefined;
  /** True when two notes are joined into one shape. */
  joined: (a: string, b: string) => boolean;
  link: (from: string, to: string, look: LineLook) => void;
  /** Which line is picked: `@` and the id of an arrow, or the two ends of a link. */
  picked: () => string | null;
  pick: (key: string | null) => void;
  clear: () => void;
  render: () => void;
  commit: (history?: 'push' | 'merge') => void;
  dock: () => void;
  toast: (words: string, undo?: boolean) => void;
  tell: (key: string, words: string) => void;
  id: () => string;
  clock: () => number;
}

const WIDTH = { 1: 1.5, 2: 2.5, 3: 5 } as const;
/** A line with its heads, as it is drawn on the page. It never gets too thin to see from far away. */
export function drawn(key: string, line: Curve, look: LineLook, words: string | undefined, on: boolean, form: LineLook['form']): string {
  const shape = shapeOf(line, look.form ?? form);
  const size = look.bold ?? 2;
  const wide = WIDTH[size];
  const head = 8 + wide * 1.8;
  const colour = look.paint === undefined ? INK : HUES[look.paint][1];
  const dash = look.dash === 'dash' ? ` stroke-dasharray="${wide * 4} ${wide * 3}"` : look.dash === 'dots' ? ` stroke-dasharray="0.1 ${wide * 2.6}"` : '';
  const heads = (look.dir ? arrowAt(line.to, shape.ends[1], head) : '') + (look.dir === 2 ? arrowAt(line.from, shape.ends[0], head) : '');
  const thick = `style="stroke-width:max(${wide}px, calc(${0.6 + wide * 0.5}px / var(--z, 1)))"`;
  return `<g data-link="${esc(key)}" class="${on ? 'on' : ''}"><path class="hit" d="${shape.d}" fill="none" stroke="transparent" style="stroke-width:min(80px, calc(18px / var(--z, 1)))"/><path d="${shape.d}"${dash} ${thick} fill="none" stroke="${colour}" stroke-linecap="round" stroke-linejoin="round"/>${heads ? `<path d="${heads}" ${thick} fill="none" stroke="${colour}" stroke-linecap="round" stroke-linejoin="round"/>` : ''}${words ? `<text x="${shape.mid[0]}" y="${shape.mid[1] + 5}" text-anchor="middle">${esc(words)}</text>` : ''}</g>`;
}

export function mountArrows(page: ArrowPage) {
  let arrows: Tile[] = [];
  let drawing = false;
  let before = '';
  /** The next one looks like the last one. */
  let last: LineLook = { dir: 1 };
  const find = (id: string | null | undefined) => arrows.find((one) => one.id === id);
  const now = () => { const key = page.picked(); return key?.startsWith('@') ? find(key.slice(1)) : undefined; };
  const line = (arrow: Tile) => lineOfArrow(arrow, page.boxOf);
  const points = (arrow: Tile): [Point, Point] => { const { from, to } = line(arrow); return [from, to]; };
  const boxOf = (arrow: Tile): Box => { const [a, b] = points(arrow); return { x: Math.min(a[0], b[0]), y: Math.min(a[1], b[1]), w: Math.abs(a[0] - b[0]), h: Math.abs(a[1] - b[1]) }; };

  function draw() {
    const key = page.picked();
    const html = arrows.map((one) => drawn(`@${one.id}`, line(one), one, one.title, key === `@${one.id}`, 'straight')).join('');
    if (html !== before) page.layer.innerHTML = before = html;
    view();
  }
  function view() {
    const arrow = now();
    const ends = arrow && !page.readOnly && !arrow.lock && !drawing ? points(arrow) : null;
    [...(page.handles.children as HTMLCollectionOf<HTMLElement>)].forEach((el, n) => {
      el.style.display = ends ? 'block' : 'none';
      if (!ends) return;
      const [x, y] = page.toScreen(...ends[n]);
      Object.assign(el.style, { left: `${x}px`, top: `${y}px` });
    });
  }

  /** A picture, a table and a board can be pointed at anywhere. Of the others the arrow touches the edge. */
  function holdAt([x, y]: Point): Hold | null {
    const note = page.noteAt(x, y);
    const b = note && page.boxOf(note.id);
    if (!note || !b) return null;
    return ['image', 'draw', 'table', 'board'].includes(note.k) ? { id: note.id, at: [Number(((x - b.x) / b.w).toFixed(4)), Number(((y - b.y) / b.h).toFixed(4))] } : { id: note.id };
  }
  function held(arrow: Tile, on: [Hold | null, Hold | null]) {
    // Both ends at the edge of one note would be no line at all: then it lies on the note as it was drawn.
    if (on[0] && on[1] && on[0].id === on[1].id) {
      const b = page.boxOf(on[0].id)!;
      const ends = arrow.ends!.map(([x, y]): Point => [(arrow.x + x - b.x) / b.w, (arrow.y + y - b.y) / b.h]);
      on = [{ id: on[0].id, at: ends[0] }, { id: on[0].id, at: ends[1] }];
    }
    if (on[0] || on[1]) arrow.on = on;
    else delete arrow.on;
  }
  const target = (hold: Hold | null) => page.root.querySelectorAll<HTMLElement>('.ut-stage .ut-tile').forEach((el) => el.classList.toggle('target', el.dataset.id === hold?.id));
  /** Shift keeps it level, upright or halfway between. */
  function straight([x, y]: Point, [fx, fy]: Point, shift: boolean): Point {
    if (!shift) return [x, y];
    const turn = Math.round(Math.atan2(y - fy, x - fx) / (Math.PI / 4)) * (Math.PI / 4);
    const long = Math.hypot(x - fx, y - fy);
    return [fx + Math.cos(turn) * long, fy + Math.sin(turn) * long];
  }

  function stop() {
    drawing = false;
    page.ink.innerHTML = '';
    page.root.classList.remove('framing');
    target(null);
    page.dock();
    page.render();
  }
  function start() {
    page.clear();
    drawing = true;
    page.root.classList.add('framing');
    page.dock();
    page.render();
  }
  /** `out`: it comes out of this note, from this spot on its edge. `tap` when it was only pressed. */
  function make(e: PointerEvent, out?: { id: string; spot: Point; tap: () => void }) {
    const from: Point = out?.spot ?? page.toWorld(...page.local(e));
    let to = from;
    let over = false;
    const arrow: Tile = { id: page.id(), k: 'arrow', x: 0, y: 0, w: 1, h: 1, hue: 0, tone: 1, p: null, at: page.clock(), ...last };
    const shape = () => {
      setEnds(arrow, [from, to]);
      delete arrow.on;
      held(arrow, [out ? { id: out.id } : holdAt(from), holdAt(to)]);
    };
    const back = () => Boolean(out) && holdAt(to)?.id === out!.id;
    page.onEsc(() => { over = true; page.pushEdge(null); stop(); });
    page.follow(e, (p) => {
      if (over) return;
      const b = page.local(p);
      const step = () => {
        to = straight(page.toWorld(...b), from, p.shiftKey);
        shape();
        const [x, y] = page.toScreen(0, 0);
        page.ink.innerHTML = `<g transform="translate(${x} ${y}) scale(${page.zoom()})">${drawn('', line(arrow), arrow, '', false, 'straight')}</g>`;
        target(holdAt(to));
      };
      step();
      page.pushEdge(b, step);
    }, (p) => {
      if (over) return;
      page.onEsc(null);
      page.pushEdge(null);
      const long = Math.hypot(to[0] - from[0], to[1] - from[1]) * page.zoom();
      if (p.type !== 'pointerup') return stop();
      if (out && (long < 12 || back())) { stop(); return long < 12 ? out.tap() : undefined; }
      if (long < 12) return page.toast('Drag from where it starts to where it points');
      stop();
      shape();
      page.clear();
      const [a, b] = arrow.on ?? [];
      // From one note to another it is what relates them, and finds its own way when they move.
      if (a && b && !a.at && !b.at && a.id !== b.id && !page.joined(a.id, b.id)) return page.link(a.id, b.id, { ...last, dir: last.dir || 1 });
      arrows.push(arrow);
      page.pick(`@${arrow.id}`);
      page.commit();
      page.tell('arrow', 'Drag an end to point somewhere else');
    });
  }
  /** Changes an arrow while it is held, and keeps it when it is let go. */
  function haul(e: PointerEvent, id: string, change: (arrow: Tile, was: [Point, Point], p: PointerEvent, by: Point) => void, tap?: () => void) {
    const arrow = find(id)!;
    const before = structuredClone(arrow);
    const was = points(arrow);
    const from = page.toWorld(...page.local(e));
    const start_ = page.local(e);
    let [moved, over] = [false, false];
    const end = () => { page.onEsc(null); page.pushEdge(null); target(null); page.root.classList.remove('hauling'); };
    const back = () => { over = true; end(); const one = find(id); if (one) { Object.assign(one, before); if (!before.on) delete one.on; } page.render(); };
    page.follow(e, (p) => {
      const b = page.local(p);
      if (over || (!moved && Math.hypot(b[0] - start_[0], b[1] - start_[1]) < 5)) return;
      if (!moved) {
        moved = true;
        page.clear();
        page.pick(`@${id}`);
        page.root.classList.add('hauling');
        page.onEsc(back);
      }
      const step = () => {
        const one = find(id);
        if (!one) return;
        const at = page.toWorld(...b);
        change(one, was, p, [at[0] - from[0], at[1] - from[1]]);
        draw();
      };
      step();
      page.pushEdge(b, step);
    }, (p) => {
      if (over) return;
      if (!moved) return p.type === 'pointerup' ? tap?.() : undefined;
      if (p.type === 'pointercancel') return back();
      end();
      const one = find(id);
      if (one) held(one, [0, 1].map((n) => one.on?.[n] ?? null) as [Hold | null, Hold | null]);
      page.commit();
    });
  }
  const place = (arrow: Tile, ends: [Point, Point], on: [Hold | null, Hold | null]) => {
    setEnds(arrow, ends);
    if (on[0] || on[1]) arrow.on = on;
    else delete arrow.on;
  };
  page.listen(page.handles, 'pointerdown', (e: PointerEvent) => {
    const end = (e.target as HTMLElement).dataset.end;
    const arrow = now();
    if (!arrow || end === undefined || e.button) return;
    e.preventDefault();
    e.stopPropagation();
    haul(e, arrow.id, (one, was, p, by) => {
      const n = +end as 0 | 1;
      const ends = [...was] as [Point, Point];
      ends[n] = straight([was[n][0] + by[0], was[n][1] + by[1]], was[1 - n], p.shiftKey);
      const on: [Hold | null, Hold | null] = [one.on?.[0] ?? null, one.on?.[1] ?? null];
      on[n] = holdAt(ends[n]);
      place(one, ends, on);
      target(on[n]);
    });
  });

  /* ---------- how a line looks ---------- */
  const change = (one: Picked, set: LineLook) => {
    Object.assign(one.look, set);
    for (const [key, plain] of [['dir', one.arrow ? undefined : 0], ['dash', ''], ['bold', 2], ['paint', undefined]] as const) if ((one.look[key] as unknown) === plain || one.look[key] === undefined) delete one.look[key];
    if (one.arrow) last = Object.fromEntries((['dir', 'form', 'dash', 'bold', 'paint'] as const).flatMap((key) => (one.look[key] === undefined ? [] : [[key, one.look[key]]])));
    page.commit();
  };
  const sample = (look: LineLook) => `<svg width="30" height="18" viewBox="0 0 30 18" aria-hidden="true">${drawn('', { from: [3, 13], to: [27, 5], fromSide: [1, 0], toSide: [-1, 0], mid: [15, 9], d: 'M3 13C15 13 15 5 27 5' }, { ...look, bold: 1 }, '', false, 'straight').replace(/<path class="hit"[^>]*>/, '').replaceAll('data-link=""', '')}</svg>`;
  function barHtml(one: Picked): string {
    const button = (what: string, name: IconName, label: string) => `<button data-line="${what}" aria-label="${label}" title="${label}">${icon(name, 17)}</button>`;
    const dots = [undefined, 0, 1, 2, 3, 4].map((n) => `<button class="ut-dot" data-line-paint="${n ?? ''}" aria-label="${n === undefined ? 'Ink' : HUE_NAMES[n]}" title="${n === undefined ? 'Ink' : HUE_NAMES[n]}" aria-pressed="${one.look.paint === n}"><i style="--c:${n === undefined ? INK : HUES[n][1]}"></i></button>`).join('');
    return `${dots}<hr><button data-line="look" aria-label="Arrow heads, shape and line" title="Arrow heads, shape and line" aria-expanded="${page.pop.style.display === 'block'}">${sample({ ...one.look, form: one.look.form ?? one.form })}</button>${button('label', 'text', 'Write on it')}${one.link ? button('go', 'go', 'Go to the other end') : ''}${button('cut', one.link ? 'cut' : 'bin', one.link ? 'Remove this link' : 'Delete')}`;
  }
  function popHtml(one: Picked): string {
    const { dir = 0, form = one.form, dash = '', bold = 2 } = one.look;
    const chips = (key: string, list: readonly (readonly [string | number, string])[], on: string | number) => `<div class="ut-sp-chips">${list.map(([value, label]) => `<button type="button" class="ut-sp-chip" data-ln-${key}="${value}" aria-pressed="${on === value}">${label}</button>`).join('')}</div>`;
    const part = (name: string, body: string) => `<div class="ut-sp-sec"><div class="ut-sp-head"><span>${name}</span></div>${body}</div>`;
    return part('Arrow heads', chips('dir', HEADS, dir)) + part('Shape', chips('form', FORMS, form!)) + part('Line', chips('dash', DASHES, dash)) + part('Thickness', chips('bold', WEIGHTS, bold));
  }
  /** What a chip of the panel sets. Null when it was none of ours. */
  function chip(d: DOMStringMap): LineLook | null {
    if (d.lnDir !== undefined) return { dir: +d.lnDir as 0 | 1 | 2 };
    if (d.lnForm) return { form: d.lnForm as LineLook['form'] };
    if (d.lnDash !== undefined) return { dash: d.lnDash as LineLook['dash'] };
    if (d.lnBold) return { bold: +d.lnBold as 1 | 3 };
    return null;
  }
  function menu(one: Picked, acts: { write: () => void; remove: () => void; swap: () => void }): (Choice | '-')[] {
    const of = <T extends string | number>(key: 'dir' | 'form' | 'dash' | 'bold', list: readonly (readonly [T, string])[], on: T) => () =>
      list.map(([value, label]): Choice => ({ icon: value === on ? 'done' : 'none', label, run: () => change(one, { [key]: value }) }));
    const { dir = 0, form = one.form, dash = '', bold = 2 } = one.look;
    const none = () => undefined;
    return [
      { icon: 'text', label: 'Write on it', hint: 'Double-click', run: acts.write },
      { icon: 'both', label: 'Arrow heads', more: of('dir', HEADS, dir), run: none },
      { icon: 'near', label: 'Shape', more: of('form', FORMS, form!), run: none },
      { icon: 'line', label: 'Line', more: of('dash', DASHES as readonly (readonly [string, string])[], dash as string), run: none },
      { icon: 'pen', label: 'Thickness', more: of('bold', WEIGHTS, bold), run: none },
      { icon: 'swap', label: 'Point the other way', run: acts.swap }, '-',
      { icon: one.link ? 'cut' : 'bin', label: one.link ? 'Remove this link' : 'Delete', hint: 'Del', danger: !one.link, run: acts.remove },
    ];
  }

  return {
    list: () => arrows,
    load(list: Tile[]) { arrows = list; },
    find, draw, view, boxOf, start, stop, make, barHtml, popHtml, chip, change, menu,
    drawing: () => drawing,
    mid: (arrow: Tile) => shapeOf(line(arrow), arrow.form ?? 'straight').mid,
    /** Before it is kept: where its ends are now, for when a note that holds one is gone and for small pictures of the page. */
    settle() { for (const one of arrows) setEnds(one, points(one)); },
    /** A press on an arrow: it is picked, and goes along when it is dragged. */
    press(e: PointerEvent, id: string, tap: () => void) {
      if (find(id)?.lock) return page.follow(e, () => undefined, (p) => { if (p.type === 'pointerup') tap(); });
      haul(e, id, (one, was, _, by) => {
        const ends = was.map(([x, y]) => [x + by[0], y + by[1]]) as [Point, Point];
        place(one, ends, [holdAt(ends[0]), holdAt(ends[1])]);
      }, tap);
    },
    /** Those with nothing outside this box, which go along with what is in it. */
    inside: (holds: (point: Point) => boolean) => arrows.filter((one) => points(one).every(holds)),
    /** Arrows that were held by notes which are gone. */
    without: (ids: ReadonlySet<string>) => arrows.filter((one) => one.on?.some((hold) => hold && ids.has(hold.id))),
    nudge(arrow: Tile, dx: number, dy: number) { const ends = points(arrow).map(([x, y]) => [x + dx, y + dy]) as [Point, Point]; place(arrow, ends, [holdAt(ends[0]), holdAt(ends[1])]); },
  };
}
