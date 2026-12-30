/* eslint-disable @next/next/no-img-element */
'use client';

import { useEffect, useRef, useState, type PointerEvent, type ReactNode } from 'react';
import { pace, still } from '@undone/notes-board/feel';
import { triggerHaptic } from '@/src/client/utils/haptics';
import type { Topic } from '@/src/modules/feed-home/shared/explore/topics';
import styles from './Dial.module.css';

/** How long a throw goes on: it covers its speed times this many ms. */
const GLIDE = 420;
const SLOP = 6;

/** 0, 1, -1, 2, -2 … so the places with the newest cohorts are neighbours. */
const slot = (index: number) => (index % 2 ? (index + 1) / 2 : -index / 2);
const mod = (value: number, by: number) => ((value % by) + by) % by;

interface DialProps {
  places: { topic: Topic; count: number }[];
  /** The place on top. */
  at: string;
  onLand: (topic: Topic) => void;
  onSpin: (spinning: boolean) => void;
  /** The mark on the button that throws the world somewhere by chance. */
  children: ReactNode;
}

/** The world as a wheel under the thumb. It keeps the speed of the throw, ticks from place to place, and always stops at one. */
export function Dial({ places, at, onLand, onSpin, children }: DialProps) {
  const world = useRef<HTMLDivElement>(null);
  const angle = useRef(0);
  const frame = useRef(0);
  const passed = useRef(0);
  const grab = useRef<{ x: number; y: number; from: number; on: boolean; pace: ReturnType<typeof pace> } | null>(null);
  const moved = useRef(false);
  const step = 360 / places.length;
  /** Places in the order they stand around the world. */
  const ring = [...places.keys()].sort((a, b) => mod(slot(a), places.length) - mod(slot(b), places.length));
  const under = (turn: number) => ring[mod(Math.round(-turn / step), places.length)];
  const [over, setOver] = useState(() => Math.max(0, places.findIndex(({ topic }) => topic.id === at)));

  const show = (turn: number) => {
    angle.current = turn;
    if (world.current) world.current.style.transform = `rotate(${turn}deg)`;
    const now = Math.round(-turn / step);
    if (now === passed.current) return;
    passed.current = now;
    setOver(under(turn));
    triggerHaptic('light');
  };

  /** Runs out towards `to` in four times `time`, starting at the speed that would get there in `time`, as a thrown wheel does. */
  const run = (to: number, time: number) => {
    cancelAnimationFrame(frame.current);
    const land = () => { show(to); onSpin(false); const { topic } = places[under(to)]; if (topic.id !== at) onLand(topic); };
    if (still()) { land(); return; }
    onSpin(true);
    const from = angle.current;
    const start = performance.now();
    const next = (now: number) => {
      const left = Math.max(0, 1 - Math.max(0, now - start) / (time * 4)) ** 4;
      if (!left) { land(); return; }
      show(to - (to - from) * left);
      frame.current = requestAnimationFrame(next);
    };
    frame.current = requestAnimationFrame(next);
  };
  const snap = (turn: number) => Math.round(turn / step) * step;
  /** The nearest way round to a place. */
  const towards = (index: number) => {
    const to = -slot(index) * step;
    return to + Math.round((angle.current - to) / 360) * 360;
  };

  // Rolls in once, which says without words that it turns. Later it follows the address (Back, a link).
  const arrived = useRef(false);
  const count = places.length;
  useEffect(() => {
    const index = places.findIndex(({ topic }) => topic.id === at);
    if (index < 0 || (arrived.current && under(angle.current) === index)) return;
    const to = towards(index);
    if (!arrived.current) { angle.current = to - 70; passed.current = Math.round(-(to - 70) / step); }
    arrived.current = true;
    run(to, 300);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- turns only when the place or the ring changes
  }, [at, count]);
  useEffect(() => () => { cancelAnimationFrame(frame.current); arrived.current = false; }, []);

  /** Degrees for a way along the ground, so that the ground stays under the finger. */
  const degrees = (px: number) => (px / ((world.current?.offsetWidth || 1) / 2)) * (180 / Math.PI);
  const down = (event: PointerEvent) => {
    if (event.button !== 0) return;
    moved.current = false;
    cancelAnimationFrame(frame.current); // A finger stops it.
    grab.current = { x: event.clientX, y: event.clientY, from: angle.current, on: false, pace: pace() };
  };
  const move = (event: PointerEvent) => {
    const now = grab.current;
    if (!now) return;
    now.pace.add(event.clientX, event.clientY);
    if (!now.on) {
      if (Math.abs(event.clientX - now.x) < SLOP) return;
      now.on = moved.current = true;
      onSpin(true);
      try { event.currentTarget.setPointerCapture?.(event.pointerId); } catch { /* released */ }
    }
    show(now.from + degrees(event.clientX - now.x));
  };
  const up = (event: PointerEvent) => {
    const now = grab.current;
    grab.current = null;
    if (!now) return;
    const speed = now.on && event.type === 'pointerup' ? degrees(now.pace.now()[0]) : 0;
    let to = snap(angle.current + speed * GLIDE);
    // A short flick is meant for the next place.
    if (Math.abs(speed) > 0.05 && to === snap(now.from)) to += Math.sign(speed) * step;
    if (now.on || Math.abs(angle.current - to) > 0.1) run(to, Math.abs(speed) > 0.05 ? GLIDE * 0.8 : 130);
    else onSpin(false);
  };
  const surprise = () => {
    const known = places.map((place, index) => ({ ...place, index })).filter((place) => place.count > 0 && place.topic.id !== at);
    const pick = known[Math.floor(Math.random() * known.length)];
    if (!pick) return;
    triggerHaptic('medium');
    run(towards(pick.index) - 360, 480);
  };

  const place = places[over] ?? places[0];
  return (
    <div className={styles.dial}>
      <p className={styles.name} aria-live="polite"><strong key={place.topic.id}>{place.topic.label}</strong></p>
      <div className={styles.ground} role="group" aria-label="Places" onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}>
        <div ref={world} className={styles.world}>
          <img data-essential className={styles.disc} src="/images/explore/world/globe.webp" alt="" draggable={false} fetchPriority="high" />
          {places.map(({ topic, count: amount }, index) => (
            <div key={topic.id} className={styles.place} style={{ transform: `rotate(${slot(index) * step}deg)` }}>
              <button
                type="button" data-over={index === over || undefined} data-empty={!amount || undefined} aria-pressed={topic.id === at}
                aria-label={amount ? `${topic.label}, ${amount} ${amount === 1 ? 'cohort' : 'cohorts'}` : `${topic.label}, nothing here yet`}
                onClick={() => { if (!moved.current) run(towards(index), 180); }}
              >
                <img data-essential={index < 5 || undefined} src={topic.landmark} alt="" draggable={false} />
              </button>
            </div>
          ))}
        </div>
      </div>
      <button type="button" className={styles.surprise} aria-label="Surprise me" title="Surprise me" onClick={surprise}>{children}</button>
    </div>
  );
}
