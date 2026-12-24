// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { OPENING, whenOpen } from '../pageOpen';

const run = () => new Function(OPENING)();
const isOpen = () => Boolean(document.documentElement.dataset.pageOpen);
const isHeld = () => 'pageHeld' in document.documentElement.dataset;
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
  await vi.advanceTimersByTimeAsync(0);
  expect(isOpen()).toBe(true);
  expect(then).toHaveBeenCalledOnce();
});

it('holds the page still at its top until it has opened', async () => {
  run();
  expect(isHeld()).toBe(true);
  expect(window.scrollTo).toHaveBeenCalledWith(0, 0);
  finish();
  await vi.advanceTimersByTimeAsync(0);
  expect([isOpen(), isHeld()]).toEqual([true, true]);
  expect(window.scrollTo).toHaveBeenCalledTimes(2);
  await vi.advanceTimersByTimeAsync(400);
  expect(isHeld()).toBe(false);
});

it('never waits longer than ten seconds', async () => {
  run();
  await vi.advanceTimersByTimeAsync(10_000);
  expect(isOpen()).toBe(true);
});

describe('the fall', () => {
  type Step = { opacity?: number; transform?: string };
  let moves: Record<string, Step[][]>;
  const scaleOf = (step: Step) => Number(/scale\(([^)]+)\)/.exec(step.transform!)![1]);
  /** The round pictures are laid out at half the size of the screen’s diagonal: at 2 they cover it. */
  const FULL = 2;
  const last = (part: string) => moves[part].at(-1)!;
  const deeper = (decode: () => Promise<void>) => document.querySelectorAll<HTMLImageElement>('[data-deep]').forEach((img) => { img.decode = decode; });

  beforeEach(() => {
    moves = {};
    localStorage.clear();
    window.matchMedia = (() => ({ matches: false })) as never;
    const pictures = [1, 2, 3].map((n) => `<div data-part="${n}"><img alt="" data-deep></div>`).join('');
    document.body.insertAdjacentHTML('beforeend', `<div data-curtain><i data-part="sky"></i><i data-part="0"><img alt=""></i>${pictures}<i data-part="dark"></i></div>`);
    const curtain = document.querySelector<HTMLElement>('[data-curtain]')!;
    curtain.animate = vi.fn() as never;
    Object.defineProperties(curtain, { offsetWidth: { value: 1440 }, offsetHeight: { value: 900 } });
    curtain.querySelectorAll<HTMLElement>('[data-part]').forEach((el) => {
      const mine: Step[][] = (moves[el.dataset.part!] = []);
      el.animate = ((steps: Step[]) => mine.push(steps)) as never;
    });
  });

  it('never shows a gap: a picture goes only when the next one covers the screen', async () => {
    deeper(() => Promise.resolve());
    run();
    finish();
    await vi.advanceTimersByTimeAsync(500);
    expect(isOpen()).toBe(false);
    await vi.advanceTimersByTimeAsync(2000);
    expect(isOpen()).toBe(false);
    await vi.advanceTimersByTimeAsync(2200);
    expect([isOpen(), isHeld()]).toEqual([true, false]);
    last('0').forEach((_, at) => {
      const covering = ['1', '2', '3'].some((part) => last(part)[at].opacity === 1 && scaleOf(last(part)[at]) >= FULL);
      if (last('0')[at].opacity === 0) expect(covering).toBe(true);
      if (last('sky')[at].opacity === 0) expect([last('3')[at].opacity, scaleOf(last('3')[at]) >= FULL]).toEqual([1, true]);
      if (at) expect(scaleOf(last('0')[at])).toBeGreaterThanOrEqual(scaleOf(last('0')[at - 1]));
    });
    // At the end the hole of the eclipse is wider than the screen, with nothing dark left behind it.
    expect(scaleOf(last('3').at(-1)!) * 0.284).toBeGreaterThan(FULL);
    expect(last('dark').at(-1)!.opacity).toBe(0);
  });

  describe('coming back', () => {
    const fromDevice = (saved: boolean) => { performance.getEntriesByName = (() => [{ transferSize: saved ? 0 : 42_300, encodedBodySize: 42_000 }]) as never; };
    beforeEach(() => { localStorage.setItem('undone_fell', '1'); deeper(() => Promise.resolve()); });

    it('is there at once when the page is already on the device', async () => {
      fromDevice(true);
      run();
      finish();
      await vi.advanceTimersByTimeAsync(0);
      expect([isOpen(), isHeld()]).toEqual([true, false]);
      expect(document.querySelector<HTMLElement>('[data-curtain]')!.style.display).toBe('none');
    });

    it('fades as soon as the page is ready when the device is slow', async () => {
      fromDevice(true);
      run();
      await vi.advanceTimersByTimeAsync(2000);
      expect(isOpen()).toBe(false);
      finish();
      await vi.advanceTimersByTimeAsync(300);
      expect([isOpen(), isHeld()]).toEqual([true, false]);
    });

    it('falls all the way when it had to be downloaded again', async () => {
      fromDevice(false);
      run();
      finish();
      await vi.advanceTimersByTimeAsync(2500);
      expect(isOpen()).toBe(false);
      await vi.advanceTimersByTimeAsync(2200);
      expect([isOpen(), isHeld()]).toEqual([true, false]);
    });
  });

  it('opens without the deeper pictures if they are slow', async () => {
    deeper(() => new Promise(() => {}));
    run();
    finish();
    await vi.advanceTimersByTimeAsync(7100);
    expect([isOpen(), isHeld()]).toEqual([true, false]);
  });
});
