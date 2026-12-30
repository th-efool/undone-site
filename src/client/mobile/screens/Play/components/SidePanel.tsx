'use client';

import React, { useEffect, useRef } from 'react';
import { X } from 'lucide-react';
import { pace } from '@undone/notes-board/feel';
import { spot, useTurned } from '../utils/frame';
import styles from './SidePanel.module.css';

interface SidePanelProps {
  title: string;
  label: string;
  onClose: () => void;
  children: React.ReactNode;
}

/** Slides in beside the video, which moves over for it. Push it back to the right, or tap the video, to close it. */
export function SidePanel({ title, label, onClose, children }: SidePanelProps) {
  const turned = useTurned();
  const panel = useRef<HTMLDivElement>(null);
  const drag = useRef<{ x: number; y: number; on: boolean; pace: ReturnType<typeof pace> } | null>(null);
  const close = useRef(onClose);
  useEffect(() => { close.current = onClose; });

  useEffect(() => {
    const opener = document.activeElement as HTMLElement | null;
    panel.current?.focus({ preventScroll: true });
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { e.stopPropagation(); close.current(); }
    };
    document.addEventListener('keydown', onKeyDown, true);
    return () => {
      document.removeEventListener('keydown', onKeyDown, true);
      opener?.focus?.({ preventScroll: true });
    };
  }, []);

  const push = (distance: number | null) => {
    const el = panel.current;
    if (!el) return;
    el.style.transform = distance ? `translateX(${Math.max(0, distance)}px)` : '';
    el.style.transition = distance ? 'none' : '';
  };
  const letGo = () => { drag.current = null; push(null); };

  return (
    <div
      ref={panel}
      className={styles.panel}
      role="dialog"
      aria-label={label}
      tabIndex={-1}
      data-no-swipe=""
      data-turned={turned || undefined}
      onPointerDown={(e) => {
        const { x, y } = spot(turned, e);
        drag.current = { x, y, on: false, pace: pace() };
      }}
      onPointerMove={(e) => {
        const now = drag.current;
        if (!now) return;
        const { x, y } = spot(turned, e);
        now.pace.add(x, y);
        if (!now.on) {
          if (Math.hypot(x - now.x, y - now.y) < 10) return;
          if (x - now.x <= Math.abs(y - now.y)) { drag.current = null; return; }
          now.on = true;
          try { e.currentTarget.setPointerCapture?.(e.pointerId); } catch { /* pointer already released */ }
        }
        push(x - now.x);
      }}
      onPointerUp={(e) => {
        const now = drag.current;
        if (!now?.on) { drag.current = null; return; }
        const distance = spot(turned, e).x - now.x;
        if (distance > 90 || (distance > 20 && now.pace.now()[0] > 0.5)) onClose();
        else letGo();
      }}
      onPointerCancel={letGo}
    >
      <div className={styles.head}>
        <h2>{title}</h2>
        <button type="button" onClick={onClose} aria-label="Close panel"><X size={20} aria-hidden="true" /></button>
      </div>
      <div className={styles.body}>{children}</div>
    </div>
  );
}
