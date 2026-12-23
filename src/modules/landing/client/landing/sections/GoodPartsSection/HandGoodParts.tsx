'use client';

import { useEffect, useState } from 'react';
import type { CSSProperties } from 'react';
import clsx from 'clsx';
import { Play, RotateCcw } from 'lucide-react';
import { triggerHaptic } from '@/src/client/utils/haptics';
import { useSweep } from '../useSweep';
import { REEL, ROWS, clockAt } from './hall';
import styles from './HandGoodParts.module.css';

/** What the long video had in it all along. Big enough to look at, and pushed along with a thumb. */
const PARTS = [
  { title: 'Standing beside a black hole', minutes: 7, image: 'day/clip-blackhole' },
  { title: 'The storm bigger than Earth', minutes: 5, image: 'after/pick-rotten' },
  { title: 'How far away is a star?', minutes: 6, image: 'day/clip-distance' },
  { title: 'How a galaxy holds together', minutes: 9, image: 'after/pick-sunday' },
  { title: 'Listening for someone else', minutes: 9, image: 'after/pick-sleep' },
];

export function HandGoodParts({ id = 'good-parts', className }: { id?: string; className?: string }) {
  const { root, value, drag } = useSweep(1, [{ to: 1, ms: 7600 }], 0);
  const atEnd = value > 0.995;
  const [undone, setUndone] = useState(true);
  // Alone with the best part for a moment, then the film opens into all its good parts and everyone is back.
  useEffect(() => {
    const timer = window.setTimeout(() => setUndone(atEnd), atEnd ? 2000 : 0);
    return () => window.clearTimeout(timer);
  }, [atEnd]);
  const open = atEnd && undone;
  const scene = REEL.find(({ until }) => value < until)!;

  return (
    <section id={id} aria-labelledby={`${id}-heading`} className={clsx(styles.section, className)}>
      <div ref={root} className={styles.hall} data-undone={open || undefined} style={{ '--t': value } as CSSProperties}>
        <div className={styles.copy}>
          <h2 id={`${id}-heading`} data-on={!open || undefined}>The best part is an hour in. <em>By then, everyone’s left.</em></h2>
          <p data-on={open || undefined}>So start <em>at the good part.</em></p>
        </div>

        <div className={styles.seats} aria-hidden="true">
          {ROWS.map((row, line) => (
            <div key={line} style={{ '--line': line } as CSSProperties}>
              {row.slice(0, 7 - line * 2).map(({ who, goes, side }, seat) => (
                <span key={seat} data-gone={(!open && value > goes) || undefined} style={{ '--who': who, '--side': side, '--late': `${((seat * 5 + line * 3) % 11) * 70}ms` } as CSSProperties}><i /><b /></span>
              ))}
            </div>
          ))}
        </div>

        <div className={styles.screen} aria-hidden="true">
          <i style={{ backgroundImage: `url(/images/landing/day/${scene.image}.webp)` }} />
          <p>{scene.says}</p>
        </div>
        <ul className={styles.rail} tabIndex={open ? 0 : -1} aria-label="The good parts" aria-hidden={!open}>
          {PARTS.map(({ title, minutes, image }, index) => (
            <li key={title} style={{ backgroundImage: `url(/images/landing/${image}.webp)`, '--n': index } as CSSProperties}>
              <Play fill="currentColor" aria-hidden="true" /><b>{title}</b>{minutes} min
            </li>
          ))}
        </ul>

        <div className={styles.dock}>
          <div data-on={!open || undefined}>
            <span>{clockAt(value)}</span>
            <input type="range" min={0} max={100} value={Math.round(value * 100)} onChange={(event) => drag(Number(event.target.value) / 100)} disabled={open} aria-label="Play the long video" aria-valuetext={clockAt(value)} />
          </div>
          <p data-on={open || undefined}>It’s all here, a few minutes at a time.</p>
          <button type="button" onClick={() => { triggerHaptic('light'); if (open) drag(0); else { drag(1); setUndone(true); } }}>
            {open ? <><RotateCcw aria-hidden="true" />Watch it the long way</> : <><Play fill="currentColor" aria-hidden="true" />Skip to the good part</>}
          </button>
        </div>
      </div>
    </section>
  );
}
