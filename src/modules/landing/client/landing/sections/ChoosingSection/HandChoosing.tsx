'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import type { CSSProperties } from 'react';
import clsx from 'clsx';
import { ChevronRight, Play } from 'lucide-react';
import { triggerHaptic } from '@/src/client/utils/haptics';
import { MOMENTS, PIECES } from './pieces';
import styles from './HandChoosing.module.css';

/** How long a moment waits for your thumb before it presses play for you. */
const WAIT = 1500;

/** One evening to a screen. You push them along sideways, and press the only button there is. */
export function HandChoosing({ id = 'why-the-feed', className }: { id?: string; className?: string }) {
  const rail = useRef<HTMLDivElement>(null);
  const [at, setAt] = useState(0);
  const [here, setHere] = useState(false);
  const [played, setPlayed] = useState<number[]>([]);
  const play = useCallback((index: number) => setPlayed((old) => (old.includes(index) ? old : [...old, index])), []);

  useEffect(() => {
    const node = rail.current!;
    const seen = new IntersectionObserver(([entry]) => setHere(entry.isIntersecting), { threshold: 0.6 });
    seen.observe(node);
    const slide = () => setAt(Math.round(node.scrollLeft / node.clientWidth));
    node.addEventListener('scroll', slide, { passive: true });
    return () => { seen.disconnect(); node.removeEventListener('scroll', slide); };
  }, []);
  useEffect(() => {
    if (!here || played.includes(at)) return;
    const timer = window.setTimeout(() => play(at), WAIT);
    return () => window.clearTimeout(timer);
  }, [here, at, played, play]);

  const show = (index: number) => {
    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    rail.current!.scrollTo({ left: index * rail.current!.clientWidth, behavior: still ? 'instant' : 'smooth' });
  };

  return (
    <section id={id} aria-labelledby={`${id}-heading`} className={clsx(styles.section, className)}>
      <div data-stop="" className={styles.copy}>
        <p>Ten minutes free. Nine spent choosing.</p>
        <h2 id={`${id}-heading`}>Here, she just presses play. <em>And it’s just what she needed.</em></h2>
      </div>
      <div data-stop="" className={styles.frame}>
        <div ref={rail} className={styles.rail}>
          {MOMENTS.map(({ id: key, name, feels, orders }, index) => {
            const { title, kind, minutes } = PIECES[orders[2][0]];
            return (
              <article key={key} className={styles.page} data-moment={key} data-played={played.includes(index) || undefined}>
                {/* eslint-disable-next-line @next/next/no-img-element -- already the right size for a phone */}
                <img src={`/images/landing/hand/home-${key}.webp`} alt="" width={864} height={1536} loading="lazy" decoding="async" draggable={false} />
                <h3>{name}</h3>
                <button type="button" className={styles.play} aria-label={`Press play: ${name}`} tabIndex={index === at && !played.includes(index) ? 0 : -1} onClick={() => { triggerHaptic('medium'); play(index); }}><Play fill="currentColor" aria-hidden="true" /></button>
                <div className={styles.card} aria-hidden={!played.includes(index)}>
                  <i style={{ backgroundImage: `url(/images/landing/after/pick-${key}.webp)` }} />
                  <p><b>{title}</b><span>{kind}, {minutes} min</span></p>
                  <p className={styles.feels}>{feels}</p>
                </div>
              </article>
            );
          })}
        </div>
        <div className={styles.dots} role="group" aria-label="Pick a moment" data-dark={at === 1 || at === 2 || undefined}>
          {MOMENTS.map(({ id: key, name }, index) => <button key={key} type="button" aria-label={name} aria-pressed={index === at} onClick={() => show(index)} style={{ '--n': index } as CSSProperties}><i /></button>)}
        </div>
        {at < MOMENTS.length - 1 && <button type="button" className={styles.next} aria-label="Another moment" data-on={played.includes(at) || undefined} onClick={() => show(at + 1)}><ChevronRight aria-hidden="true" /></button>}
      </div>
    </section>
  );
}
