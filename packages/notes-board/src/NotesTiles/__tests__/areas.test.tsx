// @vitest-environment jsdom
import React from 'react';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render } from '@testing-library/react';
import { emptyDoc } from '@undone/canvas/core';
import { NotesCanvas } from '../../NotesCanvas/NotesCanvas';
import { canvasDocToScene, sceneToCanvasDoc } from '../../NotesCanvas/sceneBridge';
import type { CanvasSceneData } from '../../types';
import { cornersOf, holds, isFlat, lineUp, moveSide, setCorners, type Corner } from '../areas';
import { readTile, writeTile, type Tile } from '../tile';

const area = (more: Partial<Tile> = {}): Tile => ({ id: 'z', k: 'area', title: 'Leaf', x: 0, y: 0, w: 400, h: 400, hue: 2, tone: 1, p: null, at: 1, ...more });
const note = (id: string, x: number, y: number, more: Partial<Tile> = {}): Tile => ({ id, k: 'text', html: `<div>${id}</div>`, x, y, w: 300, hue: 1, tone: 1, p: null, at: 2, ...more });
const square: Corner[] = [[0, 0], [100, 0], [100, 100], [0, 100]];

describe('the shape of an area', () => {
  it('takes any corners, and is a plain rectangle again when it looks like one', () => {
    const one = area();
    expect(setCorners(one, [[0, 0], [200, -100], [400, 0], [400, 400], [0, 400]])).toBe(true);
    expect([one.x, one.y, one.w, one.h, one.pts?.length]).toEqual([0, -100, 400, 500, 5]);
    expect(cornersOf(one)[1]).toEqual([200, -100]);
    setCorners(one, [[0, 0], [400, 0], [400, 400], [0, 400]]);
    expect(one.pts).toBeUndefined();
    expect(setCorners(one, square)).toBe(false); // Too small to use.
    expect(one.w).toBe(400);
  });
  it('knows what is inside it, also where it bends in', () => {
    const bent: Corner[] = [[0, 0], [100, 0], [100, 100], [50, 20], [0, 100]];
    expect(holds(bent, [10, 20])).toBe(true);
    expect(holds(bent, [50, 60])).toBe(false);
  });
  it('drops a flat corner, lines up a nearly straight one, and moves a side only where it faces', () => {
    expect(isFlat([[0, 0], [50, 3], [100, 0], [100, 100], [0, 100]], 1, 6)).toBe(true);
    expect(isFlat([[0, 0], [50, 30], [100, 0], [100, 100], [0, 100]], 1, 6)).toBe(false);
    expect(lineUp([104, 40], square, 8)).toEqual([100, 40]);
    expect(moveSide(square, 1, [16, 50]).map(([x]) => x)).toEqual([0, 116, 116, 0]);
  });
  it('keeps its look when it is stored, and throws away what makes no sense', () => {
    const look: Partial<Tile> = { shade: 'lines', edge: 'dash', sharp: true, col: '#12ab9f', pts: [[0, 0], [1, 0.2], [0.5, 1]] };
    expect(readTile(writeTile(area(look), { w: 400, h: 400 }))).toMatchObject(look);
    const bad = readTile(writeTile(area({ shade: 'url(x)' as never, col: 'red"/>', pts: [[0, 0], [9, 1]] as never }), { w: 400, h: 400 }))!;
    expect([bad.shade, bad.col, bad.pts]).toEqual([undefined, undefined, undefined]);
  });
});

describe('areas on a page', () => {
  beforeAll(() => {
    vi.stubGlobal('ResizeObserver', class { observe() {} disconnect() {} });
    vi.stubGlobal('matchMedia', () => ({ matches: true }));
    vi.stubGlobal('PointerEvent', MouseEvent);
    document.execCommand = vi.fn(() => false);
  });
  beforeEach(() => {
    Object.entries({ offsetWidth: 300, offsetHeight: 100, clientWidth: 1200, clientHeight: 800 }).forEach(([key, value]) => vi.spyOn(HTMLElement.prototype, key as 'offsetHeight', 'get').mockReturnValue(value));
    Element.prototype.scrollIntoView = vi.fn();
  });
  afterEach(() => { cleanup(); vi.restoreAllMocks(); document.execCommand = vi.fn(() => false); });

  const open = (...tiles: Tile[]) => {
    const doc = emptyDoc();
    for (const tile of tiles) (doc.objects as Record<string, unknown>)[tile.id] = writeTile(tile, { w: tile.w, h: tile.h ?? 100 });
    let scene: CanvasSceneData = canvasDocToScene(doc);
    const { container } = render(<NotesCanvas noteId={`a${Math.random()}`} initialScene={scene} onSceneChange={(next) => { scene = next; }} />);
    const el = (q: string) => container.querySelector(q) as HTMLElement;
    const mouse = (type: string, x: number, y: number, on: Element | Window, more: MouseEventInit = {}) => {
      const [, vx, vy, z] = /translate\((.+)px,\s*(.+)px\) scale\((.+)\)/.exec(el('.ut-world').style.transform)!.map(Number);
      const event = new MouseEvent(type, { bubbles: true, cancelable: true, clientX: vx + x * z, clientY: vy + y * z, ...more });
      Object.defineProperty(event, 'pointerId', { value: 1 });
      on.dispatchEvent(event);
    };
    const drag = (on: Element, from: Corner, to: Corner, more?: MouseEventInit) => {
      mouse('pointerdown', ...from, on, more);
      mouse('pointermove', (from[0] + to[0]) / 2, (from[1] + to[1]) / 2, window, more);
      mouse('pointermove', ...to, window, more);
      mouse('pointerup', ...to, window, more);
    };
    const key = (name: string, more: KeyboardEventInit = {}) => el('.ut').dispatchEvent(new KeyboardEvent('keydown', { key: name, bubbles: true, cancelable: true, ...more }));
    const tiles_ = () => Object.fromEntries(Object.values(sceneToCanvasDoc(scene).objects).flatMap((o) => { const t = readTile(o); return t ? [[t.id, t]] : []; })) as Record<string, Tile>;
    return { container, el, mouse, drag, key, tiles: tiles_ };
  };

  it('is drawn around notes and named', () => {
    const page = open(note('in', 40, 40), note('out', 800, 40));
    page.el('[data-new="area"]').click();
    page.drag(page.el('.ut-stage'), [0, 0], [400, 240]);
    const made = () => Object.values(page.tiles()).find((i) => i.k === 'area')!;
    expect(made()).toMatchObject({ x: 0, y: 0, w: 400, h: 240 });
    page.key('Enter');
    const input = page.el('.ut-tab input') as HTMLInputElement;
    input.value = 'Plants';
    input.blur();
    expect(made().title).toBe('Plants');
  });
  it('takes its notes along by its name, leaves the others, and goes back with Esc', () => {
    const page = open(area(), note('in', 40, 40), note('joined', 0, 0, { p: { id: 'in', s: 'b', o: 0 } }), note('stuck', 40, 260, { lock: true }), note('out', 800, 40));
    page.drag(page.el('.ut-tab'), [20, -10], [100, 70]);
    const now = page.tiles();
    expect([now.z.x, now.in.x, now.joined.x, now.stuck.x, now.out.x]).toEqual([80, 120, 120, 40, 800]);
    page.mouse('pointerdown', 100, 70, page.el('.ut-tab'));
    page.mouse('pointermove', 300, 300, window);
    page.key('Escape');
    page.mouse('pointerup', 300, 300, window);
    expect(page.tiles().in.x).toBe(120);
  });
  it('is chosen by a press, while a drag over it still moves the page', () => {
    const page = open(area(), note('in', 40, 40));
    const fill = page.el('.ut-area .fill');
    page.drag(fill, [380, 380], [300, 300]);
    expect(page.tiles().z.x).toBe(0);
    expect(page.el('.ut-area.on')).toBeNull();
    page.mouse('pointerdown', 380, 380, fill);
    page.mouse('pointerup', 380, 380, window);
    expect(page.el('.ut-area.on')).not.toBeNull();
    page.drag(page.el('[data-side="1"]'), [400, 200], [440, 260]);
    expect([page.tiles().z.w, page.tiles().z.h]).toEqual([440, 400]);
  });
  it('gets a corner from the dot between two, and loses it with Delete', () => {
    const page = open(area());
    page.mouse('pointerdown', 380, 380, page.el('.ut-area .fill'));
    page.mouse('pointerup', 380, 380, window);
    page.drag(page.el('[data-mid="0"]'), [200, 0], [200, -120]);
    expect(page.tiles().z).toMatchObject({ y: -120, h: 520 });
    expect(page.tiles().z.pts).toHaveLength(5);
    page.el('[data-corner="1"]').dispatchEvent(new KeyboardEvent('keydown', { key: 'Delete', bubbles: true, cancelable: true }));
    expect(page.tiles().z).toMatchObject({ y: 0, h: 400 });
    expect(page.tiles().z.pts).toBeUndefined();
  });
  it('is coloured and shaded, and removed without its notes', () => {
    const page = open(area(), note('in', 40, 40));
    page.mouse('pointerdown', 380, 380, page.el('.ut-area .fill'));
    page.mouse('pointerup', 380, 380, window);
    page.el('.ut-bar [data-act="look"]').click();
    page.el('[data-ar-shade="dots"]').click();
    page.el('[data-ar-hue="4"][data-ar-tone="0"]').click();
    expect(page.tiles().z).toMatchObject({ shade: 'dots', hue: 4, tone: 0 });
    expect(page.el('.ut-area pattern')).not.toBeNull();
    page.key('Delete');
    expect(Object.keys(page.tiles())).toEqual(['in']);
    page.key('z', { ctrlKey: true });
    expect(Object.keys(page.tiles()).sort()).toEqual(['in', 'z']);
  });
});
