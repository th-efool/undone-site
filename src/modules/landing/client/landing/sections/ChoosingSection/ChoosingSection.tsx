'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import type { CSSProperties } from 'react';
import clsx from 'clsx';
import { Play } from 'lucide-react';
import { MOMENTS, OPEN, PIECES, places } from './pieces';
import { Screens } from '../Screens';
import { HandChoosing } from './HandChoosing';
import styles from './ChoosingSection.module.css';

/** When the pile stirs, and when the right one comes, in milliseconds after a moment begins. */
const BEATS = [350, 1150, 1950, 2900];
const HOLD = 4600;

function ChoosingWide({ id = 'why-the-feed', className }: { id?: string; className?: string }) {
  const root = useRef<HTMLElement>(null);
  const timers = useRef<number[]>([]);
  const [{ at, step }, setNow] = useState({ at: 0, step: OPEN });
  const seats = places(MOMENTS[at], step);

  const stop = useCallback(() => { timers.current.forEach(window.clearTimeout); timers.current = []; }, []);
  const play = useCallback((from: number, onward: boolean) => {
    stop();
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) { setNow({ at: from, step: OPEN }); return; }
    const last = onward ? MOMENTS.length - 1 : from;
    for (let index = from; index <= last; index++) {
      const start = (index - from) * (BEATS[OPEN - 1] + HOLD);
      [0, ...BEATS].forEach((beat, n) => timers.current.push(window.setTimeout(() => setNow({ at: index, step: n }), start + beat)));
    }
  }, [stop]);

  // It lives through all four moments once by itself. A click takes over.
  useEffect(() => {
    const node = root.current;
    if (!node || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const seen = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) return;
      seen.disconnect();
      play(0, true);
    }, { threshold: 0.45 });
    seen.observe(node);
    return () => { seen.disconnect(); stop(); };
  }, [play, stop]);

  return (
    <section ref={root} id={id} aria-labelledby={`${id}-heading`} className={clsx(styles.section, className)} data-moment={MOMENTS[at].id} data-open={step === OPEN || undefined}>
      {MOMENTS.map(({ id: key }) => <i key={key} className={styles.air} data-air={key} />)}

      <div className={styles.copy}>
        <p className={styles.ask}>Ten minutes free. Nine spent choosing.</p>
        <h2 id={`${id}-heading`}>Here, she just presses play. <em>And it’s just what she needed.</em></h2>
        <div className={styles.moments} role="group" aria-label="Pick a moment">
          {MOMENTS.map((option, index) => (
            <button key={option.id} type="button" aria-pressed={index === at} onClick={() => play(index, false)}>{option.name}</button>
          ))}
        </div>
      </div>

      <div className={styles.stage} aria-hidden="true">
        <i className={styles.halo} /><i className={styles.rug} />
        <div className={styles.world}>
          <ul>
            {PIECES.map((piece, index) => (
              <li
                key={piece.title}
                data-ring={seats[index].ring}
                data-done={seats[index].done || undefined}
                style={{ '--angle': `${seats[index].angle}deg`, '--x': index % 5, '--y': Math.floor(index / 5), '--late': `${((index * 7) % 20) * 12}ms` } as CSSProperties}
              >
                <i><b /></i>
              </li>
            ))}
          </ul>
          {MOMENTS.map(({ id: key }) => (
            // eslint-disable-next-line @next/next/no-img-element -- a plane in the 3D scene, already the right size
            <img key={key} className={styles.her} data-her={key} src={`/images/landing/after/home-${key}.webp`} alt="" loading="lazy" />
          ))}
        </div>
        {MOMENTS.map(({ id: key, orders }) => {
          const { title, kind, minutes } = PIECES[orders[2][0]];
          return (
            <div key={key} className={styles.pick} data-pick={key} style={{ backgroundImage: `url(/images/landing/after/pick-${key}.webp)` }}>
              <b><Play fill="currentColor" /></b>
              <p><strong>{title}</strong><span>{kind}, {minutes} min</span></p>
            </div>
          );
        })}
      </div>

      <div className={styles.feels}>
        {MOMENTS.map(({ id: key, feels }, index) => <p key={key} data-on={(index === at && step === OPEN) || undefined}>{feels}</p>)}
      </div>
    </section>
  );
}

export function ChoosingSection(props: { id?: string; className?: string }) {
  return <Screens wide={<ChoosingWide {...props} />} hand={<HandChoosing {...props} />} />;
}
