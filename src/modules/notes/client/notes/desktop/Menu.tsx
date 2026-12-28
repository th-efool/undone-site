'use client';

import { useLayoutEffect, useRef, type KeyboardEvent, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import clsx from 'clsx';
import styles from './ui.module.css';

/** Where a menu opens: below a button, or at the mouse. */
export interface MenuAt {
  x: number;
  y: number;
  /** Top of the button, so a menu near the bottom of the screen opens above it. */
  top?: number;
}

export function menuAt(event: { currentTarget: Element; clientX: number; clientY: number; type: string }): MenuAt {
  if (event.type === 'contextmenu') return { x: event.clientX, y: event.clientY };
  const box = event.currentTarget.getBoundingClientRect();
  return { x: box.left, y: box.bottom + 6, top: box.top - 6 };
}

export function Menu({
  at,
  label,
  onClose,
  children,
}: {
  at: MenuAt;
  label: string;
  onClose: () => void;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDivElement>(null);

  // Runs on every render: a sub-list can change the height.
  useLayoutEffect(() => {
    const menu = ref.current;
    if (!menu) return;
    const { offsetWidth: width, offsetHeight: height } = menu;
    const below = at.y + height <= window.innerHeight - 8;
    const top = below ? at.y : (at.top ?? at.y) - height;
    menu.style.left = `${Math.max(8, Math.min(at.x, window.innerWidth - width - 8))}px`;
    menu.style.top = `${Math.max(8, top)}px`;
  });

  useLayoutEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    ref.current?.querySelector('button')?.focus({ preventScroll: true });
    return () => before?.focus?.({ preventScroll: true });
  }, []);

  const onKeyDown = (event: KeyboardEvent) => {
    event.stopPropagation();
    if (event.key === 'Escape' || event.key === 'Tab') {
      event.preventDefault();
      onClose();
      return;
    }
    const step = { ArrowDown: 1, ArrowUp: -1 }[event.key];
    if (!step) return;
    event.preventDefault();
    const items = [...(ref.current?.querySelectorAll('button') ?? [])];
    const index = items.indexOf(document.activeElement as HTMLButtonElement);
    items[(index + step + items.length) % items.length]?.focus();
  };

  return createPortal(
    <div
      className={styles.menuLayer}
      onPointerDown={(event) => event.target === event.currentTarget && onClose()}
      onContextMenu={(event) => {
        event.preventDefault();
        onClose();
      }}
    >
      <div ref={ref} className={styles.menu} role="menu" aria-label={label} onKeyDown={onKeyDown}>
        {children}
      </div>
    </div>,
    document.body,
  );
}

export function MenuItem({
  icon,
  hint,
  danger = false,
  trailing,
  onClick,
  children,
}: {
  icon?: ReactNode;
  hint?: string;
  danger?: boolean;
  trailing?: ReactNode;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button type="button" role="menuitem" className={clsx(danger && styles.dangerItem)} onClick={onClick}>
      {icon}
      <span>
        {children}
        {hint && <small>{hint}</small>}
      </span>
      {trailing}
    </button>
  );
}
