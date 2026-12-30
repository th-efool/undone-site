'use client';

import React, { useId, useState, type ReactNode } from 'react';
import { X } from 'lucide-react';
import { usePullAway } from '@/src/client/feel/usePullAway';
import type { RoomPanelId } from '../../types';
import { useFloating } from '../../hooks/useFloating';
import styles from './Widget.module.css';

export interface WidgetProps {
  id?: RoomPanelId;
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

/** A panel over the scene. On a computer it is moved and thrown by its header; on a phone it sits above the dock and is pulled down to close it. */
export function Widget({ id, title, onClose, children, action, footer, open = true, wide = false }: WidgetProps) {
  const heading = useId();
  const { ref, style, onFront, onPointerDown, onDoubleClick } = useFloating<HTMLElement>(id, onClose, open);
  const pulled = usePullAway(onClose, { shade: false });
  const [both] = useState(() => (el: HTMLElement | null) => { ref.current = el; return pulled(el); });

  return (
    <section ref={both} className={`${styles.widget} ${wide ? styles.wide : ''}`} aria-labelledby={heading} hidden={!open} style={style} data-panel={id} onPointerDownCapture={onFront}>
      <header className={styles.header} title={id && 'Drag to move it, double-click to put it back'} onPointerDown={onPointerDown} onDoubleClick={onDoubleClick}>
        <h2 id={heading}>{title}</h2>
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
