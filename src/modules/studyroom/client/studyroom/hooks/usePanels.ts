'use client';

import { createContext, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { play, SETTLE, still } from '@undone/notes-board/feel';
import type { RoomPanelId } from '../types';

const KEY = 'studyroom:panels';
const SPOTS = 'studyroom:spots';
const FIRST: RoomPanelId[] = ['clock', 'progress', 'timer', 'todo'];
export const onPhone = () => window.matchMedia('(max-width: 768px)').matches;

/** Where a panel stands once somebody moved it, in pixels of the window. */
export interface Spot { x: number; y: number }
export type Spots = Partial<Record<RoomPanelId, Spot>>;
export interface Grab extends Spot { id: RoomPanelId; pointerId: number }

export interface PanelPlaces {
  spots: Spots;
  put: (id: RoomPanelId, spot: Spot | null) => void;
  /** The panel touched last lies on top. */
  front: (id: RoomPanelId) => void;
  order: (id: RoomPanelId) => number;
  /** A panel that was pulled out of the dock and is still in somebody's hand. */
  grab: Grab | null;
  grabbed: () => void;
  /** The panel that was just opened from the dock. */
  fresh: RoomPanelId | null;
}
export const PanelPlacesContext = createContext<PanelPlaces>({ spots: {}, put: () => {}, front: () => {}, order: () => 0, grab: null, grabbed: () => {}, fresh: null });

/** How a panel gets into its button in the dock, and out of it. */
export function toDock(el: HTMLElement, id: RoomPanelId): Keyframe | null {
  const button = document.querySelector<HTMLElement>(`[data-dock-for="${id}"]`)?.getBoundingClientRect();
  if (!button?.width) return null;
  const now = el.getBoundingClientRect();
  return { translate: `${button.left + button.width / 2 - now.left - now.width / 2}px ${button.top + button.height / 2 - now.top - now.height / 2}px`, scale: '0.1', opacity: 0 };
}

function read<T>(key: string, or: T, good: (saved: unknown) => boolean): T {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(key) ?? 'null');
    return good(saved) ? (saved as T) : or;
  } catch { return or; }
}
const write = (key: string, value: unknown) => { try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* not remembered in a private window */ } };
const isSpots = (saved: unknown) => typeof saved === 'object' && saved !== null && Object.values(saved).every((spot) => Number.isFinite(spot?.x) && Number.isFinite(spot?.y));

/** Where a panel stands in its column, without the movement it may be in. */
function placeOf(el: HTMLElement) {
  const column = el.parentElement!.getBoundingClientRect();
  const [left, top] = [column.left + el.offsetLeft, column.top + el.offsetTop];
  return { column: el.parentElement!, left, top, right: left + el.offsetWidth, bottom: top + el.offsetHeight };
}
/** The oldest panel that overlaps one of the other column. Those that somebody moved, and what the dots open, may lie anywhere. */
export function inTheWay(open: RoomPanelId[], spots: Spots, find: (id: RoomPanelId) => HTMLElement | null): RoomPanelId | null {
  const newest = open.at(-1);
  if (newest === 'more') return null;
  const standing = open.filter((id) => id !== 'more' && id !== 'clock' && !spots[id]).flatMap((id) => { const el = find(id); return el ? [{ id, ...placeOf(el) }] : []; });
  const clash = (a: (typeof standing)[number], b: (typeof standing)[number]) => a.column !== b.column && a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
  if (!standing.some((a) => standing.some((b) => clash(a, b)))) return null;
  // Room is made in the fuller column first: a column of one is seldom the reason. The timer goes last.
  const others = standing.filter(({ id }) => id !== newest);
  const crowded = others.filter((one) => standing.filter(({ column }) => column === one.column).length > 1);
  return [...crowded, ...others].find(({ id }) => id !== 'timer')?.id ?? others[0]?.id ?? null;
}

/** Which panels are on screen, and where. A computer shows several and remembers them; a phone has room for one. */
export function usePanels() {
  const [open, setOpen] = useState<RoomPanelId[]>(() => (onPhone() ? ['timer'] : read(KEY, FIRST, Array.isArray)));
  const [spots, setSpots] = useState<Spots>(() => (onPhone() ? {} : read<Spots>(SPOTS, {}, isSpots)));
  const [phone, setPhone] = useState(onPhone);
  useEffect(() => {
    const see = () => setPhone(onPhone());
    window.addEventListener('resize', see);
    return () => window.removeEventListener('resize', see);
  }, []);
  const [fresh, setFresh] = useState<RoomPanelId | null>(null);
  const [grab, setGrab] = useState<Grab | null>(null);
  useEffect(() => { if (!onPhone()) write(KEY, open.filter((id) => id !== 'more')); }, [open]);
  useEffect(() => { if (!onPhone()) write(SPOTS, spots); }, [spots]);

  // Whatever stands in a column moves up or down when another one comes or goes, instead of jumping.
  const stood = useRef(new Map<HTMLElement, DOMRect>());
  const look = useCallback(() => {
    stood.current = new Map([...document.querySelectorAll<HTMLElement>('[data-panel]:not([hidden])')].map((el) => [el, el.getBoundingClientRect()]));
  }, []);
  useLayoutEffect(() => {
    const before = stood.current;
    stood.current = new Map();
    if (onPhone()) return;
    before.forEach((was, el) => {
      if (!el.isConnected || el.hidden || el.hasAttribute('data-held')) return;
      const now = el.getBoundingClientRect();
      const [x, y] = [was.left - now.left, was.top - now.top];
      if (Math.abs(x) + Math.abs(y) > 1) play(el, [{ translate: `${x}px ${y}px` }, { translate: '0 0' }], 320, SETTLE);
    });
  }, [open, spots]);

  const close = useCallback((id: RoomPanelId) => {
    const drop = () => { look(); setFresh(null); setOpen((was) => was.filter((one) => one !== id)); };
    const el = document.querySelector<HTMLElement>(`[data-panel="${id}"]:not([hidden])`);
    const to = el && !onPhone() && !still() && 'animate' in el ? toDock(el, id) : null;
    if (!el || !to) return drop();
    el.style.pointerEvents = 'none';
    const flight = el.animate([{ translate: '0 0', scale: '1', opacity: 1 }, to], { duration: 190, easing: 'cubic-bezier(0.4, 0, 0.7, 0.4)', fill: 'forwards' });
    flight.onfinish = () => { flushSync(drop); flight.cancel(); el.style.pointerEvents = ''; };
  }, [look]);
  const toggle = useCallback((id: RoomPanelId) => {
    if (open.includes(id)) return close(id);
    look();
    setFresh(id);
    setOpen((was) => (onPhone() ? [id] : [...was.filter((one) => one !== id), id]));
  }, [look, open, close]);
  // Two columns do not fit on every window. Whatever was just opened stays, and the oldest one in its way goes back into the dock.
  useLayoutEffect(() => {
    if (onPhone()) return;
    const gone = inTheWay(open, spots, (id) => document.querySelector<HTMLElement>(`[data-panel="${id}"]:not([hidden])`));
    // eslint-disable-next-line react-hooks/set-state-in-effect -- only the finished layout says what overlaps
    if (gone) setOpen((was) => was.filter((one) => one !== gone));
  }, [open, spots]);
  const front = useCallback((id: RoomPanelId) => setOpen((was) => (was.at(-1) === id || !was.includes(id) ? was : [...was.filter((one) => one !== id), id])), []);
  const put = useCallback((id: RoomPanelId, spot: Spot | null) => {
    look();
    setSpots((was) => {
      const next = { ...was };
      if (spot) next[id] = spot; else delete next[id];
      return next;
    });
  }, [look]);
  const pull = useCallback((next: Grab) => { look(); setFresh(null); setGrab(next); setOpen((was) => [...was.filter((one) => one !== next.id), next.id]); }, [look]);
  const tidy = useCallback(() => { look(); setSpots({}); }, [look]);
  const grabbed = useCallback(() => setGrab(null), []);

  const places = useMemo<PanelPlaces>(() => ({ spots, put, front, order: (id) => open.indexOf(id), grab, grabbed, fresh }), [spots, put, front, open, grab, grabbed, fresh]);
  return { isOpen: (id: RoomPanelId) => (phone ? open.at(-1) === id : open.includes(id)), close, toggle, pull, tidy: Object.keys(spots).length ? tidy : null, places };
}
