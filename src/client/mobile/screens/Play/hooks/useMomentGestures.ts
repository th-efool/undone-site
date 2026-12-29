'use client';

import { useCallback, useEffect, useRef } from 'react';
import type React from 'react';
import { pace } from '@undone/notes-board/feel';
import { spot, useTurned } from '../utils/frame';

export type Axis = 'x' | 'y';
export interface Tap { x: number; target: Element }

interface MomentGestureOptions {
  /** Let go after a drag that was far or fast enough. `speed` is in px per ms, along the axis. */
  onThrow: (way: 1 | -1, axis: Axis, speed: number) => void;
  /** Called while dragging with the distance along the locked axis, then with null when it stays. */
  onDrag?: (drag: { axis: Axis; distance: number } | null) => void;
  onTap?: (tap: Tap) => void;
  onDoubleTap?: (tap: Tap) => void;
  /** The finger rests on the screen, then leaves. */
  onHold?: (on: boolean) => void;
  /** Readings scroll vertically, so only the horizontal axis moves between moments there. */
  horizontalOnly?: boolean;
}

/** Anything with its own touch behaviour keeps it: controls, the scrubber, menus and panels. */
const OWN_GESTURE = 'button, a, input, summary, [role="slider"], [role="menu"], [role="dialog"], [data-no-swipe]';
const LOCK_PX = 10;
const SWIPE_PX = 60;
const FLING_PX_PER_MS = 0.5;
const DOUBLE_TAP_MS = 260;
const HOLD_MS = 420;

/** Touch on the phone player: throw up or left for the next moment, down or right for the previous one. */
export function useMomentGestures(options: MomentGestureOptions) {
  const turned = useTurned();
  const latest = useRef(options);
  useEffect(() => { latest.current = options; });
  const press = useRef<{ id: number; x: number; y: number; at: number; axis: Axis | null; held: boolean; pace: ReturnType<typeof pace> } | null>(null);
  const lastTap = useRef({ at: 0, x: 0, many: false });
  const tapTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const holdTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const cancel = useCallback(() => {
    if (holdTimer.current) clearTimeout(holdTimer.current);
    const was = press.current;
    press.current = null;
    if (was?.held) latest.current.onHold?.(false);
    if (was?.axis) latest.current.onDrag?.(null);
  }, []);
  useEffect(() => () => { if (tapTimer.current) clearTimeout(tapTimer.current); cancel(); }, [cancel]);

  const onPointerDown = useCallback((e: React.PointerEvent) => {
    // A second finger means pinch zoom, not a swipe.
    if (press.current && press.current.id !== e.pointerId) { cancel(); return; }
    if (e.button !== 0 || (e.target as Element).closest(OWN_GESTURE)) return;
    const { x, y } = spot(turned, e);
    press.current = { id: e.pointerId, x, y, at: performance.now(), axis: null, held: false, pace: pace() };
    press.current.pace.add(x, y);
    if (!latest.current.onHold) return;
    holdTimer.current = setTimeout(() => {
      if (!press.current || press.current.axis) return;
      press.current.held = true;
      latest.current.onHold?.(true);
    }, HOLD_MS);
  }, [cancel, turned]);

  const onPointerMove = useCallback((e: React.PointerEvent) => {
    const start = press.current;
    if (!start || start.id !== e.pointerId || start.held) return;
    const { x, y } = spot(turned, e);
    const [dx, dy] = [x - start.x, y - start.y];
    start.pace.add(x, y);
    if (!start.axis) {
      if (Math.max(Math.abs(dx), Math.abs(dy)) < LOCK_PX) return;
      if (holdTimer.current) clearTimeout(holdTimer.current);
      start.axis = Math.abs(dx) > Math.abs(dy) ? 'x' : 'y';
      if (start.axis === 'y' && latest.current.horizontalOnly) { press.current = null; return; }
      try { e.currentTarget.setPointerCapture?.(e.pointerId); } catch { /* pointer already released */ }
    }
    latest.current.onDrag?.({ axis: start.axis, distance: start.axis === 'x' ? dx : dy });
  }, [turned]);

  const onPointerUp = useCallback((e: React.PointerEvent) => {
    const start = press.current;
    if (!start || start.id !== e.pointerId) return;
    const { x, y } = spot(turned, e);
    const { axis, held } = start;
    if (axis) {
      const distance = axis === 'x' ? x - start.x : y - start.y;
      const speed = start.pace.now()[axis === 'x' ? 0 : 1];
      const thrown = Math.abs(distance) > 30 && Math.abs(speed) > FLING_PX_PER_MS && Math.sign(speed) === Math.sign(distance);
      // Pushed back at the end: it was not meant.
      const kept = Math.abs(distance) >= SWIPE_PX && !(Math.abs(speed) > FLING_PX_PER_MS && Math.sign(speed) !== Math.sign(distance));
      if (!thrown && !kept) { cancel(); return; }
      if (holdTimer.current) clearTimeout(holdTimer.current);
      press.current = null;
      latest.current.onThrow(distance < 0 ? 1 : -1, axis, Math.abs(speed));
      return;
    }
    cancel();
    if (held) return;

    const tap = { x, target: e.target as Element };
    const now = performance.now();
    if (tapTimer.current) clearTimeout(tapTimer.current);
    // After a double tap every further tap at that side counts again.
    if (now - lastTap.current.at < (lastTap.current.many ? 500 : DOUBLE_TAP_MS) && Math.abs(x - lastTap.current.x) < 60) {
      lastTap.current = { at: now, x, many: true };
      latest.current.onDoubleTap?.(tap);
      return;
    }
    lastTap.current = { at: now, x, many: false };
    tapTimer.current = setTimeout(() => latest.current.onTap?.(tap), DOUBLE_TAP_MS);
  }, [cancel, turned]);

  return { onPointerDown, onPointerMove, onPointerUp, onPointerCancel: cancel };
}
