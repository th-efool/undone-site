'use client';

import { useEffect, useRef, useState } from 'react';
import type { CSSProperties } from 'react';
import clsx from 'clsx';
import { Timer } from 'lucide-react';
import styles from './NeighboursSection.module.css';

type Way = 'same' | 'talk' | 'room';

/**
 * The twelve windows of the painting, left to right and top to bottom. The four with telescopes are one group of
 * friends learning about space; `says` is what they write in the group chat. Everyone else has a goal in the study room.
 */
const WINDOWS: { says?: string; goal?: string }[] = [
  { goal: 'Learning one song' },
  { says: 'The black hole one!!' },
  { goal: 'Better bread' },
  { goal: 'Painting trees' },
  { says: 'Why is it orange?' },
  { goal: 'Chess openings' },
  { goal: 'Chapter two' },
  { says: 'Hot gas, spinning' },
  { goal: 'Keep ferns alive' },
  { says: 'No spoilers, I’m behind!' },
  { goal: 'Left hand only' },
  { goal: 'Exam on Friday' },
];
const WAYS: { id: Way; name: string; line: string }[] = [
  { id: 'same', name: 'Learn the same thing', line: 'Send your friends a link. Everyone gets the same videos and chapters, and enjoys them whenever they have a minute.' },
  { id: 'talk', name: 'Help each other', line: 'You share one group chat. If something makes no sense, ask. Someone has just been there.' },
  { id: 'room', name: 'Stay on track', line: 'Learning different things? Meet in an online study room. One timer runs for everyone, so nobody drifts off.' },
];

/** One timer for the whole building. */
function SharedTimer() {
  const [left, setLeft] = useState(24 * 60 + 12);
  useEffect(() => {
    const tick = window.setInterval(() => setLeft((old) => (old > 0 ? old - 1 : 25 * 60)), 1000);
    return () => window.clearInterval(tick);
  }, []);
  return <b className={styles.timer} aria-hidden="true"><Timer />{Math.floor(left / 60)}:{String(left % 60).padStart(2, '0')}</b>;
}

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

export function NeighboursSection({ id = 'community', className }: { id?: string; className?: string }) {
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
