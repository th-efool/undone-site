'use client';

import React, { useRef, useState } from 'react';
import { triggerHaptic } from '@/src/client/utils/haptics';
import { across, spot, useTurned } from '../utils/frame';
import { clock } from '../utils/time';
import styles from './TimelineScrubber.module.css';

export interface TimelineScrubberProps {
  /** 0 to 100 */
  progress: number;
  totalSeconds: number;
  disabled?: boolean;
  onSeek: (percent: number) => void;
  onSkip: (seconds: number) => void;
}

const clamp = (percent: number) => Math.min(100, Math.max(0, percent));

/** Draggable timeline. Seeks once, on release, and previews the time under the thumb while dragging. */
export const TimelineScrubber = React.memo(function TimelineScrubber({
  progress, totalSeconds, disabled = false, onSeek, onSkip,
}: TimelineScrubberProps) {
  const turned = useTurned();
  const trackRef = useRef<HTMLDivElement>(null);
  const [drag, setDrag] = useState<number | null>(null);
  const percent = clamp(drag ?? progress);
  const time = clock((percent / 100) * totalSeconds);

  const percentAt = (event: React.PointerEvent) => {
    const { left, width } = across(turned, trackRef.current!);
    return width ? clamp(((spot(turned, event).x - left) / width) * 100) : 0;
  };

  const onKeyDown = (e: React.KeyboardEvent) => {
    const actions: Record<string, () => void> = {
      ArrowRight: () => onSkip(10),
      ArrowUp: () => onSkip(10),
      ArrowLeft: () => onSkip(-10),
      ArrowDown: () => onSkip(-10),
      PageUp: () => onSeek(clamp(progress + 10)),
      PageDown: () => onSeek(clamp(progress - 10)),
      Home: () => onSeek(0),
    };
    const action = actions[e.key];
    if (!action || disabled) return;
    e.preventDefault();
    action();
  };

  return (
    <div className={styles.timeline}>
      <span>{time}</span>
      <div
        ref={trackRef}
        className={`${styles.hitArea} ${drag !== null ? styles.dragging : ''}`}
        role="slider"
        aria-label="Timeline seek scrubber"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.round(percent)}
        aria-valuetext={`${time} of ${clock(totalSeconds)}`}
        aria-disabled={disabled || undefined}
        tabIndex={disabled ? -1 : 0}
        onKeyDown={onKeyDown}
        onPointerDown={(e) => {
          if (disabled || e.button !== 0) return;
          try { e.currentTarget.setPointerCapture?.(e.pointerId); } catch { /* pointer already released */ }
          triggerHaptic('light');
          setDrag(percentAt(e));
        }}
        onPointerMove={(e) => { if (drag !== null) setDrag(percentAt(e)); }}
        onPointerUp={(e) => {
          if (drag === null) return;
          onSeek(percentAt(e));
          setDrag(null);
        }}
        onPointerCancel={() => setDrag(null)}
      >
        <div className={styles.track}>
          <div className={styles.fill} style={{ width: `${percent}%` }} />
          <div className={styles.thumb} style={{ left: `${percent}%` }}>
            {drag !== null && <output className={styles.preview}>{time}</output>}
          </div>
        </div>
      </div>
      <span>{clock(totalSeconds)}</span>
    </div>
  );
});
