'use client';

import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type KeyboardEvent, type PointerEvent, type ReactNode } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { pace, still } from '@undone/notes-board/feel';
import { triggerHaptic } from '@/src/client/utils/haptics';
import styles from './Deck.module.css';

/** Before this many px it may still be a tap. */
const SLOP = 8;
const FAR = 96;
const FLICK = 0.45;
const SHOWN = 3;

interface DeckProps<T> {
  items: T[];
  keyOf: (item: T) => string;
  /** What lies here, for people who do not see it. */
  label: string;
  /** `front`: this one can be used. */
  children: (item: T, front: boolean) => ReactNode;
}

/**
 * Cards on a pile. The top one hangs from the finger, turns the way it is held, and goes under the pile
 * when it is thrown to either side. Up and down stays scrolling.
 */
export function Deck<T>({ items, keyOf, label, children }: DeckProps<T>) {
  const [at, setAt] = useState(0);
  const deck = useRef<HTMLDivElement>(null);
  const grab = useRef<{ x: number; y: number; turn: number; on: boolean; far: number; pace: ReturnType<typeof pace> } | null>(null);
  const dragged = useRef(false);
  const flight = useRef<Animation | null>(null);
  useEffect(() => () => flight.current?.cancel(), []);

  const count = items.length;
  const top = count ? ((at % count) + count) % count : 0;
  const front = () => deck.current?.querySelector<HTMLElement>('[data-depth="0"]') ?? null;

  const place = (dx: number, turn: number) => {
    const card = front();
    if (!card) return;
    card.style.transform = dx ? `translateX(${dx}px) rotate(${dx * 0.055 * turn}deg)` : '';
    deck.current?.style.setProperty('--out', `${Math.min(1, Math.abs(dx) / 220)}`);
  };
  const settle = () => { deck.current?.removeAttribute('data-held'); place(0, 1); };
  // The next one is on top now: it is exactly where the pile showed it.
  useLayoutEffect(() => {
    const el = deck.current;
    if (!el) return;
    el.removeAttribute('data-held');
    el.style.removeProperty('--out');
    for (const card of el.querySelectorAll<HTMLElement>('[data-depth]')) card.style.transform = '';
  }, [at]);

  const send = (way: 1 | -1, speed = 1.4, turn = 1) => {
    const card = front();
    if (count < 2 || !card || flight.current) { settle(); return; }
    triggerHaptic('light');
    const next = () => { flight.current = null; setAt((now) => now + 1); };
    if (still() || typeof card.animate !== 'function') { next(); return; }
    const out = card.offsetWidth * 1.25;
    const from = Number(/\((-?[\d.]+)/.exec(card.style.transform)?.[1] ?? 0);
    const duration = Math.min(340, Math.max(150, (out - Math.abs(from)) / Math.max(1.1, speed)));
    deck.current?.removeAttribute('data-held');
    deck.current?.style.setProperty('--out', '1');
    const flying = card.animate(
      [{ transform: card.style.transform || 'none' }, { transform: `translateX(${way * out}px) rotate(${way * out * 0.055 * turn}deg)` }],
      { duration, easing: 'cubic-bezier(0.2, 0.6, 0.5, 1)', fill: 'forwards' },
    );
    flight.current = flying;
    flying.onfinish = () => { next(); requestAnimationFrame(() => flying.cancel()); };
  };

  const down = (event: PointerEvent) => {
    dragged.current = false;
    if (event.button !== 0 || flight.current) return;
    const box = front()?.getBoundingClientRect();
    if (!box || event.clientY > box.bottom) return;
    // Held at the top it swings like a sign, held at the bottom the other way round.
    grab.current = { x: event.clientX, y: event.clientY, turn: event.clientY < box.top + box.height * 0.6 ? 1 : -1, on: false, far: 0, pace: pace() };
  };
  const move = (event: PointerEvent) => {
    const now = grab.current;
    if (!now) return;
    const dx = event.clientX - now.x;
    now.pace.add(event.clientX, event.clientY);
    if (!now.on) {
      if (Math.hypot(dx, event.clientY - now.y) < SLOP) return;
      if (Math.abs(dx) <= Math.abs(event.clientY - now.y)) { grab.current = null; return; }
      now.on = true;
      dragged.current = true;
      deck.current?.setAttribute('data-held', '');
      try { event.currentTarget.setPointerCapture?.(event.pointerId); } catch { /* released */ }
    }
    now.far = count > 1 ? dx : dx * 0.25;
    place(now.far, now.turn);
  };
  const up = (event: PointerEvent) => {
    const now = grab.current;
    grab.current = null;
    if (!now?.on) return;
    const speed = event.type === 'pointerup' ? now.pace.now()[0] : 0;
    const flicked = Math.abs(speed) > FLICK && Math.sign(speed) === Math.sign(now.far);
    if (event.type === 'pointerup' && count > 1 && (flicked || (Math.abs(now.far) > FAR && Math.abs(speed) <= FLICK))) send(now.far > 0 ? 1 : -1, Math.abs(speed), now.turn);
    else settle();
  };
  const keys = (event: KeyboardEvent) => {
    if (event.key === 'ArrowRight') send(-1);
    else if (event.key === 'ArrowLeft' && count > 1) setAt((now) => now - 1);
    else return;
    event.preventDefault();
  };

  if (!count) return null;
  const pile = Array.from({ length: Math.min(SHOWN, count) }, (_, depth) => ({ item: items[(top + depth) % count], depth }));
  return (
    <section className={styles.wrap} aria-roledescription="pile of cards" aria-label={label} onKeyDown={keys}>
      <div
        ref={deck} className={styles.deck}
        onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}
        onClickCapture={(event) => { if (dragged.current) { event.preventDefault(); event.stopPropagation(); dragged.current = false; } }}
        onDragStart={(event) => event.preventDefault()}
      >
        {pile.reverse().map(({ item, depth }) => (
          <div key={keyOf(item)} className={styles.card} data-depth={depth} inert={depth > 0} style={{ '--depth': depth } as CSSProperties}>
            {children(item, depth === 0)}
          </div>
        ))}
      </div>
      {count > 1 && (
        <div className={styles.foot}>
          <button type="button" aria-label="Previous card" onClick={() => setAt((now) => now - 1)}><ChevronLeft size={20} aria-hidden="true" /></button>
          {count <= 9
            ? <span className={styles.dots} aria-hidden="true">{items.map((item, index) => <i key={keyOf(item)} data-on={index === top || undefined} />)}</span>
            : <span className={styles.number} aria-hidden="true">{top + 1} of {count}</span>}
          <span className="sr-only" role="status">Card {top + 1} of {count}</span>
          <button type="button" aria-label="Next card" onClick={() => send(-1)}><ChevronRight size={20} aria-hidden="true" /></button>
        </div>
      )}
    </section>
  );
}
