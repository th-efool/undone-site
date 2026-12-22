'use client';

import { useCallback, useEffect, useRef } from 'react';
import type React from 'react';

type Axis = 'x' | 'y';

interface MomentGestureOptions {
  onNext: () => void;
  onPrev: () => void;
  /** Called while dragging with the distance along the locked axis, then with null on release. */
  onDrag?: (drag: { axis: Axis; distance: number } | null) => void;
  onTap?: (event: { x: number; target: Element }) => void;
  onDoubleTap?: (event: { x: number; target: Element }) => void;
  /** Readings scroll vertically, so only the horizontal axis moves between moments there. */
  horizontalOnly?: boolean;
}

/** Anything with its own touch behaviour keeps it: controls, the scrubber, menus and sheets. */
const OWN_GESTURE = 'button, a, input, summary, [role="slider"], [role="menu"], [role="dialog"], [data-no-swipe]';
const LOCK_PX = 10;
const SWIPE_PX = 60;
const FLING_PX_PER_MS = 0.5;
const DOUBLE_TAP_MS = 260;

/** Touch navigation of the mobile player: swipe up/left for the next moment, down/right for the previous. */
export function useMomentGestures(options: MomentGestureOptions) {
  const latest = useRef(options);
  useEffect(() => { latest.current = options; });
  const press = useRef<{ id: number; x: number; y: number; at: number; axis: Axis | null } | null>(null);
  const lastTap = useRef({ at: 0, x: 0 });
  const tapTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => () => { if (tapTimer.current) clearTimeout(tapTimer.current); }, []);

  const cancel = useCallback(() => {
    if (press.current?.axis) latest.current.onDrag?.(null);
    press.current = null;
  }, []);

  const onPointerDown = useCallback((e: React.PointerEvent) => {
    // A second finger means pinch zoom, not a swipe.
    if (press.current && press.current.id !== e.pointerId) { cancel(); return; }
    if (e.button !== 0 || (e.target as Element).closest(OWN_GESTURE)) return;
    press.current = { id: e.pointerId, x: e.clientX, y: e.clientY, at: performance.now(), axis: null };
  }, [cancel]);

  const onPointerMove = useCallback((e: React.PointerEvent) => {
    const start = press.current;
    if (!start || start.id !== e.pointerId) return;
    const dx = e.clientX - start.x;
    const dy = e.clientY - start.y;
    if (!start.axis) {
      if (Math.max(Math.abs(dx), Math.abs(dy)) < LOCK_PX) return;
      start.axis = Math.abs(dx) > Math.abs(dy) ? 'x' : 'y';
      if (start.axis === 'y' && latest.current.horizontalOnly) { press.current = null; return; }
      try { e.currentTarget.setPointerCapture?.(e.pointerId); } catch { /* pointer already released */ }
    }
    latest.current.onDrag?.({ axis: start.axis, distance: start.axis === 'x' ? dx : dy });
  }, []);

  const onPointerUp = useCallback((e: React.PointerEvent) => {
    const start = press.current;
    if (!start || start.id !== e.pointerId) return;
    const { axis } = start;
    cancel();

    if (axis) {
      const distance = axis === 'x' ? e.clientX - start.x : e.clientY - start.y;
      const speed = Math.abs(distance) / Math.max(1, performance.now() - start.at);
      if (Math.abs(distance) < SWIPE_PX && !(speed > FLING_PX_PER_MS && Math.abs(distance) > 30)) return;
      if (distance < 0) latest.current.onNext();
      else latest.current.onPrev();
      return;
    }

    const tap = { x: e.clientX, target: e.target as Element };
    const now = performance.now();
    if (tapTimer.current) clearTimeout(tapTimer.current);
    if (now - lastTap.current.at < DOUBLE_TAP_MS && Math.abs(tap.x - lastTap.current.x) < 60) {
      lastTap.current = { at: 0, x: 0 };
      latest.current.onDoubleTap?.(tap);
      return;
    }
    lastTap.current = { at: now, x: tap.x };
    tapTimer.current = setTimeout(() => latest.current.onTap?.(tap), DOUBLE_TAP_MS);
  }, [cancel]);

  return { onPointerDown, onPointerMove, onPointerUp, onPointerCancel: cancel };
}
