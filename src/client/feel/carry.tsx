'use client';

import { useEffect, useState, useSyncExternalStore } from 'react';
import { createPortal } from 'react-dom';
import type { LucideIcon } from 'lucide-react';
import { SETTLE, hang, still } from '@undone/notes-board/feel';
import { buzz, holdPage, keepStill, swallowClick } from './still';
import styles from './carry.module.css';

/** Somewhere a carried thing can go, with what happens there in a few words. */
export interface Goal { el: HTMLElement; says: string; run: () => void; /** It goes in right where it is let go, not in the middle. */ here?: boolean }
/** A round place that only stands there while something is carried. */
export interface Zone { key: string; label: string; icon: LucideIcon; danger?: boolean; run: () => void }
export interface Load {
  /** What is lifted. A picture of it follows the pointer; the thing itself stays, faded. */
  el: HTMLElement;
  zones?: Zone[];
  /** Where the zones stand, and in what: the whole window when nothing is said. */
  side?: 'top' | 'bottom';
  within?: Element | null;
  /** What lies under the pointer and takes it. */
  goal?: (under: Element) => Goal | null;
  /** Scrolls when the pointer comes near its ends. */
  scroller?: HTMLElement | null;
  /** How large its picture may be. */
  most?: number;
  onEnd?: () => void;
}

interface Shown { zones: Zone[]; side: 'top' | 'bottom'; over: string | null; room: React.CSSProperties; small: boolean }
let shown: Shown | null = null;
const listeners = new Set<() => void>();
const tell = (next: Shown | null) => { shown = next; listeners.forEach((listener) => listener()); };
let stopNow: (() => void) | null = null;

/** Lifts something at the pointer and carries it until it is let go. Escape puts it back. */
export function carry(start: { x: number; y: number; pointerId: number; touch: boolean }, load: Load) {
  stopNow?.();
  const { el, zones = [], side = 'bottom', most = 340 } = load;
  const box = el.getBoundingClientRect();
  const size = Math.min(1, most / box.width);
  const grip = { x: (start.x - box.left) * size, y: (start.y - box.top) * size };
  const ghost = el.cloneNode(true) as HTMLElement;
  ghost.removeAttribute('id');
  ghost.setAttribute('aria-hidden', 'true');
  ghost.classList.add(styles.ghost);
  Object.assign(ghost.style, { width: `${box.width}px`, height: `${box.height}px`, transformOrigin: '0 0' });
  // Next to the thing itself, so that it looks the same there.
  const holder = document.createElement('div');
  holder.className = styles.holder;
  holder.append(ghost);
  (el.closest<HTMLElement>('[data-carry-root]') ?? document.body).append(holder);
  el.setAttribute('data-carried', '');
  document.documentElement.setAttribute('data-carrying', '');
  const free = holdPage();
  const swing = hang(9);
  if (start.touch) buzz(12);
  const area = load.within?.getBoundingClientRect() ?? new DOMRect(0, 0, innerWidth, innerHeight);
  const frame0 = { zones, side, small: area.width < 560, room: { left: area.left, width: area.width, ...(side === 'top' ? { top: area.top } : { bottom: innerHeight - area.bottom }) } };
  tell({ ...frame0, over: null });
  // What would happen here, right at the pointer.
  const words = document.createElement('p');
  words.className = styles.says;
  words.setAttribute('aria-hidden', 'true');
  words.hidden = true;
  document.body.append(words);

  let { x, y } = start;
  let last = x;
  let frame = 0;
  let goal: Goal | null = null;
  let small = 1;
  const place = () => {
    const { angle } = swing.step();
    small += ((goal ? 0.62 : 1) - small) * (still() ? 1 : 0.24);
    const by = size * small;
    holder.style.transform = `translate3d(${x - grip.x * small}px, ${y - grip.y * small}px, 0)`;
    ghost.style.transform = `scale(${by.toFixed(3)})`;
    holder.style.rotate = `${(1.4 + angle).toFixed(2)}deg`;
    if (!words.hidden) {
      const half = words.offsetWidth / 2 + 8;
      const above = y - grip.y * small - 50;
      words.style.transform = `translate(${Math.max(half, Math.min(innerWidth - half, x))}px, ${above > 8 ? above : y + 40}px) translateX(-50%)`;
    }
    holder.style.transformOrigin = `${grip.x * small}px ${grip.y * small}px`;
  };
  const look = () => {
    const under = document.elementFromPoint(x, y);
    const zone = under?.closest<HTMLElement>('[data-zone]');
    const found = zone ? zones.find(({ key }) => key === zone.dataset.zone) : null;
    const next: Goal | null = found && zone ? { el: zone, says: found.label, run: found.run } : (under && load.goal?.(under)) || null;
    if (next?.el !== goal?.el) {
      goal?.el.removeAttribute('data-takes');
      next?.el.setAttribute('data-takes', '');
      if (next) buzz(6);
      goal = next;
      words.hidden = !next || !!found;
      if (next && !found) words.textContent = next.says;
      tell({ ...frame0, over: found?.key ?? null });
    } else if (next) goal = next;
  };
  const tick = () => {
    swing.push(x - last);
    last = x;
    const { scroller } = load;
    if (scroller) {
      const room = scroller.getBoundingClientRect();
      if (x > room.left && x < room.right) {
        const by = y < room.top + 54 ? y - room.top - 54 : y > room.bottom - 54 ? y - room.bottom + 54 : 0;
        if (by) scroller.scrollTop += Math.max(-12, Math.min(12, by / 4));
      }
    }
    look();
    place();
    frame = requestAnimationFrame(tick);
  };

  const mine = (event: PointerEvent) => event.pointerId === start.pointerId;
  const move = (event: PointerEvent) => { if (mine(event)) { x = event.clientX; y = event.clientY; } };
  const clean = () => {
    words.remove();
    cancelAnimationFrame(frame);
    free();
    goal?.el.removeAttribute('data-takes');
    document.documentElement.removeAttribute('data-carrying');
    window.removeEventListener('pointermove', move);
    window.removeEventListener('pointerup', up);
    window.removeEventListener('pointercancel', back);
    window.removeEventListener('keydown', keys, true);
    window.removeEventListener('blur', back);
    window.removeEventListener('selectstart', quiet);
    window.removeEventListener('dragstart', quiet);
    tell(null);
    stopNow = null;
    load.onEnd?.();
  };
  const gone = () => { holder.remove(); el.removeAttribute('data-carried'); };
  const fly = (to: string, opacity: number, ms: number) => {
    const from = holder.style.transform;
    if (still() || !holder.animate) return gone();
    const flight = holder.animate([{ transform: from, opacity: 1 }, { transform: to, opacity }], { duration: ms, easing: SETTLE, fill: 'forwards' });
    holder.style.rotate = '0deg';
    flight.onfinish = flight.oncancel = gone;
  };
  function back() {
    clean();
    const home = el.isConnected ? el.getBoundingClientRect() : box;
    fly(`translate3d(${home.left}px, ${home.top}px, 0) scale(${1 / (size * small)})`, 1, 260);
  }
  function up(event: PointerEvent) {
    if (!mine(event)) return;
    move(event);
    look();
    swallowClick();
    const to = goal;
    if (!to) return back();
    const at = to.el.getBoundingClientRect();
    clean();
    fly(`translate3d(${to.here ? x : at.left + at.width / 2}px, ${to.here ? y : at.top + at.height / 2}px, 0) scale(0.05)`, 0.2, 200);
    if (!still() && !to.here) to.el.animate?.([{ scale: '1' }, { scale: '1.05' }, { scale: '1' }], { duration: 260, easing: 'ease-out', delay: 110 });
    if (start.touch) buzz(8);
    to.run();
  }
  const keys = (event: KeyboardEvent) => { if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); swallowClick(); back(); } };
  const quiet = (event: Event) => event.preventDefault();
  window.getSelection()?.removeAllRanges();
  window.addEventListener('pointermove', move);
  window.addEventListener('pointerup', up);
  window.addEventListener('pointercancel', back);
  window.addEventListener('keydown', keys, true);
  window.addEventListener('blur', back);
  window.addEventListener('selectstart', quiet);
  window.addEventListener('dragstart', quiet);
  stopNow = () => { clean(); gone(); };
  place();
  frame = requestAnimationFrame(tick);
}

const HOLD_MS = 260;
/**
 * With a mouse: pulling lifts it, or with `hold` holding still for a moment first, so that words can still be selected.
 * Fingers hold first everywhere; that is `useLongPress`, or `touch` here for things without a menu.
 */
export function carryFrom(event: React.PointerEvent, load: () => Load | null, { hold = false, touch = false } = {}) {
  const finger = event.pointerType === 'touch';
  if (event.button || (finger && !touch) || event.ctrlKey || event.metaKey || event.shiftKey) return;
  const { clientX, clientY, pointerId } = event;
  let at = { x: clientX, y: clientY };
  const lift = () => {
    stop();
    const thing = load();
    if (thing) carry({ ...at, pointerId, touch: finger }, thing);
  };
  const move = (next: PointerEvent) => {
    if (next.pointerId !== pointerId) return;
    at = { x: next.clientX, y: next.clientY };
    if (Math.hypot(at.x - clientX, at.y - clientY) < 6) return;
    if (hold || finger) stop(); else lift();
  };
  const timer = hold || finger ? setTimeout(lift, HOLD_MS) : undefined;
  const stop = () => {
    clearTimeout(timer);
    window.removeEventListener('pointermove', move);
    window.removeEventListener('pointerup', stop);
    window.removeEventListener('pointercancel', stop);
  };
  window.addEventListener('pointermove', move);
  window.addEventListener('pointerup', stop);
  window.addEventListener('pointercancel', stop);
}

const NONE = () => null;
const trays: symbol[] = [];
/** Draws the zones. Once on every page where things are carried. */
export function CarryTray() {
  const now = useSyncExternalStore((change) => { listeners.add(change); return () => { listeners.delete(change); }; }, () => shown, NONE);
  const [me] = useState(() => Symbol('tray'));
  useEffect(keepStill, []);
  useEffect(() => {
    trays.push(me);
    return () => { trays.splice(trays.indexOf(me), 1); if (!trays.length) stopNow?.(); };
  }, [me]);
  // A popup may bring its own; one draws.
  if (!now || trays[0] !== me) return null;
  return createPortal(
    <div className={styles.tray} data-side={now.side} data-small={now.small || undefined} style={now.room} aria-hidden="true">
      {now.zones.map(({ key, label, icon: Icon, danger }) => <span key={key} className={styles.zone} data-zone={key} data-over={now.over === key || undefined} data-danger={danger || undefined}><Icon />{label}</span>)}
    </div>,
    document.body,
  );
}
