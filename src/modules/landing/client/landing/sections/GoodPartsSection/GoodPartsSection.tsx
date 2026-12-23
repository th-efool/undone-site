'use client';

import { useEffect, useState } from 'react';
import type { CSSProperties } from 'react';
import clsx from 'clsx';
import { Play, RotateCcw } from 'lucide-react';
import { useSweep } from '../useSweep';
import styles from './GoodPartsSection.module.css';

/** The film as it goes on. It gets good at the very end. */
const REEL = [
  { until: 0.2, image: 'clip-light', says: '“Before we begin, a little about me.”' },
  { until: 0.45, image: 'clip-light', says: '“So. What do we mean when we say ‘space’?”' },
  { until: 0.68, image: 'clip-light', says: '“Which brings us back to slide nine.”' },
  { until: 0.9, image: 'clip-light', says: '“I’ll skip this bit. Actually, no, I won’t.”' },
  { until: 2, image: 'clip-blackhole', says: '“And this is what you’d see, falling in.”' },
];
/** Rows from the screen back to us. `who` is a place in `audience.webp`, `goes` is when they have had enough. */
const ROWS = [
  [2, 7, 10, 0, 5, 8, 1, 9, 4, 3],
  [6, 1, 3, 9, 4, 2, 10, 5, 7],
  [5, 0, 8, 7, 1, 6, 3],
].map((row, line) => row.map((who, seat) => ({ who, goes: 0.1 + (((seat * 5 + line * 3) % 11) / 11) * 0.74, side: seat < row.length / 2 ? -1 : 1 })));

/** 0:00 to 1:12:40. */
function clockAt(value: number): string {
  const seconds = Math.round(value * 4360);
  return `${Math.floor(seconds / 3600)}:${String(Math.floor(seconds / 60) % 60).padStart(2, '0')}:${String(seconds % 60).padStart(2, '0')}`;
}

export function GoodPartsSection({ id = 'good-parts', className }: { id?: string; className?: string }) {
  const { root, value, drag } = useSweep(1, [{ to: 1, ms: 7600 }], 0);
  const atEnd = value > 0.995;
  const [opened, setOpened] = useState(true);
  // Alone with the best part for a moment, then the film opens up into all its good parts and everyone is back.
  useEffect(() => {
    const timer = window.setTimeout(() => setOpened(atEnd), atEnd ? 2400 : 0);
    return () => window.clearTimeout(timer);
  }, [atEnd]);
  const undone = atEnd && opened;
  const scene = REEL.find(({ until }) => value < until)!;

  return (
    <section id={id} aria-labelledby={`${id}-heading`} className={clsx(styles.section, className)}>
      <div ref={root} className={styles.hall} data-undone={undone || undefined} style={{ '--t': value } as CSSProperties}>
        <div className={styles.copy}>
          <h2 id={`${id}-heading`} data-on={!undone || undefined}>The best part is an hour in. <em>By then, everyone’s left.</em></h2>
          <p className={styles.answer} data-on={undone || undefined}>So start <em>at the good part.</em></p>
        </div>

        <div className={styles.screen} aria-hidden="true">
          <i className={styles.film} style={{ backgroundImage: `url(/images/landing/day/${scene.image}.webp)` }} />
          <p>{scene.says}</p>
          <ul>{Array.from({ length: 20 }, (_, index) => <li key={index} style={{ '--x': index % 5, '--y': Math.floor(index / 5), '--late': `${((index * 7) % 20) * 26}ms` } as CSSProperties}><i /></li>)}</ul>
        </div>

        <div className={styles.controls}>
          <span>{clockAt(value)}</span>
          <input type="range" min={0} max={100} value={Math.round(value * 100)} onChange={(event) => drag(Number(event.target.value) / 100)} aria-label="Play the long video" aria-valuetext={clockAt(value)} />
          <button type="button" onClick={() => { if (undone) { drag(0); } else { drag(1); setOpened(true); } }}>
            {undone ? <><RotateCcw aria-hidden="true" />Watch it the long way</> : <><Play fill="currentColor" aria-hidden="true" />Skip to the good part</>}
          </button>
        </div>
        <p className={styles.note} data-on={undone || undefined}>Once you’ve seen the good part, you want the rest. It’s all here, a few minutes at a time.</p>

        <div className={styles.seats} aria-hidden="true">
          {ROWS.map((row, line) => (
            <div key={line} style={{ '--n': row.length, '--line': line } as CSSProperties}>
              {row.map(({ who, goes, side }, seat) => (
                <span key={seat} data-gone={(!undone && value > goes) || undefined} style={{ '--who': who, '--side': side, '--late': `${((seat * 5 + line * 3) % 11) * 70}ms` } as CSSProperties}><i /><b /></span>
              ))}
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
