'use client';

import { useContext, useEffect, useLayoutEffect, useRef, type CSSProperties, type PointerEvent as Press } from 'react';
import { coast, hang, pace, play, SETTLE, SPRING, still } from '@undone/notes-board/feel';
import { swallowClick } from '@/src/client/feel/still';
import type { RoomPanelId } from '../types';
import { onPhone, PanelPlacesContext, toDock, type Spot } from './usePanels';

const EDGE = 8;
/** The margin the room keeps around its panels, and the gap between two of them. */
const LINE = 20;
/** Panels stand against each other, as tiles do; only the dock keeps its distance. */
const GAP = 0;
const ABOVE_DOCK = 14;
const NEAR = 14;

export interface Size { width: number; height: number }
export type Box = Pick<DOMRect, 'left' | 'top' | 'right' | 'bottom'>;

/** What the room covers of the window: the site's own bar stands beside it. */
export interface Room extends Size { left: number }

/** Never out of the room. */
export const inside = ({ x, y }: Spot, { width, height }: Size, room: Room): Spot => ({
  x: Math.max(room.left + EDGE, Math.min(room.left + room.width - width - EDGE, x)), y: Math.max(EDGE, Math.min(room.height - height - EDGE, y)),
});

/** What was carried under the name of the room or behind the dock comes out again. One that is too tall begins at the top. */
export const clear = (at: Spot, { height }: Size, top: number, bottom: number): Spot => ({ x: at.x, y: Math.max(top, Math.min(bottom - height, at.y)) });
const TOP = 72;

/** A panel let go close to a line falls into it: the room's margins, the top of the dock, and the sides of its neighbours. */
export function lineUp(at: Spot, { width, height }: Size, room: Room, others: readonly Box[], dockTop: number): Spot {
  const near = (from: number, lines: number[]) => lines.reduce<{ by: number; to: number }>((best, to) => (Math.abs(to - from) < best.by ? { by: Math.abs(to - from), to } : best), { by: NEAR, to: from }).to;
  const beside = others.filter(({ top, bottom }) => top < at.y + height + NEAR && bottom > at.y - NEAR);
  const above = others.filter(({ left, right }) => left < at.x + width + NEAR && right > at.x - NEAR);
  return inside({
    x: near(at.x, [room.left + LINE, room.left + room.width - LINE - width, ...above.flatMap(({ left, right }) => [left, right - width]), ...beside.flatMap(({ left, right }) => [right + GAP, left - GAP - width])]),
    y: near(at.y, [LINE, dockTop - ABOVE_DOCK - height, ...beside.flatMap(({ top, bottom }) => [top, bottom - height]), ...above.flatMap(({ top, bottom }) => [bottom + GAP, top - GAP - height])]),
  }, { width, height }, room);
}

/**
 * Something that stands in the room and can be moved with the mouse: it hangs from the pointer, keeps going when it is thrown, and stays where it stops.
 * Let go over the dock it goes back in there; a double click sends it home. On a phone panels do not float.
 */
export function useFloating<T extends HTMLElement>(id: RoomPanelId | undefined, onClose: () => void, open = true) {
  const ref = useRef<T>(null);
  const { spots, put, front, order, grab, grabbed, fresh } = useContext(PanelPlacesContext);
  const spot = id && spots[id];
  const stop = useRef<(() => void) | null>(null);
  const room = () => {
    const { left, width, height } = document.querySelector('[data-wall]')?.getBoundingClientRect() ?? { left: 0, width: innerWidth, height: innerHeight };
    return { left, width, height };
  };
  /** The clock may stand anywhere. */
  const visible = (at: Spot, el: HTMLElement) => (id === 'clock' ? at : clear(at, size(el), TOP, bar() - ABOVE_DOCK));
  const bar = () => (document.querySelector('[data-table]') ?? document.querySelector('[data-dock]'))?.getBoundingClientRect().top || innerHeight;
  const size = (el: HTMLElement) => ({ width: el.offsetWidth, height: el.offsetHeight });

  const begin = (from: Spot & { pointerId: number }, out = false) => {
    const el = ref.current;
    if (!el || !id) return;
    stop.current?.();
    const before = spot ?? null;
    const box = el.getBoundingClientRect();
    const grip = out ? { x: el.offsetWidth / 2, y: 22 } : { x: from.x - box.left, y: from.y - box.top };
    const dock = document.querySelector<HTMLElement>('[data-dock]');
    const swing = hang(1.8);
    const speed = pace();
    let pointer: Spot = { x: from.x, y: from.y };
    let at = { x: pointer.x - grip.x, y: pointer.y - grip.y };
    let [lifted, over, last, frame] = [false, false, pointer.x, 0];

    const write = () => { el.style.left = `${at.x}px`; el.style.top = `${at.y}px`; };
    const tick = () => {
      swing.push(pointer.x - last);
      last = pointer.x;
      el.style.rotate = `${swing.step().angle.toFixed(2)}deg`;
      frame = requestAnimationFrame(tick);
    };
    const lift = () => {
      lifted = true;
      el.setAttribute('data-held', '');
      document.documentElement.setAttribute('data-moving', '');
      el.style.transformOrigin = `${grip.x}px ${grip.y}px`;
      put(id, at);
      el.style.position = 'fixed';
      write();
      if (!still()) frame = requestAnimationFrame(tick);
    };
    const move = (event: PointerEvent) => {
      if (event.pointerId !== from.pointerId) return;
      if (!event.buttons) return up(event);
      pointer = { x: event.clientX, y: event.clientY };
      speed.add(pointer.x, pointer.y, event.timeStamp);
      if (!lifted) { if (Math.hypot(pointer.x - from.x, pointer.y - from.y) < 4) return; lift(); }
      at = inside({ x: pointer.x - grip.x, y: pointer.y - grip.y }, size(el), room());
      write();
      const box = dock?.getBoundingClientRect();
      const now = Boolean(box && pointer.y > box.top - 6 && pointer.x > box.left && pointer.x < box.right);
      if (now !== over) { over = now; el.toggleAttribute('data-away', over); dock?.toggleAttribute('data-takes', over); }
    };
    const letGo = () => {
      cancelAnimationFrame(frame);
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', back);
      window.removeEventListener('blur', back);
      window.removeEventListener('keydown', keys, true);
      document.documentElement.removeAttribute('data-moving');
      dock?.removeAttribute('data-takes');
      stop.current = null;
    };
    const settle = () => { el.removeAttribute('data-held'); el.removeAttribute('data-away'); el.style.transformOrigin = ''; };
    const straighten = () => { const angle = el.style.rotate; el.style.rotate = ''; if (angle) play(el, [{ rotate: angle }, { rotate: '0deg' }], 360, SPRING); };
    /** Back to where it was before. */
    function back() {
      letGo();
      straighten();
      settle();
      if (!lifted) return;
      put(id!, before);
      if (before) { at = before; write(); } else Object.assign(el!.style, { position: '', left: '', top: '' });
    }
    function up(event: PointerEvent) {
      if (event.pointerId !== from.pointerId) return;
      letGo();
      if (!lifted) return;
      swallowClick();
      straighten();
      if (over) {
        onClose();
        // It comes back out where it was before.
        setTimeout(() => {
          settle();
          put(id!, before);
          if (before) { at = before; write(); } else Object.assign(el!.style, { position: '', left: '', top: '' });
        }, still() ? 0 : 230);
        return;
      }
      const turn = { x: 1, y: 1 };
      const halt = coast(speed.now(event.timeStamp), (dx, dy) => {
        const next = { x: at.x + dx * turn.x, y: at.y + dy * turn.y };
        const kept = inside(next, size(el!), room());
        // The edge of the window gives a little of it back.
        if (kept.x !== next.x) turn.x *= -0.45;
        if (kept.y !== next.y) turn.y *= -0.45;
        at = kept;
        write();
      }, () => {
        stop.current = null;
        const others = [...document.querySelectorAll<HTMLElement>('[data-panel]:not([hidden])')].filter((one) => one !== el).map((one) => one.getBoundingClientRect());
        const to = visible(lineUp(at, size(el!), room(), others, bar()), el!);
        const [x, y] = [at.x - to.x, at.y - to.y];
        at = to;
        write();
        put(id!, to);
        if (x || y) play(el, [{ translate: `${x}px ${y}px` }, { translate: '0 0' }], 260, SPRING);
        settle();
      });
      if (el!.hasAttribute('data-held')) stop.current = () => { halt(); settle(); put(id!, at); stop.current = null; };
    }
    const keys = (event: KeyboardEvent) => { if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); swallowClick(); back(); } };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', back);
    window.addEventListener('blur', back);
    window.addEventListener('keydown', keys, true);
    stop.current = () => { letGo(); settle(); el.style.rotate = ''; };
    if (out) lift();
  };

  const latest = useRef(begin);
  useEffect(() => { latest.current = begin; });
  useEffect(() => {
    if (!grab || grab.id !== id) return;
    latest.current(grab, true);
    grabbed();
  }, [grab, id, grabbed]);
  useEffect(() => () => stop.current?.(), []);

  // It comes out of the dock.
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el || !open || !id || fresh !== id) return;
    if (onPhone()) { play(el, [{ translate: '0 60px', opacity: 0 }, { translate: '0 0', opacity: 1 }], 280, SETTLE); return; }
    const from = toDock(el, id);
    if (from) play(el, [from, { translate: '0 0', scale: '1', opacity: 1 }], 300, SETTLE);
  }, [open, id, fresh]);

  // A smaller window or a panel that grew: it comes back in.
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el || !spot) return;
    const keep = () => {
      if (el.hidden || el.hasAttribute('data-held') || onPhone()) return;
      const { x, y } = visible(inside(spot, size(el), room()), el);
      el.style.left = `${x}px`;
      el.style.top = `${y}px`;
    };
    keep();
    window.addEventListener('resize', keep);
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(keep);
    observer?.observe(el);
    return () => { window.removeEventListener('resize', keep); observer?.disconnect(); };
  // eslint-disable-next-line react-hooks/exhaustive-deps -- it only measures
  }, [spot]);

  return {
    ref,
    style: { zIndex: id ? 2 + Math.max(0, order(id)) : undefined, ...(spot && { position: 'fixed', left: spot.x, top: spot.y }) } as CSSProperties,
    onFront: () => { if (id) front(id); },
    onPointerDown: (event: Press<HTMLElement>) => {
      if (event.button || (event.target as HTMLElement).closest('button, a, input') || onPhone()) return;
      begin({ x: event.clientX, y: event.clientY, pointerId: event.pointerId });
    },
    onDoubleClick: (event: React.MouseEvent) => { if (id && spot && !(event.target as HTMLElement).closest('button')) put(id, null); },
  };
}
