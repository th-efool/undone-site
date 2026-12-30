'use client';

import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import type { LucideIcon } from 'lucide-react';
import { usePullAway } from '@/src/client/feel/usePullAway';
import styles from './PaperMenu.module.css';

export type MenuItem = { label: string; icon?: LucideIcon; onPick: () => void; danger?: boolean; note?: string; shortcut?: string; disabled?: boolean } | 'line';
/** Where it opens: at the pointer, or under an element. */
export type MenuSpot = { x: number; y: number } | HTMLElement;

/** The adaptive floating menu (white paper on light, graphite on dark). On phones it comes up from the bottom and can be pulled back down. `top` holds something above the items, such as reactions. */
export function PaperMenu({ at, items, top, label, surface = 'auto', onClose }: { at: MenuSpot; items: (MenuItem | false | null | undefined)[]; top?: React.ReactNode; label: string; surface?: 'auto' | 'paper' | 'dark'; onClose: () => void }) {
  const box = useRef<HTMLDivElement | null>(null);
  const pulled = usePullAway(onClose);
  const [both] = useState(() => (menu: HTMLDivElement | null) => { box.current = menu; return pulled(menu); });
  const [place, setPlace] = useState<{ left: number; top: number; from: string } | null>(null);

  useLayoutEffect(() => {
    const menu = box.current!;
    const { offsetWidth: w, offsetHeight: h } = menu;
    const anchor = at instanceof HTMLElement ? at.getBoundingClientRect() : null;
    const x = anchor ? (anchor.left + w > innerWidth - 8 ? anchor.right - w : anchor.left) : (at as { x: number }).x;
    const y = anchor ? anchor.bottom + 6 : (at as { y: number }).y;
    const up = y + h > innerHeight - 8;
    const left = Math.max(8, Math.min(anchor ? x : x + w > innerWidth - 8 ? x - w : x, innerWidth - w - 8));
    setPlace({ left, top: Math.max(8, up ? (anchor ? anchor.top - h - 6 : Math.min(y, innerHeight - 8) - h) : y), from: `${up ? 'bottom' : 'top'} ${left < x ? 'right' : 'left'}` });
  }, [at]);

  useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    box.current?.focus({ preventScroll: true });
    const away = (event: PointerEvent) => { if (!box.current?.contains(event.target as Node)) onClose(); };
    const close = () => onClose();
    document.addEventListener('pointerdown', away, true);
    window.addEventListener('blur', close);
    window.addEventListener('resize', close);
    return () => {
      document.removeEventListener('pointerdown', away, true);
      window.removeEventListener('blur', close);
      window.removeEventListener('resize', close);
      if (before?.isConnected && (document.activeElement === document.body || !document.activeElement)) before.focus({ preventScroll: true });
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once per opening
  }, []);

  const keys = (event: React.KeyboardEvent) => {
    event.stopPropagation();
    if (event.key === 'Escape' || event.key === 'Tab') { event.preventDefault(); onClose(); return; }
    const all = [...box.current!.querySelectorAll<HTMLButtonElement>('[role=menuitem]:not(:disabled)')];
    const now = all.indexOf(document.activeElement as HTMLButtonElement);
    const next = event.key === 'ArrowDown' ? now + 1 : event.key === 'ArrowUp' ? now - 1 : event.key === 'Home' ? 0 : event.key === 'End' ? all.length - 1 : null;
    if (next === null || !all.length) return;
    event.preventDefault();
    all[(next + all.length) % all.length].focus();
  };

  return createPortal(
    <>
      <div className={styles.shade} aria-hidden="true" />
      <div ref={both} role="menu" aria-label={label} tabIndex={-1} data-surface={surface === 'auto' ? undefined : surface} className={styles.menu} style={place ? { left: place.left, top: place.top, transformOrigin: place.from } : { visibility: 'hidden', left: 0, top: 0 }} onKeyDown={keys} onContextMenu={(event) => event.preventDefault()}>
        {top}
        {items.filter(Boolean).map((item, index) => item === 'line' ? <hr key={index} /> : item && (
          <button key={item.label} type="button" role="menuitem" data-danger={item.danger || undefined} disabled={item.disabled} onClick={() => { onClose(); item.onPick(); }}>
            {item.icon && <item.icon aria-hidden="true" />}<span>{item.label}</span>{item.note && <small>{item.note}</small>}{item.shortcut && <em>{item.shortcut}</em>}
          </button>
        ))}
      </div>
    </>,
    document.body,
  );
}
