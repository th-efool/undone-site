'use client';

import React, { useState, type ReactNode } from 'react';
import { buzz, swallowClick } from '@/src/client/feel/still';
import styles from './TimerWidget.module.css';

const RING = 2 * Math.PI * 70;
const TURN = 60;

/** Minutes on a kitchen timer: once round is an hour. It never jumps from the end to the beginning. */
export function dialed(x: number, y: number, was: number, max: number): number {
  const minutes = Math.round((((Math.atan2(x, -y) / (2 * Math.PI)) + 1) % 1) * TURN) || TURN;
  const most = Math.min(TURN, max);
  if (was >= most * 0.75 && minutes < most * 0.25) return most;
  if (was <= most * 0.25 && minutes > most * 0.75) return 1;
  return Math.max(1, Math.min(most, minutes));
}

export interface TimerRingProps {
  phase: string;
  status: string;
  /** How much of the round is left, 0 to 1. */
  left: number;
  minutes: number;
  /** The most minutes this kind of round can have. */
  max: number;
  /** Only while it has not started. */
  onMinutes?: (minutes: number) => void;
  children: (minutes: number | null) => ReactNode;
}

/** The round. Before it starts, its end can be turned like the dial of a kitchen timer. */
export function TimerRing({ phase, status, left, minutes, max, onMinutes, children }: TimerRingProps) {
  const [turned, setTurned] = useState<number | null>(null);
  const shown = turned ?? minutes;
  const part = onMinutes ? Math.min(1, shown / TURN) : left;

  const start = (event: React.PointerEvent<HTMLElement>) => {
    if (!onMinutes || event.button) return;
    const ring = event.currentTarget.closest<HTMLElement>('[data-ring]')!;
    const box = ring.getBoundingClientRect();
    const [cx, cy] = [box.left + box.width / 2, box.top + box.height / 2];
    // The middle is only for reading.
    if (Math.hypot(event.clientX - cx, event.clientY - cy) < box.width * 0.36) return;
    event.preventDefault();
    const { pointerId } = event;
    let now = minutes;
    const move = (next: PointerEvent | React.PointerEvent) => {
      if (next.pointerId !== pointerId) return;
      const to = dialed(next.clientX - cx, next.clientY - cy, now, max);
      if (to !== now && to % 5 === 0) buzz(4);
      now = to;
      setTurned(to);
    };
    const end = (next: PointerEvent) => {
      if (next.pointerId !== pointerId) return;
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', end);
      window.removeEventListener('pointercancel', end);
      window.removeEventListener('keydown', keys, true);
      swallowClick();
      setTurned(null);
      if (next.type === 'pointerup' && now !== minutes) onMinutes(now);
    };
    const keys = (key: KeyboardEvent) => { if (key.key === 'Escape') { key.stopPropagation(); end(new PointerEvent('pointercancel', { pointerId })); } };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', end);
    window.addEventListener('pointercancel', end);
    window.addEventListener('keydown', keys, true);
    if (event.pointerType === 'mouse') move(event);
  };
  const step = (event: React.KeyboardEvent) => {
    const by = { ArrowUp: 1, ArrowRight: 1, ArrowDown: -1, ArrowLeft: -1, PageUp: 5, PageDown: -5 }[event.key];
    if (!by) return;
    event.preventDefault();
    onMinutes?.(Math.max(1, Math.min(max, minutes + by)));
  };

  return (
    <div className={styles.ring} data-ring data-phase={phase} data-status={status} data-dial={onMinutes ? true : undefined} data-turning={turned !== null || undefined} onPointerDown={(event) => { if (event.pointerType === 'mouse') start(event); }}>
      <svg viewBox="0 0 156 156" aria-hidden="true">
        <circle cx="78" cy="78" r="70" />
        <circle cx="78" cy="78" r="70" strokeDasharray={RING} strokeDashoffset={RING * (1 - part)} />
        {onMinutes && Array.from({ length: 12 }, (_, at) => <path key={at} d="M78 17v5" transform={`rotate(${at * 30} 78 78)`} />)}
      </svg>
      {onMinutes && (
        <button
          type="button" role="slider" className={styles.knob} style={{ rotate: `${part * 360}deg` }} aria-label="Minutes of the round" title="Turn it to set the minutes"
          aria-valuemin={1} aria-valuemax={max} aria-valuenow={shown} aria-valuetext={`${shown} minutes`} onKeyDown={step} onPointerDown={(event) => { if (event.pointerType !== 'mouse') start(event); }}
        />
      )}
      {children(turned)}
    </div>
  );
}
