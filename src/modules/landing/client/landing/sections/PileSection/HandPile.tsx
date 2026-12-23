'use client';

import { useEffect, useState } from 'react';
import type { CSSProperties } from 'react';
import clsx from 'clsx';
import { useSeen } from '../useSeen';
import { STARTED, THINGS } from './pile';
import type { Thing } from './pile';
import styles from './HandPile.module.css';

const FIELD = Array.from({ length: 70 }, (_, index) => ({
  left: `${((index * 0.7548777) % 1) * 100}%`,
  top: `${((index * 0.5698403) % 1) * 100}%`,
  scale: `${0.5 + ((index * 31) % 10) / 9}`,
}));
const TWINKLE = 'M0-7.5 L1.6-1.6 7.5 0 1.6 1.6 0 7.5-1.6 1.6-7.5 0-1.6-1.6Z';

/** In the hand the sky is tall: each unfinished thing fills the width and draws itself once you have come to rest on it, two to a screen, on the way down to the roof. */
export function HandPile({ id = 'the-pile', className }: { id?: string; className?: string }) {
  const { ref: roof, seen: home } = useSeen<HTMLDivElement>(0.45);
  return (
    <section id={id} aria-labelledby={`${id}-heading`} className={clsx(styles.section, className)}>
      <div className={styles.field} aria-hidden="true">{FIELD.map((place, index) => <i key={index} style={place} />)}</div>
      <div data-stop="" className={styles.copy}>
        <h2 id={`${id}-heading`}>Everyone has a pile of things <em>they meant to finish.</em></h2>
        <p>Good things, too. They’re waiting for a free afternoon that never comes.</p>
      </div>
      <p className={styles.but}>But a few spare minutes <em>come every day.</em></p>
      <ul className={styles.pile}>{THINGS.map((thing, index) => <Drawing key={thing.id} thing={thing} index={index} />)}</ul>
      <div ref={roof} data-stop="" className={styles.roof} data-home={home || undefined}>
        <i className={styles.shooting} /><i className={styles.shooting} />
        <div>
          <p className={styles.line}>Until one night, <em>nothing’s left undone.</em></p>
          <p>The article, the talk, the book. Even the guitar.</p>
        </div>
      </div>
    </section>
  );
}

function Drawing({ thing, index }: { thing: Thing; index: number }) {
  const { stars, lines } = thing;
  const { ref: item, seen } = useSeen<HTMLLIElement>(0.8);
  const [lit, setLit] = useState(stars.length);
  useEffect(() => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const frame = requestAnimationFrame(() => setLit(STARTED));
    return () => cancelAnimationFrame(frame);
  }, []);
  // Star by star, the left or upper one first, so there is one thing to watch at a time.
  useEffect(() => {
    if (!seen || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    let timer = window.setTimeout(function next() {
      setLit((count) => Math.min(stars.length, count + 1));
      timer = window.setTimeout(next, 900 / (stars.length - STARTED));
    }, 500 + (index % 2) * 1100);
    return () => window.clearTimeout(timer);
  }, [seen, index, stars.length]);
  const done = lit === stars.length;
  const path = lines.map(([a, b]) => `M${stars[a]}L${stars[b]}`).join('');

  return (
    <li ref={item} data-stop={index % 2 ? undefined : ''} data-done={done || undefined}>
      <p><b>{thing.name}</b><span>{thing.left}</span><em aria-hidden={!done}>{thing.done}</em></p>
      <svg viewBox="0 0 200 160" aria-hidden="true">
        <path className={styles.glow} d={path} /><path className={styles.glow} d={path} />
        {lines.map(([a, b]) => <line key={`${a}-${b}`} x1={stars[a][0]} y1={stars[a][1]} x2={stars[b][0]} y2={stars[b][1]} pathLength={1} data-on={(lit > a && lit > b) || undefined} />)}
        {stars.map(([x, y], star) => <g key={star} transform={`translate(${x} ${y})`} data-on={lit > star || undefined} style={{ '--late': `${(star % 5) * 0.5}s` } as CSSProperties}><circle r="1.6" /><path d={TWINKLE} /></g>)}
      </svg>
    </li>
  );
}
