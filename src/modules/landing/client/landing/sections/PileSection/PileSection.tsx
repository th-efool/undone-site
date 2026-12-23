'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import type { CSSProperties } from 'react';
import clsx from 'clsx';
import { useMotionValueEvent, useScroll, useSpring } from 'framer-motion';
import { COMING, THINGS, pileAt } from './pile';
import { restsOf } from '../../pace/cadence';
import { Screens } from '../Screens';
import { HandPile } from './HandPile';
import styles from './PileSection.module.css';

/** The quiet stars behind it all. Fixed positions, so server and browser agree. */
const FIELD = Array.from({ length: 130 }, (_, index) => ({
  x: Math.round(((index * 0.7548777) % 1) * 1440),
  y: Math.round(((index * 0.5698403) % 1) ** 1.35 * 620),
  r: 0.6 + ((index * 31) % 10) / 9,
}));
const FLIGHT = 0.035;
/** One push finishes the whole pile: long enough to read the turn and watch the sparks fly. */
const CADENCE = restsOf([[0, 950], [1, 4200]]);
const TWINKLE = 'M0-7.5 L1.6-1.6 7.5 0 1.6 1.6 0 7.5-1.6 1.6-7.5 0-1.6-1.6Z';

function PileWide({ id = 'the-pile', className }: { id?: string; className?: string }) {
  const track = useRef<HTMLElement>(null);
  const her = useRef<HTMLElement>(null);
  const skies = useRef<(SVGSVGElement | null)[]>([]);
  const sparks = useRef<(SVGCircleElement | null)[]>([]);
  /** Where she sits, seen from inside each drawing. */
  const seats = useRef<{ x: number; y: number }[]>([]);
  const [now, setNow] = useState(() => pileAt(1));

  const paint = useCallback((p: number) => {
    // A spark leaves her for every spare few minutes, and becomes a star when it arrives.
    COMING.forEach(({ thing, star, at }, index) => {
      const node = sparks.current[index];
      const from = seats.current[thing];
      if (!node || !from) return;
      const x = (p - at + FLIGHT) / FLIGHT;
      node.style.opacity = x > 0 && x < 1 ? '1' : '0';
      if (x <= 0 || x >= 1) return;
      const [toX, toY] = THINGS[thing].stars[star];
      const rise = 1 - (1 - x) ** 2;
      node.setAttribute('cx', String(from.x + (toX - from.x) * x));
      node.setAttribute('cy', String(from.y + (toY - from.y) * rise));
    });
    setNow((old) => {
      const next = pileAt(p);
      return old.part === next.part && old.lit.every((count, thing) => count === next.lit[thing]) ? old : next;
    });
  }, []);

  const { scrollYProgress } = useScroll({ target: track, offset: ['start start', 'end end'] });
  const smooth = useSpring(scrollYProgress, { stiffness: 900, damping: 48, mass: 0.35 });
  const still = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  useMotionValueEvent(smooth, 'change', (p) => { if (!still()) paint(p); });
  useEffect(() => {
    const measure = () => {
      const seat = her.current!.getBoundingClientRect();
      seats.current = skies.current.map((sky) => {
        const box = sky!.getBoundingClientRect();
        const scale = 200 / (box.width || 200);
        return { x: (seat.left - box.left) * scale, y: (seat.top - box.top) * scale };
      });
    };
    measure();
    const frame = requestAnimationFrame(() => paint(still() ? 1 : smooth.get()));
    window.addEventListener('resize', measure);
    return () => { cancelAnimationFrame(frame); window.removeEventListener('resize', measure); };
  }, [paint, smooth]);

  return (
    <section ref={track} id={id} {...CADENCE} aria-labelledby={`${id}-heading`} className={clsx(styles.section, className)}>
      <div className={styles.stage} data-part={now.part}>
        <svg className={styles.field} viewBox="0 0 1440 640" preserveAspectRatio="xMidYMin slice" aria-hidden="true">
          {FIELD.map(({ x, y, r }, index) => <circle key={index} cx={x} cy={y} r={r} />)}
        </svg>
        <i className={styles.shooting} /><i className={styles.shooting} />
        <i className={styles.roof} />
        <i ref={her} className={styles.her} />

        <div className={styles.copy}>
          <div data-for="pile">
            <h2 id={`${id}-heading`}>Everyone has a pile of things <em>they meant to finish.</em></h2>
            <p>Good things, too. They’re waiting for a free afternoon that never comes.</p>
          </div>
          <div data-for="minutes">
            <p className={styles.line}>But a few spare minutes <em>come every day.</em></p>
            <p>On the bus. In a queue. Before bed. Every star that lights up is one of them.</p>
          </div>
          <div data-for="done">
            <p className={styles.line}>Until one night, <em>nothing’s left undone.</em></p>
            <p>The article, the talk, the book. Even the guitar.</p>
          </div>
        </div>

        <ul className={styles.pile}>
          {THINGS.map((thing, index) => {
            const lit = now.lit[index];
            const done = lit === thing.stars.length;
            return (
              <li key={thing.id} data-thing={thing.id} data-done={done || undefined}>
                <svg ref={(node) => { skies.current[index] = node; }} viewBox="0 0 200 160" aria-hidden="true">
                  {[0, 1].map((layer) => <path key={layer} className={styles.glow} d={thing.lines.map(([a, b]) => `M${thing.stars[a]}L${thing.stars[b]}`).join('')} />)}
                  {thing.lines.map(([a, b]) => <line key={`${a}-${b}`} x1={thing.stars[a][0]} y1={thing.stars[a][1]} x2={thing.stars[b][0]} y2={thing.stars[b][1]} pathLength={1} data-on={(lit > a && lit > b) || undefined} />)}
                  {thing.stars.map(([x, y], star) => (
                    <g key={star} transform={`translate(${x} ${y})`} data-on={lit > star || undefined} style={{ '--late': `${(star % 5) * 0.5}s` } as CSSProperties}><circle r="1.9" /><path d={TWINKLE} /></g>
                  ))}
                  {COMING.map((coming, n) => coming.thing === index && <circle key={n} ref={(node) => { sparks.current[n] = node; }} className={styles.spark} r="2.4" />)}
                </svg>
                <p><b>{thing.name}</b><span key={String(done)}>{done ? thing.done : thing.left}</span></p>
              </li>
            );
          })}
        </ul>
      </div>
    </section>
  );
}

export function PileSection(props: { id?: string; className?: string }) {
  return <Screens wide={<PileWide {...props} />} hand={<HandPile {...props} />} />;
}
