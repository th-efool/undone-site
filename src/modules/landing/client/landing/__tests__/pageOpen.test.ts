// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { OPENING, whenOpen } from '../pageOpen';

const run = () => new Function(OPENING)();
const isOpen = () => Boolean(document.documentElement.dataset.pageOpen);
let finish: () => void;

beforeEach(() => {
  vi.useFakeTimers();
  window.scrollTo = vi.fn() as never;
  document.body.innerHTML = '<div id="hero"><img alt=""></div>';
  const hero = document.getElementById('hero')!;
  Object.defineProperty(hero, 'offsetHeight', { value: 800 });
  const picture = hero.querySelector('img')!;
  picture.getBoundingClientRect = () => ({ width: 100, top: 0, bottom: 100, left: 0, right: 100 }) as DOMRect;
  picture.decode = () => new Promise<void>((resolve) => { finish = resolve; });
  Object.defineProperty(document, 'fonts', { value: { ready: Promise.resolve() }, configurable: true });
});
afterEach(() => { vi.useRealTimers(); delete document.documentElement.dataset.pageOpen; delete document.documentElement.dataset.pageHeld; delete (window as { __opening?: boolean }).__opening; });

it('opens only when the pictures of section 1 are there', async () => {
  const then = vi.fn();
  whenOpen(then);
  run();
  await vi.advanceTimersByTimeAsync(3000);
  expect(isOpen()).toBe(false);
  finish();
  // The ring glides shut first, and never takes long over it.
  await vi.advanceTimersByTimeAsync(0);
  expect(isOpen()).toBe(false);
  await vi.advanceTimersByTimeAsync(1200);
  expect(isOpen()).toBe(true);
  expect(then).toHaveBeenCalledOnce();
});

it('holds the page still at its top until she has fallen through', async () => {
  const isHeld = () => 'pageHeld' in document.documentElement.dataset;
  run();
  expect(isHeld()).toBe(true);
  expect(window.scrollTo).toHaveBeenCalledWith(0, 0);
  finish();
  await vi.advanceTimersByTimeAsync(1200);
  expect([isOpen(), isHeld()]).toEqual([true, true]);
  expect(window.scrollTo).toHaveBeenCalledTimes(2);
  await vi.advanceTimersByTimeAsync(1400);
  expect(isHeld()).toBe(false);
});

it('never waits longer than ten seconds', async () => {
  run();
  await vi.advanceTimersByTimeAsync(10_000);
  expect(isOpen()).toBe(true);
});
