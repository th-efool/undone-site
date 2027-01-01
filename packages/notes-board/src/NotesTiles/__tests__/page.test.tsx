// @vitest-environment jsdom
import React from 'react';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { cleanup, render } from '@testing-library/react';
import { NotesCanvas } from '../../NotesCanvas/NotesCanvas';
import { canvasDocToScene, sceneToCanvasDoc } from '../../NotesCanvas/sceneBridge';
import { emptyDoc } from '@undone/canvas/core';
import type { CanvasSceneData } from '../../types';
import { groupsToMarkdown } from '../exporting';
import { readTile, writeTile, type Tile } from '../tile';

beforeAll(() => {
  vi.stubGlobal('ResizeObserver', class { observe() {} disconnect() {} });
  vi.stubGlobal('matchMedia', () => ({ matches: true }));
  document.execCommand = vi.fn(() => false);
  Element.prototype.scrollIntoView = vi.fn();
  document.elementsFromPoint = () => [];
});
afterEach(cleanup);

const base = { x: 0, y: 0, w: 300, hue: 2, tone: 1, p: null, at: 1 };
const sceneOf = (...tiles: Tile[]): CanvasSceneData => {
  const doc = emptyDoc();
  for (const tile of tiles) (doc.objects as Record<string, unknown>)[tile.id] = writeTile(tile, { w: 300, h: 120 }, tile.k === 'image' ? 'image/png' : undefined);
  (doc.assets as Record<string, unknown>).pic = { id: 'pic', mime: 'image/png', dataUrl: 'data:image/png;base64,AAAA' };
  return canvasDocToScene(doc);
};
const note = { ...base, id: 'a', k: 'text', html: '<div>Lab</div><ul class="tasks"><li>Report @1 Jan 3pm</li><li>Tea</li></ul>', sr: { q: { step: 1, due: '2027-01-01' } } } as Tile;
const slide = { ...base, id: 'b', k: 'image', f: 'pic', cap: 'Slide', ar: 1.5, iw: 300, p: { id: 'a', s: 'r', o: 0 } } as Tile;

describe('a page of tiles', () => {
  it('is what a new note opens as, and older drawings stay drawings', () => {
    const { container } = render(<NotesCanvas noteId="new" initialScene={null} onSceneChange={vi.fn()} />);
    expect(container.querySelector('[data-notes-canvas="tiles"] .ut-dock')).not.toBeNull();
    cleanup();
    const old = render(<NotesCanvas noteId="old" initialScene={{ elements: [{ id: 'r', type: 'rectangle', x: 0, y: 0, width: 9, height: 9 }], appState: { viewBackgroundColor: '#000' }, files: {} }} onSceneChange={vi.fn()} />);
    expect(old.container.querySelector('[data-notes-canvas="tiles"]')).toBeNull();
  });

  it('puts its tools in the bar of the app, and takes them away again', () => {
    const toolbar = document.createElement('div');
    document.body.append(toolbar);
    const { container, unmount } = render(<NotesCanvas noteId="b" initialScene={sceneOf(note)} onSceneChange={vi.fn()} page={{ toolbar }} />);
    expect(container.querySelector('[data-tool]')).toBeNull();
    const button = toolbar.querySelector('[data-tool="export"]') as HTMLElement;
    button.click();
    expect(button.getAttribute('aria-expanded')).toBe('true');
    expect((container.querySelector('.ut-menu') as HTMLElement).textContent).toContain('PDF or print');
    document.body.dispatchEvent(new Event('pointerdown', { bubbles: true }));
    expect(button.getAttribute('aria-expanded')).toBe('false');
    unmount();
    expect(toolbar.childNodes).toHaveLength(0);
    toolbar.remove();
  });

  describe('edges and seams', () => {
    /** A page 1200 by 800 where every tile measures 300 by 100. */
    let tall = 100;
    const open = (...tiles: Tile[]) => {
      const sizes = { offsetWidth: 300, offsetHeight: tall, clientWidth: 1200, clientHeight: 800 };
      Object.entries(sizes).forEach(([key, value]) => vi.spyOn(HTMLElement.prototype, key as 'offsetHeight', 'get').mockReturnValue(value));
      const { container } = render(<NotesCanvas noteId={`g${Math.random()}`} initialScene={sceneOf(...tiles)} onSceneChange={vi.fn()} />);
      const el = (name: string) => container.querySelector(`[data-el="${name}"]`) as HTMLElement;
      const stage = container.querySelector('.ut-stage') as HTMLElement;
      const mouse = (type: string, x: number, y: number, on: Element | Window = stage) => {
        const [, vx, vy, z] = /translate\((.+)px,\s*(.+)px\) scale\((.+)\)/.exec(el('world').style.transform)!.map(Number);
        const event = new MouseEvent(type, { bubbles: true, cancelable: true, clientX: vx + x * z, clientY: vy + y * z });
        Object.defineProperty(event, 'pointerId', { value: 1 });
        on.dispatchEvent(event);
      };
      const rest = async (x: number, y: number) => {
        mouse('pointermove', x, y);
        await new Promise((done) => { setTimeout(done, 170); });
      };
      const press = (x: number, y: number) => { mouse('pointerdown', x, y); mouse('pointerup', x, y, window); };
      const spots = () => [...container.querySelectorAll<HTMLElement>('.ut-tile')].map((t) => [parseFloat(t.style.left), parseFloat(t.style.top)]);
      const menu = () => [...container.querySelectorAll('.ut-menu [data-item]')].map((i) => i.querySelector('span')?.textContent ?? i.getAttribute('aria-label'));
      const pick = (label: string) => ([...container.querySelectorAll('.ut-menu [data-item]')].find((i) => i.querySelector('span')?.textContent === label) as HTMLElement).click();
      return { container, el, mouse, rest, press, spots, menu, pick };
    };
    afterEach(() => { tall = 100; vi.restoreAllMocks(); Element.prototype.scrollIntoView = vi.fn(); document.execCommand = vi.fn(() => false); });
    const text = (id: string, more: Partial<Tile> = {}) => ({ ...base, id, k: 'text', html: `<div>${id}</div>`, ...more }) as Tile;

    it('cuts a seam and leaves only a small gap', async () => {
      const page = open(text('a'), text('b', { p: { id: 'a', s: 'r', o: 0 } }));
      await page.rest(300, 50);
      expect(page.el('seam').style.display).toBe('flex');
      page.el('cut').click();
      const [one, two] = page.spots();
      expect(two[0] - one[0] - 300).toBe(14);
      expect(page.el('seam').style.display).toBe('none');
    });

    it('moves what is in the way of a cut over, not the piece past it', async () => {
      const page = open(text('a'), text('c', { x: 0, y: 100, p: { id: 'a', s: 'b', o: 0 } }), text('b', { p: { id: 'a', s: 'r', o: 0 } }), text('far', { x: 605, y: 0 }));
      await page.rest(300, 50);
      page.el('cut').click();
      expect(page.spots()).toEqual([[0, 0], [314, 0], [0, 100], [628, 0]]);
    });

    it('docks a new note level with the pointer, and off the ground already taken', async () => {
      tall = 400;
      const page = open(text('a'));
      page.container.querySelector<HTMLElement>('[data-z="fit"]')!.click();
      await page.rest(310, 232);
      expect(page.el('add').style.display).toBe('flex');
      page.press(310, 232);
      expect(page.spots()[1]).toEqual([300, 200]);
    });

    it('pulls one note out after two quick presses inside its edge, and not on a plain drag', () => {
      const page = open(text('a'), text('b', { p: { id: 'a', s: 'r', o: 0 } }), text('c', { p: { id: 'b', s: 'r', o: 0 } }));
      const b = () => page.container.querySelector('[data-id="b"]') as HTMLElement;
      const drag = (x: number, y: number, by: number) => {
        page.mouse('pointerdown', x, y, b());
        page.mouse('pointermove', x, y + by / 2, window);
        page.mouse('pointermove', x, y + by, window);
      };
      const drop = (x: number, y: number) => page.mouse('pointerup', x, y, window);
      // A plain drag from the edge takes the whole shape along.
      drag(450, 10, 304);
      drop(450, 314);
      expect(page.spots()).toEqual([[0, 304], [300, 304], [600, 304]]);
      // Two presses in the middle change nothing.
      for (let n = 0; n < 2; n += 1) { page.mouse('pointerdown', 450, 354, b()); drop(450, 354); }
      expect(b().classList.contains('loose')).toBe(false);
      // Two on the edge unstick it; Esc sticks it back, also while it is dragged.
      const twice = () => { page.mouse('pointerdown', 450, 314, b()); drop(450, 314); page.mouse('pointerdown', 450, 314, b()); drop(450, 314); };
      twice();
      expect(b().classList.contains('loose')).toBe(true);
      expect(page.spots()).toEqual([[0, 304], [300, 304], [600, 304]]);
      drag(450, 354, 400);
      expect(page.spots()).toEqual([[0, 304], [300, 704], [300, 304]]);
      b().dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
      drop(450, 754);
      expect(page.spots()).toEqual([[0, 304], [300, 304], [600, 304]]);
      twice();
      drag(450, 354, 400);
      drop(450, 754);
      // The two it stood between close up.
      expect(page.spots()).toEqual([[0, 304], [304, 704], [300, 304]]);
      expect(b().classList.contains('loose')).toBe(false);
    });

    it('slides a joined note along the edge once it is chosen, and lets go when it is pulled away', () => {
      const page = open(text('a'), text('b', { p: { id: 'a', s: 'r', o: 0 } }));
      const b = page.container.querySelector('[data-id="b"]') as HTMLElement;
      const drag = (x: number, y: number, dx: number, dy: number) => {
        page.mouse('pointerdown', x, y, b);
        for (const part of [0.1, 0.5, 1]) page.mouse('pointermove', x + dx * part, y + dy * part, window);
        page.mouse('pointerup', x + dx, y + dy, window);
      };
      // The first press chooses it.
      page.mouse('pointerdown', 450, 50, b);
      page.mouse('pointerup', 450, 50, window);
      drag(450, 50, 5, 40);
      expect(page.spots()).toEqual([[0, 0], [300, 40]]);
      drag(450, 90, 200, 300);
      expect(page.spots()[0]).toEqual([0, 0]);
      expect(page.spots()[1][0]).toBeGreaterThan(450);
    });

    it('opens nothing when a picture is pressed twice', () => {
      const page = open(text('a', { k: 'image', f: 'none', ar: 1 }));
      page.container.querySelector('[data-id="a"]')!.dispatchEvent(new MouseEvent('dblclick', { bubbles: true }));
      expect(page.el('read').style.display).not.toBe('block');
    });

    const world = (page: ReturnType<typeof open>) => page.el('world').style.transform;

    it('takes over when the browser scrolls to the caret, so nothing sits beside where it seems', () => {
      const page = open(text('a'), text('b', { x: 500 }));
      const stage = page.container.querySelector('.ut-stage') as HTMLElement;
      const [, y] = /translate\(.+px,\s*(.+)px\)/.exec(world(page))!.map(Number);
      stage.scrollTop = 120;
      stage.dispatchEvent(new Event('scroll'));
      expect(stage.scrollTop).toBe(0);
      expect(Number(/translate\(.+px,\s*(.+)px\)/.exec(world(page))![1])).toBe(y - 120);
    });

    it('stays where it was when the app makes the same page again', () => {
      const scene = sceneOf(text('a'), text('b', { x: 500 }));
      vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(1200);
      vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(800);
      const one = render(<NotesCanvas noteId="same" initialScene={scene} onSceneChange={vi.fn()} />);
      const where = () => (document.querySelector('.ut-world') as HTMLElement).style.transform;
      const first = where();
      one.container.querySelector('.ut-stage')!.dispatchEvent(new WheelEvent('wheel', { deltaY: 5000, bubbles: true, cancelable: true }));
      const moved = where();
      expect(moved).not.toBe(first);
      one.unmount();
      render(<NotesCanvas noteId="same" initialScene={scene} onSceneChange={vi.fn()} />);
      expect(where()).toBe(moved);
    });

    it('does not move when one of two fingers is lifted', () => {
      vi.stubGlobal('PointerEvent', class extends MouseEvent {});
      const page = open(text('a'), text('b', { x: 500 }));
      const stage = page.container.querySelector('.ut-stage')!;
      const finger = (type: string, id: number, x: number, y: number, on: Element | Window = window) => on.dispatchEvent(Object.defineProperties(new MouseEvent(type, { bubbles: true, cancelable: true, clientX: x, clientY: y }), { pointerId: { value: id }, pointerType: { value: 'touch' } }));
      finger('pointerdown', 1, 600, 700, stage);
      finger('pointerdown', 2, 600, 500, stage);
      finger('pointermove', 1, 600, 760);
      finger('pointermove', 2, 600, 300);
      finger('pointerup', 2, 600, 300);
      const pinched = world(page);
      finger('pointermove', 1, 604, 765);
      expect(world(page)).toBe(pinched);
      finger('pointerup', 1, 604, 765);
      expect(world(page)).toBe(pinched);
    });

    it('shows where you are on a map of the page, and goes where the map is pressed', () => {
      const page = open(text('a'), text('b', { x: 3000, y: 2000 }));
      expect(page.el('mapin').querySelectorAll('rect')).toHaveLength(2);
      vi.spyOn(page.el('map').firstElementChild!, 'getBoundingClientRect').mockReturnValue({ left: 1000, top: 60, width: 180, height: 120 } as DOMRect);
      const before = world(page);
      const at = (type: string, on: Element | Window) => on.dispatchEvent(Object.defineProperty(new MouseEvent(type, { bubbles: true, cancelable: true, clientX: 1170, clientY: 170 }), 'pointerId', { value: 1 }));
      at('pointerdown', page.el('map'));
      at('pointerup', window);
      expect(world(page)).not.toBe(before);
      page.el('mapb').click();
      expect(page.el('map').style.display).toBe('none');
      page.el('mapb').click();
      expect(page.el('map').style.display).toBe('block');
    });

    it('moves the page with the frame on the map, from where it was picked up, and Esc puts it back', () => {
      const page = open(text('a'), text('b', { x: 3000, y: 2000 }));
      for (let n = 0; n < 5; n += 1) page.container.querySelector<HTMLElement>('[data-z="in"]')!.click();
      vi.spyOn(page.el('map').firstElementChild!, 'getBoundingClientRect').mockReturnValue({ left: 1000, top: 60, width: 180, height: 120 } as DOMRect);
      const here = page.el('maphere');
      const [vx, vy, vw, vh] = page.el('map').firstElementChild!.getAttribute('viewBox')!.split(' ').map(Number);
      const size = Math.min(180 / vw, 120 / vh);
      const num = (key: string) => Number(here.getAttribute(key));
      // Close to its corner, not its middle.
      const x = 1000 + 90 + (num('x') + num('width') * 0.2 - vx - vw / 2) * size;
      const y = 60 + 60 + (num('y') + num('height') * 0.2 - vy - vh / 2) * size;
      const at = (type: string, on: Element | Window, dx = 0) => on.dispatchEvent(Object.defineProperty(new MouseEvent(type, { bubbles: true, cancelable: true, clientX: x + dx, clientY: y }), 'pointerId', { value: 1 }));
      const before = world(page);
      const left = () => Number(/translate\((.+)px,/.exec(world(page))![1]);
      const [from, zoom] = [left(), Number(/scale\((.+)\)/.exec(before)![1])];
      at('pointerdown', here);
      at('pointerup', window);
      expect(world(page)).toBe(before);
      at('pointerdown', here);
      at('pointermove', window, 5);
      expect(left()).toBeCloseTo(from - (5 / size) * zoom, 3);
      page.container.querySelector('.ut')!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
      expect(left()).toBeCloseTo(from, 3);
      at('pointermove', window, 9);
      at('pointerup', window, 9);
      expect(left()).toBeCloseTo(from, 3);
    });

    it('shakes one note loose, and the rest goes back where it was', () => {
      const page = open(text('a'), text('b', { p: { id: 'a', s: 'r', o: 0 } }), text('c', { p: { id: 'b', s: 'r', o: 0 } }));
      page.mouse('pointerdown', 450, 50, page.container.querySelector('[data-id="b"]')!);
      for (let n = 1; n <= 7; n += 1) page.mouse('pointermove', 450 + (n % 2) * 90, 60, window);
      page.mouse('pointermove', 450, 650, window);
      page.mouse('pointerup', 450, 650, window);
      const [a, b, c] = page.spots();
      expect([a, c]).toEqual([[0, 0], [300, 0]]);
      expect(b[1]).toBeGreaterThan(400);
    });

    it('deletes what is dropped on the bin, and Undo brings it back', () => {
      const page = open(text('a'), text('b', { x: 500 }));
      vi.spyOn(page.el('bin'), 'getBoundingClientRect').mockReturnValue({ left: 500, right: 700, top: 700, bottom: 760, width: 200, height: 60 } as DOMRect);
      page.mouse('pointerdown', 600, 50, page.container.querySelector('[data-id="b"]')!);
      const over = (type: string) => window.dispatchEvent(Object.defineProperty(new MouseEvent(type, { bubbles: true, cancelable: true, clientX: 600, clientY: 730 }), 'pointerId', { value: 1 }));
      over('pointermove');
      over('pointermove');
      over('pointerup');
      expect(page.spots()).toHaveLength(1);
      (page.container.querySelector('.ut-toast button') as HTMLElement).click();
      expect(page.spots()).toHaveLength(2);
    });

    it('lines its side up with the note it is stacked on while its width changes', () => {
      const page = open(text('a'), text('b', { w: 200, p: { id: 'a', s: 'b', o: 0 } }));
      const b = page.container.querySelector('[data-id="b"]') as HTMLElement;
      page.press(150, 150);
      page.mouse('pointerdown', 150, 150, b);
      page.mouse('pointerup', 150, 150, window);
      page.mouse('pointerdown', 200, 150, page.el('size'));
      page.mouse('pointermove', 250, 150, window);
      expect(b.style.width).toBe('240px');
      page.mouse('pointermove', 291, 150, window);
      expect(b.style.width).toBe('300px');
      page.mouse('pointerup', 291, 150, window);
    });

    it('selects what a box drawn on the page touches, and only moves the page with the right button', () => {
      const page = open(text('a', { x: 100, y: 100 }), text('b', { x: 500, y: 100 }), text('c', { x: 100, y: 600 }));
      const stage = page.container.querySelector('.ut-stage')!;
      const chosen = () => [...page.container.querySelectorAll<HTMLElement>('.ut-tile.sel')].map((el) => el.dataset.id);
      const world = () => (page.container.querySelector('.ut-world') as HTMLElement).style.transform;
      const before = world();
      page.mouse('pointerdown', 40, 60, stage);
      page.mouse('pointermove', 300, 200, window);
      page.mouse('pointermove', 700, 300, window);
      page.mouse('pointerup', 700, 300, window);
      expect([chosen(), world()]).toEqual([['a', 'b'], before]);
      const right = (type: string, x: number, y: number, on: EventTarget) => on.dispatchEvent(Object.defineProperty(new MouseEvent(type, { bubbles: true, cancelable: true, button: 2, buttons: 2, clientX: x, clientY: y }), 'pointerId', { value: 1 }));
      right('pointerdown', 40, 500, stage);
      right('pointermove', 90, 540, window);
      right('pointermove', 140, 560, window);
      right('pointerup', 140, 560, window);
      expect(world()).not.toBe(before);
      expect(chosen()).toEqual(['a', 'b']);
    });

    it('has corners that make a note bigger and dots on its sides that begin an arrow', () => {
      const page = open(text('a'), text('b', { x: 700, y: 400 }));
      const a = page.container.querySelector('[data-id="a"]') as HTMLElement;
      const pick = () => { page.press(150, 50); page.mouse('pointerdown', 150, 50, a); page.mouse('pointerup', 150, 50, window); };
      pick();
      const part = (name: string) => page.el('frame').querySelector(`[data-${name}]`) as HTMLElement;
      expect([part('corner="br"').style.display, part('pull="r"').style.display]).toEqual(['block', 'block']);
      page.mouse('pointerdown', 300, 100, part('corner="br"'));
      page.mouse('pointermove', 400, 180, window);
      page.mouse('pointerup', 400, 180, window);
      expect([a.style.width, a.style.minHeight]).toEqual(['400px', '184px']);
      pick();
      page.mouse('pointerdown', 400, 50, part('pull="r"'));
      page.mouse('pointermove', 500, 300, window);
      page.mouse('pointerup', 500, 300, window);
      expect(page.container.querySelectorAll('.ut-arrows [data-link]')).toHaveLength(1);
      pick();
      page.mouse('pointerdown', 400, 50, part('pull="r"'));
      page.mouse('pointermove', 750, 450, window);
      page.mouse('pointerup', 750, 450, window);
      // Where it was let go, not the edge nearest to the other note.
      expect(page.container.querySelectorAll('.ut-arrows [data-link]')).toHaveLength(2);
      expect([...page.container.querySelectorAll('.ut-arrows [data-link] path')].some((path) => path.getAttribute('d')?.endsWith('750 450'))).toBe(true);
    });

    it('widens a shorter note where it is stuck on, and not when the sides match', () => {
      const flares = (page: ReturnType<typeof open>) => [...page.container.querySelectorAll('.ut-fil path')].map((path) => path.getAttribute('fill'));
      expect(flares(open(text('a'), text('b', { p: { id: 'a', s: 'r', o: 0 } })))).toHaveLength(0);
      cleanup();
      vi.restoreAllMocks();
      const page = open(text('a'), text('b', { tone: 2, p: { id: 'a', s: 'r', o: 60 } }));
      const [one, two] = flares(page);
      expect(one).not.toBe(two); // Each in the colour of the note that ends there.
    });

    it('adds between two joined notes, and closes up when that one goes', async () => {
      const page = open(text('a'), text('b', { y: 100, p: { id: 'a', s: 'b', o: 0 } }));
      await page.rest(150, 100);
      page.el('slip').click();
      expect(page.spots()).toEqual([[0, 0], [0, 200], [0, 100]]);
      page.press(800, 600);
      expect(page.spots()).toEqual([[0, 0], [0, 100]]);
    });

    it('merges two joined notes, and carries over what hung on the second', () => {
      const page = open(text('a'), text('b', { p: { id: 'a', s: 'b', o: 0 } }), text('c', { p: { id: 'b', s: 'b', o: 0 } }));
      page.mouse('contextmenu', 150, 100);
      page.pick('Merge into one note');
      expect([...page.container.querySelectorAll('.ut-doc')].map((i) => i.textContent)).toEqual(['ab', 'c']);
      expect(page.spots()).toEqual([[0, 0], [0, 100]]);
    });

    it('leaves a copy behind on Alt drag, and never moves what is locked', () => {
      const page = open(text('a'), text('b', { x: 600, lock: true }));
      const [a, b] = page.container.querySelectorAll('.ut-tile');
      const drag = (el: Element, x: number, alt: boolean) => {
        el.dispatchEvent(Object.defineProperty(new MouseEvent('pointerdown', { bubbles: true, altKey: alt, clientX: 600, clientY: 400 }), 'pointerId', { value: 1 }));
        for (const type of ['pointermove', 'pointerup']) window.dispatchEvent(Object.defineProperty(new MouseEvent(type, { clientX: 600, clientY: 400 + x }), 'pointerId', { value: 1 }));
      };
      drag(b, 200, false);
      expect(page.spots()).toEqual([[0, 0], [600, 0]]);
      drag(a, 240, true);
      expect(page.spots()).toHaveLength(3);
      expect(page.spots()).toContainEqual([0, 0]);
    });

    it('links two notes, hides the line while they are joined, and names it in exports', () => {
      const linked = { links: [{ to: 'b', label: 'because', dir: 1 }, { to: 'gone' }] } as Partial<Tile>;
      const page = open(text('a', linked), text('b', { x: 600 }));
      expect(page.container.querySelectorAll('[data-link]')).toHaveLength(1);
      expect(page.container.querySelector('[data-link] text')!.textContent).toBe('because');
      page.mouse('contextmenu', 450, 50, page.container.querySelector('[data-link] path')!);
      page.pick('Remove this link');
      expect(page.container.querySelectorAll('[data-link]')).toHaveLength(0);
      cleanup();
      const joined = open(text('a', linked), text('b', { p: { id: 'a', s: 'r', o: 0 } }));
      expect(joined.container.querySelectorAll('[data-link]')).toHaveLength(0);
      expect(groupsToMarkdown('Page', [[text('a', linked)], [text('b')]])).toContain('Related: b (because)');
    });

    it('folds what is under a heading', () => {
      const page = open({ ...text('a'), html: '<h2 class="shut">One</h2><div>in</div><h3>deeper</h3><h2>Two</h2><div>out</div>' } as Tile);
      expect([...page.container.querySelectorAll('.ut-hid')].map((i) => i.textContent)).toEqual(['in', 'deeper']);
    });

    it('has a menu for the page, an edge, a seam, a note and several', () => {
      Object.defineProperty(HTMLElement.prototype, 'innerText', { configurable: true, get() { return this.textContent; } });
      const page = open(text('a'), text('b', { p: { id: 'a', s: 'r', o: 0 } }));
      const tile = page.container.querySelector('.ut-tile')!;
      page.mouse('contextmenu', 100, 600);
      expect(page.menu()).toEqual(['Write here', 'Add', 'Paste', 'Tidy up', 'Select everything', 'Fit everything']);
      page.pick('Add');
      expect(page.menu()).toEqual(['Add', 'Tasks', 'Table', 'Board', 'Maths', 'Graph', 'Picture or file', 'Draw', 'Arrow', 'Area']);
      page.pick('Add');
      page.pick('Select everything');
      page.mouse('contextmenu', 100, 50, tile);
      expect(page.menu()[0]).toBe('Join into one shape');
      page.mouse('contextmenu', -10, 50);
      expect(page.menu()).toEqual(['Write', 'Tasks', 'Table', 'Board', 'Maths', 'Graph', 'Picture or file', 'Paste']);
      page.pick('Table');
      expect(page.spots()).toContainEqual([-300, 0]);
      page.mouse('contextmenu', 300, 50, page.el('size'));
      expect(page.menu()).toEqual(['Add between', 'Swap the two', 'Merge into one note', 'Separate']);
      page.pick('Swap the two');
      expect([...page.container.querySelectorAll('.ut-tile .ut-doc')].map((i) => i.textContent)).toEqual(['b', 'a']);
    });
  });

  it('formats Markdown as it is typed, even when a whole phrase lands at once', async () => {
    const { container } = render(<NotesCanvas noteId="typing" initialScene={null} onSceneChange={vi.fn()} />);
    (container.querySelector('[data-new="text"]') as HTMLElement).click();
    const doc = container.querySelector('.ut-tile .ut-doc') as HTMLElement;
    const type = async (html: string) => {
      doc.innerHTML = html;
      let last: Node = doc;
      while (last.lastChild) last = last.lastChild;
      getSelection()!.collapse(last, (last as Text).data.length);
      doc.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertText' }));
      await new Promise((done) => { setTimeout(done, 5); });
      return doc.innerHTML.replace(/\u200b/g, '').replace(/ class=""/g, '');
    };
    expect(await type('<div># Big</div>')).toBe('<h1>Big</h1>');
    expect(await type('<div>one<br>## two</div>')).toBe('<div>one</div><h2>two</h2>');
    expect(await type('<div>- [ ] task</div>')).toBe('<ul class="tasks"><li>task</li></ul>');
    expect(await type('<div>4. four</div>')).toBe('<ol start="4"><li>four</li></ol>');
    expect(await type('<div>a **b** and _c_ d</div>')).toBe('<div>a <b>b</b> and <i>c</i> d</div>');
    expect(await type('<div>**almost*</div>')).toBe('<div>**almost*</div>');
    expect(await type('<div><code># code</code></div>')).toBe('<div><code># code</code></div>');
    expect(await type('<div>a -> </div>')).toBe('<div>a → </div>');
    expect(await type('<div>! mind this</div>')).toBe('<blockquote class="box">mind this</blockquote>');
    // Backspace right after gives back what was typed, and it stays that way.
    expect(await type('<div>a **b**</div>')).toBe('<div>a <b>b</b></div>');
    doc.dispatchEvent(new KeyboardEvent('keydown', { key: 'Backspace', bubbles: true, cancelable: true }));
    expect(doc.textContent!.replace(/\ufeff/g, '')).toBe('a **b**');
    expect(await type(doc.innerHTML)).not.toContain('<b>');
  });

  it('survives being shared as plain elements', () => {
    const scene = JSON.parse(JSON.stringify(sceneOf(note, slide))) as CanvasSceneData;
    expect(scene.elements.map((e) => (e as { type: string }).type)).toEqual(['rectangle', 'text', 'image', 'text']);
    const back = sceneToCanvasDoc({ ...scene, doc: undefined });
    expect(Object.values(back.objects).map((object) => readTile(object))).toEqual([note, slide]);
    expect(back.assets.pic.dataUrl).toContain('data:image/png');
  });

  it('notices words changed on another device', () => {
    const version = (tile: Tile) => (sceneOf(tile).elements[0] as { version: number }).version;
    expect(version(note)).toBe(version({ ...note }));
    expect(version(note)).not.toBe(version({ ...note, html: '<div>Other</div>' }));
  });

  it('writes days in pasted words out as dates', () => {
    const onSceneChange = vi.fn();
    render(<NotesCanvas noteId="p" initialScene={null} onSceneChange={onSceneChange} />);
    const paste = new Event('paste', { bubbles: true, cancelable: true });
    Object.assign(paste, { clipboardData: { files: [], items: [], types: ['text/plain'], getData: (type: string) => (type === 'text/plain' ? '- [ ] Read @tomorrow 4pm' : '') } });
    // The last press was on something outside the page, such as the list of notes.
    const aside = document.body.appendChild(document.createElement('button'));
    aside.dispatchEvent(paste);
    aside.remove();
    const saved = JSON.stringify(onSceneChange.mock.lastCall![0].doc);
    expect(saved).toMatch(/@\d+ \w{3} 4pm/);
    expect(saved).not.toContain('@tomorrow');
  });

  it('shows, but cannot change, a note somebody shared', () => {
    const { container } = render(<NotesCanvas noteId="s" initialScene={sceneOf(note, slide)} onSceneChange={vi.fn()} isReadOnly />);
    expect(container.querySelectorAll('.ut-tile')).toHaveLength(2);
    expect((container.querySelector('.ut-dock') as HTMLElement).style.display).toBe('none');
    expect(container.querySelector('[data-tool="tidy"]')).toBeNull();
  });

  it('tells the app its tasks, and takes ticks back', () => {
    const onTasks = vi.fn();
    const onSceneChange = vi.fn();
    const props = { noteId: 't', initialScene: sceneOf(note), onSceneChange };
    const { rerender } = render(<NotesCanvas {...props} page={{ onTasks }} />);
    rerender(<NotesCanvas {...props} page={{ onTasks, tasksDone: new Map([['Report', true]]) }} />);
    expect(onTasks.mock.lastCall![0]).toEqual([expect.objectContaining({ title: 'Report', day: 1, month: 0, time: '15:00', done: true })]);
    expect(JSON.stringify(onSceneChange.mock.lastCall![0].doc)).toContain('class=\\"done\\">Report');
  });

  it('keeps what is being typed when the note is left', () => {
    const onSceneChange = vi.fn();
    const { container, unmount } = render(<NotesCanvas noteId="k" initialScene={sceneOf(note)} onSceneChange={onSceneChange} />);
    (container.querySelector('[data-new="text"]') as HTMLElement).click();
    const doc = container.querySelector('.ut-tile.sel .ut-doc')!;
    doc.innerHTML = '<div>Half a sentence</div>';
    unmount();
    expect(JSON.stringify(onSceneChange.mock.lastCall![0])).toContain('Half a sentence');
  });
});
