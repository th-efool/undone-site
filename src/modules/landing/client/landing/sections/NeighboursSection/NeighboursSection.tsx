'use client';

import { useEffect, useRef, useState } from 'react';
import type { CSSProperties } from 'react';
import clsx from 'clsx';
import { SharedTimer } from './SharedTimer';
import { WAYS, WINDOWS } from './windows';
import type { Way } from './windows';
import { Screens } from '../Screens';
import { HandNeighbours } from './HandNeighbours';
import styles from './NeighboursSection.module.css';

/** A string of light through the windows of one cohort, for a wall of `columns`. */
function thread(columns: number): string {
  const at = (index: number) => `${(index % columns) * 100 + 50} ${Math.floor(index / columns) * 98 + 49}`;
  return `M${at(4)} L${at(1)} L${at(7)} L${at(9)} Z`;
}

/** The light runs over the wall and behind the windows, never across anyone's face. */
function Thread({ columns, className }: { columns: 3 | 4; className: string }) {
  const rows = WINDOWS.length / columns;
  const mask = `thread-${columns}`;
  return (
    <svg className={clsx(styles.thread, className)} viewBox={`0 0 ${columns * 100} ${rows * 98}`} preserveAspectRatio="none" aria-hidden="true">
      <mask id={mask} maskUnits="userSpaceOnUse" x="0" y="0" width={columns * 100} height={rows * 98}>
        <rect width="100%" height="100%" fill="#fff" />
        {WINDOWS.map((_, index) => <rect key={index} x={(index % columns) * 100 + 11.5} y={Math.floor(index / columns) * 98 + 6} width="78" height="86.5" fill="#000" />)}
      </mask>
      <g mask={`url(#${mask})`}><path pathLength={1} d={thread(columns)} /></g>
    </svg>
  );
}

function NeighboursWide({ id = 'community', className }: { id?: string; className?: string }) {
  const house = useRef<HTMLDivElement>(null);
  const [way, setWay] = useState<Way>('same');
  const [home, setHome] = useState(false);
  const chosen = useRef(false);

  // The lights come on as the building arrives, then it shows the three ways once and stops.
  useEffect(() => {
    const node = house.current;
    if (!node) return;
    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const timers: number[] = [];
    const seen = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) return;
      seen.disconnect();
      setHome(true);
      if (still) return;
      (['talk', 'room', 'same'] as const).forEach((next, index) => {
        timers.push(window.setTimeout(() => { if (!chosen.current) setWay(next); }, 5200 * (index + 1)));
      });
    }, { rootMargin: '0px 0px -35% 0px' });
    seen.observe(node);
    return () => { seen.disconnect(); timers.forEach(clearTimeout); };
  }, []);

  const choose = (next: Way) => { chosen.current = true; setWay(next); };

  return (
    <section id={id} aria-labelledby={`${id}-heading`} className={clsx(styles.section, className)}>
      <div className={styles.frieze}>
        <div>
          <p className={styles.ask}>Nobody skips the gym when a friend is waiting.</p>
          <h2 id={`${id}-heading`}>Some things stick <em>better with friends.</em></h2>
          <p className={styles.reason}>Somebody to laugh with, somebody to ask, and somebody to catch up with.</p>
        </div>
        <div className={styles.pick}>
          <div className={styles.ways} role="group" aria-label="What friends can do together">
            {WAYS.map(({ id: key, name }) => <button key={key} type="button" aria-pressed={way === key} onClick={() => choose(key)}>{name}</button>)}
          </div>
          <p className={styles.what}>{WAYS.find(({ id: key }) => key === way)!.line}{way === 'room' && <SharedTimer />}</p>
        </div>
      </div>

      <div ref={house} className={styles.house} data-way={way} data-home={home || undefined}>
        {WINDOWS.map((window, index) => (
          <button
            key={index}
            type="button"
            tabIndex={-1}
            className={styles.window}
            data-lit={(home && (window.goal ? way === 'room' : way !== 'room')) || undefined}
            data-chat={way === 'talk' || undefined}
            aria-hidden="true"
            onClick={() => choose(window.goal ? 'room' : way === 'same' ? 'talk' : 'same')}
            style={{ '--col': index % 4, '--row': Math.floor(index / 4), '--turn': (index * 5) % 12 } as CSSProperties}
          >
            <i /><span key={way}>{way === 'same' && !window.goal ? 'Space' : window.goal ?? window.says}</span>
          </button>
        ))}
        <Thread columns={4} className={styles.wide} />
        <Thread columns={3} className={styles.tall} />
      </div>
      <i className={styles.pavement} />
    </section>
  );
}

export function NeighboursSection(props: { id?: string; className?: string }) {
  return <Screens wide={<NeighboursWide {...props} />} hand={<HandNeighbours {...props} />} />;
}
