'use client';

import { createContext, useContext, useEffect, useState, type PointerEvent, type ReactNode } from 'react';

const PhoneContext = createContext(false);

/** True on phone-width screens. Desktop markup is the default (tests, wide windows). */
export const usePhone = () => useContext(PhoneContext);

/** `hint` comes from the request's user agent, so the first paint already has the phone layout. */
export function PhoneProvider({ hint = false, children }: { hint?: boolean; children: ReactNode }) {
  const [phone, setPhone] = useState(hint);
  useEffect(() => {
    if (!window.matchMedia) return;
    const query = window.matchMedia('(max-width: 768px)');
    const sync = () => setPhone(query.matches);
    sync();
    query.addEventListener('change', sync);
    return () => query.removeEventListener('change', sync);
  }, []);
  return <PhoneContext.Provider value={phone}>{children}</PhoneContext.Provider>;
}

/** Publishes how much of the layout the on-screen keyboard covers (--kb) and how far the page was pushed up (--vv-top). */
export function useKeyboardInset(active: boolean) {
  useEffect(() => {
    const viewport = window.visualViewport;
    if (!active || !viewport) return;
    const root = document.documentElement.style;
    const sync = () => {
      // Pinch zoom also shrinks the visual viewport; only a real keyboard should move the sheet.
      const covered = viewport.scale > 1.01 ? 0 : window.innerHeight - viewport.height - viewport.offsetTop;
      root.setProperty('--kb', `${Math.max(0, Math.round(covered))}px`);
      root.setProperty('--vv-top', `${viewport.scale > 1.01 ? 0 : Math.round(viewport.offsetTop)}px`);
    };
    sync();
    viewport.addEventListener('resize', sync);
    viewport.addEventListener('scroll', sync);
    return () => {
      viewport.removeEventListener('resize', sync);
      viewport.removeEventListener('scroll', sync);
      root.removeProperty('--kb');
      root.removeProperty('--vv-top');
    };
  }, [active]);
}

const CLOSE_AFTER_PX = 90;

/** Pull a sheet down by its handle to close it. Spread on the handle; the sheet is its closest `[data-sheet]`. */
export function sheetDrag(onClose: () => void) {
  return {
    onPointerDown(event: PointerEvent<HTMLElement>) {
      const handle = event.currentTarget;
      const sheet = handle.closest<HTMLElement>('[data-sheet]');
      if (!sheet || (event.target as HTMLElement).closest('button, a')) return;
      const start = event.clientY;
      let moved = 0;
      handle.setPointerCapture(event.pointerId);
      const move = (next: globalThis.PointerEvent) => {
        moved = Math.max(0, next.clientY - start);
        sheet.style.transition = 'none';
        sheet.style.transform = `translateY(${moved}px)`;
      };
      const end = () => {
        handle.removeEventListener('pointermove', move);
        handle.removeEventListener('pointerup', end);
        handle.removeEventListener('pointercancel', end);
        sheet.style.transition = '';
        sheet.style.transform = '';
        if (moved > CLOSE_AFTER_PX) onClose();
      };
      handle.addEventListener('pointermove', move);
      handle.addEventListener('pointerup', end);
      handle.addEventListener('pointercancel', end);
    },
  };
}
