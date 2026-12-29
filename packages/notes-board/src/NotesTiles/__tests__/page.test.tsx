// @vitest-environment jsdom
import React from 'react';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { cleanup, render } from '@testing-library/react';
import { NotesCanvas } from '../../NotesCanvas/NotesCanvas';
import { canvasDocToScene, sceneToCanvasDoc } from '../../NotesCanvas/sceneBridge';
import { emptyDoc } from '@undone/canvas/core';
import type { CanvasSceneData } from '../../types';
import { readTile, writeTile, type Tile } from '../tile';

beforeAll(() => {
  vi.stubGlobal('ResizeObserver', class { observe() {} disconnect() {} });
  vi.stubGlobal('matchMedia', () => ({ matches: true }));
  document.execCommand = vi.fn(() => false);
  Element.prototype.scrollIntoView = vi.fn();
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

  it('cuts a seam with the scissors, and adds a joined note by an edge', () => {
    const sizes = { offsetWidth: 300, offsetHeight: 100, clientWidth: 1200, clientHeight: 800 };
    const spies = Object.entries(sizes).map(([key, value]) => vi.spyOn(HTMLElement.prototype, key as 'offsetHeight', 'get').mockReturnValue(value));
    const { container } = render(<NotesCanvas noteId="gestures" initialScene={sceneOf(note, slide)} onSceneChange={vi.fn()} />);
    const el = (name: string) => container.querySelector(`[data-el="${name}"]`) as HTMLElement;
    const stage = container.querySelector('.ut-stage') as HTMLElement;
    const [, vx, vy, z] = /translate\((.+)px,\s*(.+)px\) scale\((.+)\)/.exec(el('world').style.transform)!.map(Number);
    const mouse = (type: string, x: number, y: number) => {
      const event = new MouseEvent(type, { bubbles: true, clientX: vx + x * z, clientY: vy + y * z });
      Object.defineProperty(event, 'pointerId', { value: 1 });
      (type === 'pointerup' ? window : stage).dispatchEvent(event);
    };
    mouse('pointermove', 300, 50);
    expect(el('cut').style.display).toBe('flex');
    el('cut').click();
    expect(el('toast').textContent).toContain('Separated');
    expect(el('cut').style.display).toBe('none');

    mouse('pointermove', 100, 900);
    expect(el('add').style.display).not.toBe('flex');
    mouse('pointermove', -10, 50);
    expect(el('add').style.display).toBe('flex');
    mouse('pointerdown', -10, 50);
    mouse('pointerup', -10, 50);
    expect(container.querySelectorAll('.ut-tile')).toHaveLength(3);
    spies.forEach((spy) => spy.mockRestore());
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
    document.body.dispatchEvent(paste);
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
