'use client';

import React, { useId, useRef, useState, type PointerEvent, type ReactNode } from 'react';
import { X } from 'lucide-react';
import styles from './Widget.module.css';

export interface WidgetProps {
  title: string;
  onClose: () => void;
  children: ReactNode;
  /** Beside the close button: a count, a gear. */
  action?: ReactNode;
  footer?: ReactNode;
  /** false keeps the content alive but hidden (a chat draft, playing music). */
  open?: boolean;
  wide?: boolean;
}

/** A panel floating over the scene. On a computer it can be dragged by its header; on a phone it sits above the dock. */
export function Widget({ title, onClose, children, action, footer, open = true, wide = false }: WidgetProps) {
  const id = useId();
  const ref = useRef<HTMLElement>(null);
  const [offset, setOffset] = useState({ x: 0, y: 0 });
  const grab = useRef<{ x: number; y: number; left: number; right: number; up: number; down: number } | null>(null);

  const start = (e: PointerEvent<HTMLElement>) => {
    if ((e.target as HTMLElement).closest('button') || window.matchMedia('(max-width: 768px)').matches) return;
    const box = ref.current!.getBoundingClientRect();
    e.currentTarget.setPointerCapture(e.pointerId);
    // It never leaves the window: these are the furthest offsets that keep it inside.
    grab.current = {
      x: e.clientX - offset.x, y: e.clientY - offset.y, left: offset.x - box.left + 8, right: offset.x + window.innerWidth - box.right - 8,
      up: offset.y - box.top + 8, down: offset.y + window.innerHeight - box.bottom - 8,
    };
  };
  const move = (e: PointerEvent<HTMLElement>) => {
    const from = grab.current;
    if (!from) return;
    setOffset({ x: Math.min(from.right, Math.max(from.left, e.clientX - from.x)), y: Math.min(from.down, Math.max(from.up, e.clientY - from.y)) });
  };
  const drop = () => { grab.current = null; };

  return (
    <section
      ref={ref}
      className={`${styles.widget} ${wide ? styles.wide : ''}`}
      aria-labelledby={id}
      hidden={!open}
      style={offset.x || offset.y ? ({ '--x': `${offset.x}px`, '--y': `${offset.y}px` } as React.CSSProperties) : undefined}
    >
      <header className={styles.header} onPointerDown={start} onPointerMove={move} onPointerUp={drop} onPointerCancel={drop}>
        <h2 id={id}>{title}</h2>
        {action}
        <button type="button" className={styles.icon} onClick={onClose} aria-label={`Close ${title}`}>
          <X size={16} strokeWidth={2} aria-hidden="true" />
        </button>
      </header>
      <div className={styles.body}>{children}</div>
      {footer && <footer className={styles.footer}>{footer}</footer>}
    </section>
  );
}
