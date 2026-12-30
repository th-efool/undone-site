'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import type { CSSProperties } from 'react';
import clsx from 'clsx';
import { Check, ChevronRight, Play, X } from 'lucide-react';
import { triggerHaptic } from '@/src/client/utils/haptics';
import { pullOff } from '@/src/client/feel/pullOff';
import { OnPlay } from './OnPlay';
import { MOMENTS } from './pieces';
import styles from './HandChoosing.module.css';

/** How long a moment waits for your thumb before it presses play for you. */
const WAIT = 2400;

/** One evening to a screen. You push them along sideways, and press the only button there is. */
export function HandChoosing({ id = 'why-the-feed', className }: { id?: string; className?: string }) {
  const rail = useRef<HTMLDivElement>(null);
  const cards = useRef<(HTMLDivElement | null)[]>([]);
  const [at, setAt] = useState(0);
  const [here, setHere] = useState(false);
  const [played, setPlayed] = useState<number[]>([]);
  const play = useCallback((index: number) => {
    const card = cards.current[index];
    if (card) {
      card.getAnimations?.().forEach((a) => a.cancel());
      card.style.transform = '';
      card.style.opacity = '';
    }
    setPlayed((old) => (old.includes(index) ? old : [...old, index]));
  }, []);
  const unplay = useCallback((index: number) => {
    const card = cards.current[index];
    if (card) {
      card.getAnimations?.().forEach((a) => a.cancel());
      card.style.transform = '';
      card.style.opacity = '';
    }
    setPlayed((old) => old.filter((i) => i !== index));
  }, []);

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
        <h2 id={`${id}-heading`}>Undone chooses for her. <em>And it has its reasons.</em></h2>
      </div>
      <div data-stop="" className={styles.frame}>
        <div ref={rail} className={styles.rail}>
          {MOMENTS.map((moment, index) => {
            const { id: key, name, why } = moment;
            return (
              <article key={key} className={styles.page} data-moment={key} data-played={played.includes(index) || undefined}>
                {/* eslint-disable-next-line @next/next/no-img-element -- already the right size for a phone */}
                <img src={`/images/landing/hand/home-${key}.webp`} alt="" width={864} height={1536} loading="lazy" decoding="async" draggable={false} />
                <h3>{name}</h3>
                <button type="button" className={styles.play} aria-label={`Press play: ${name}`} tabIndex={index === at && !played.includes(index) ? 0 : -1} onClick={() => { triggerHaptic('medium'); play(index); }}><Play fill="currentColor" aria-hidden="true" /></button>
                <div
                  ref={(node) => { cards.current[index] = node; }}
                  className={styles.card}
                  aria-hidden={!played.includes(index)}
                  onPointerDown={(event) => {
                    if (!played.includes(index) || (event.target as HTMLElement).closest('button, a')) return;
                    pullOff(event, () => unplay(index));
                  }}
                >
                  <button
                    type="button"
                    className={styles.dismiss}
                    aria-label={`Replay ${name}`}
                    tabIndex={index === at && played.includes(index) ? 0 : -1}
                    onClick={() => { triggerHaptic('light'); unplay(index); }}
                  ><X size={16} aria-hidden="true" /></button>
                  <div className={styles.screen}><OnPlay moment={moment} on={played.includes(index)} /></div>
                  <ul className={styles.why} aria-label="Why this one">{why.map(({ says, tick }) => <li key={tick}><Check aria-hidden="true" />{says}</li>)}</ul>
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
