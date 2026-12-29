'use client';

import { useEffect, useEffectEvent, useLayoutEffect, useRef, useState } from 'react';
import styles from './Manage.module.css';

/** What is in the hand, and where it would land. `before` null: at the end. For a season, `before` is a season. */
export interface Lifted { kind: 'lesson' | 'season'; id: string; seasonId: string; before: string | null }

const HOLD = 250;
const EDGE = 96;
const still = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/**
 * Lessons and seasons that can be picked up: after a few pixels with a mouse, by holding with a finger.
 * Marks it reads: `data-lift="lesson:<id>"` on what can be lifted (a season: on its handle), `data-row` on a lesson, `data-season` around a season, `data-still` where nothing starts.
 * The page draws the list as it would be, from `lifted`; a copy of the row floats under the pointer.
 */
export function useLift({ on, count, onDrop }: { on: boolean; /** How many go along when this one is lifted. */ count: (id: string) => number; onDrop: (lifted: Lifted) => void }) {
  const root = useRef<HTMLDivElement>(null);
  const [lifted, setLifted] = useState<Lifted | null>(null);
  const drop = useEffectEvent(onDrop);
  const howMany = useEffectEvent(count);

  useEffect(() => {
    const box = root.current;
    if (!box || !on) return;
    let press: { id: number; x: number; y: number; from: HTMLElement; touch: boolean; timer?: ReturnType<typeof setTimeout> } | null = null;
    let now: Lifted | null = null;
    let start: Lifted | null = null;
    let ghost: HTMLElement | null = null;
    // It follows the hand up and down; sideways there is nowhere to go, so only a little.
    let [x, y, left, dy, frame] = [0, 0, 0, 0, 0];

    const show = (next: Lifted) => { if (!now || now.seasonId !== next.seasonId || now.before !== next.before) { now = next; setLifted(next); } };
    const aim = () => {
      if (!now) return;
      const area = box.getBoundingClientRect();
      const under = document.elementFromPoint(area.left + area.width / 2, Math.max(1, Math.min(y, innerHeight - 1)));
      const season = under?.closest<HTMLElement>('[data-season]');
      if (!season || !box.contains(season)) return;
      const seasonId = season.dataset.season!;
      const after = (rect: DOMRect) => y > rect.top + rect.height / 2;
      if (now.kind === 'season') {
        if (seasonId === now.id) return;
        let next = season.nextElementSibling as HTMLElement | null;
        if (next?.dataset.season === now.id) next = next.nextElementSibling as HTMLElement | null;
        show({ ...now, before: after(season.getBoundingClientRect()) ? next?.dataset.season ?? null : seasonId });
        return;
      }
      const row = under!.closest<HTMLElement>('[data-row]');
      if (row?.dataset.row === now.id) return;
      if (row) {
        let next = row.nextElementSibling as HTMLElement | null;
        if (next?.dataset.row === now.id) next = next.nextElementSibling as HTMLElement | null;
        show({ ...now, seasonId, before: after(row.getBoundingClientRect()) ? next?.dataset.row ?? null : row.dataset.row! });
        return;
      }
      const rows = [...season.querySelectorAll<HTMLElement>('[data-row]')].filter((one) => one.dataset.row !== now!.id);
      show({ ...now, seasonId, before: rows.length && y < rows[0].getBoundingClientRect().top ? rows[0].dataset.row! : null });
    };
    const tick = () => {
      if (!ghost) return;
      const bottom = innerHeight - (press?.touch ? 60 : 0);
      const pull = y < EDGE ? y - EDGE : y > bottom - EDGE ? y - bottom + EDGE : 0;
      if (pull) window.scrollBy(0, Math.max(-22, Math.min(22, pull * 0.24)));
      ghost.style.transform = `translate(${left + (press ? x - press.x : 0) * 0.2}px, ${y - dy}px) rotate(0.6deg)`;
      aim();
      frame = requestAnimationFrame(tick);
    };
    const lift = () => {
      if (!press) return;
      const { from, touch } = press;
      const [kind, id] = [from.dataset.lift!.split(':')[0] as Lifted['kind'], from.dataset.lift!.slice(from.dataset.lift!.indexOf(':') + 1)];
      const season = from.closest<HTMLElement>('[data-season]')!;
      const body = kind === 'season' ? season.querySelector<HTMLElement>('header')! : from;
      const rect = body.getBoundingClientRect();
      ghost = body.cloneNode(true) as HTMLElement;
      ghost.removeAttribute('data-row');
      ghost.classList.add(styles.ghost);
      ghost.setAttribute('aria-hidden', 'true');
      ghost.inert = true;
      const many = kind === 'lesson' ? howMany(id) : 1;
      if (many > 1) ghost.dataset.many = String(many);
      Object.assign(ghost.style, { width: `${rect.width}px`, height: `${rect.height}px` });
      [left, dy] = [rect.left, press.y - rect.top];
      box.closest(`.${styles.page}`)!.append(ghost);
      const next = kind === 'season' ? season.nextElementSibling as HTMLElement | null : body.nextElementSibling as HTMLElement | null;
      now = start = { kind, id, seasonId: season.dataset.season!, before: (kind === 'season' ? next?.dataset.season : next?.dataset.row) ?? null };
      setLifted(now);
      if (touch) navigator.vibrate?.(8);
      document.documentElement.classList.add(styles.carrying);
      frame = requestAnimationFrame(tick);
    };
    const end = (landed: boolean) => {
      clearTimeout(press?.timer);
      press = null;
      if (!ghost || !now) return;
      cancelAnimationFrame(frame);
      const [flying, result, moved] = [ghost, now, landed && (now.seasonId !== start!.seasonId || now.before !== start!.before)];
      const place = moved ? box.querySelector(result.kind === 'season' ? `[data-season="${CSS.escape(result.id)}"]` : `[data-row="${CSS.escape(result.id)}"]`)?.getBoundingClientRect() : undefined;
      ghost = now = start = null;
      document.documentElement.classList.remove(styles.carrying);
      if (place && !still()) flying.animate([{}, { transform: `translate(${place.left}px, ${place.top}px)`, boxShadow: 'none' }], { duration: 150, easing: 'cubic-bezier(0.2, 0.9, 0.3, 1)' }).finished.finally(() => flying.remove());
      else flying.remove();
      setLifted(null);
      if (moved) drop(result);
      // The click that ends a drag opens nothing.
      const eat = (event: Event) => { event.preventDefault(); event.stopPropagation(); };
      window.addEventListener('click', eat, { capture: true, once: true });
      setTimeout(() => window.removeEventListener('click', eat, true), 60);
    };

    const down = (event: PointerEvent) => {
      if (press || event.button || !event.isPrimary || event.ctrlKey || event.metaKey || event.shiftKey) return;
      const target = event.target as Element;
      const from = target.closest<HTMLElement>('[data-lift]');
      if (!from || target.closest('[data-still], input, textarea, a')) return;
      const touch = event.pointerType !== 'mouse';
      press = { id: event.pointerId, x: event.clientX, y: event.clientY, from, touch };
      [x, y] = [event.clientX, event.clientY];
      if (touch) press.timer = setTimeout(lift, HOLD);
    };
    const move = (event: PointerEvent) => {
      if (!press || event.pointerId !== press.id) return;
      [x, y] = [event.clientX, event.clientY];
      if (ghost) return;
      const far = Math.hypot(x - press.x, y - press.y);
      if (press.touch ? far > 9 : far > 4) { if (press.touch) end(false); else lift(); }
    };
    const up = (event: PointerEvent) => { if (press?.id === event.pointerId) { if (ghost) aim(); end(true); } };
    const cancel = (event: PointerEvent) => { if (press?.id === event.pointerId) end(false); };
    const key = (event: KeyboardEvent) => { if (event.key === 'Escape' && ghost) { event.preventDefault(); event.stopPropagation(); end(false); } };
    // A finger that carries something doesn't scroll, and a long press opens no menu of the browser.
    const hold = (event: Event) => { if (ghost && event.cancelable) event.preventDefault(); };
    const menu = (event: Event) => { if (press?.touch) event.preventDefault(); };
    const native = (event: Event) => event.preventDefault();
    const away = () => end(false);
    box.addEventListener('pointerdown', down);
    box.addEventListener('touchmove', hold, { passive: false });
    box.addEventListener('contextmenu', menu);
    box.addEventListener('dragstart', native);
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', cancel);
    window.addEventListener('keydown', key, true);
    window.addEventListener('blur', away);
    return () => {
      end(false);
      box.removeEventListener('pointerdown', down);
      box.removeEventListener('touchmove', hold);
      box.removeEventListener('contextmenu', menu);
      box.removeEventListener('dragstart', native);
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', cancel);
      window.removeEventListener('keydown', key, true);
      window.removeEventListener('blur', away);
    };
  }, [on]);

  return { root, lifted };
}

/** Rows that change places glide there. `order` is any text that changes with the order. */
export function useGlide(root: React.RefObject<HTMLElement | null>, order: string) {
  const places = useRef(new Map<string, number>());
  useLayoutEffect(() => {
    const before = places.current;
    const after = new Map<string, number>();
    const rows = [...(root.current?.querySelectorAll<HTMLElement>('[data-row]') ?? [])];
    // Where they are laid out, not where a running glide shows them.
    for (const row of rows) {
      let top = 0;
      for (let node: HTMLElement | null = row; node; node = node.offsetParent as HTMLElement | null) top += node.offsetTop;
      after.set(row.dataset.row!, top);
    }
    places.current = after;
    if (!before.size || still()) return;
    for (const row of rows) {
      const [old, now] = [before.get(row.dataset.row!), after.get(row.dataset.row!)!];
      const seen = now - window.scrollY;
      if (old !== undefined && old !== now && Math.abs(old - now) < innerHeight && seen > -200 && seen < innerHeight + 200) row.animate([{ transform: `translateY(${old - now}px)` }, {}], { duration: 190, easing: 'cubic-bezier(0.2, 0.9, 0.3, 1)' });
    }
  }, [root, order]);
}
