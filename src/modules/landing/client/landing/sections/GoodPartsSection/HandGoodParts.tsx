'use client';

import { useCallback, useEffect, useRef } from 'react';
import type { CSSProperties } from 'react';
import clsx from 'clsx';
import { useMotionValueEvent, useScroll } from 'framer-motion';
import { triggerHaptic } from '@/src/client/utils/haptics';
import { Cinema } from './Cinema';
import type { CinemaHandle } from './Cinema';
import { READY, TIMES } from './hall';
import styles from './GoodPartsSection.module.css';

const END = READY.length - 1;
const still = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/** The same hall in the hand. One swipe is one scene, which plays by itself; whoever swipes ahead sees it hurry, never skip. */
export function HandGoodParts({ id = 'good-parts', className }: { id?: string; className?: string }) {
  const track = useRef<HTMLElement>(null);
  const hall = useRef<CinemaHandle>(null);
  const play = useRef({ beat: READY[0], to: 0, frame: 0, last: 0 });

  const run = useCallback(() => {
    const at = play.current;
    if (at.frame) return;
    at.last = performance.now();
    at.frame = requestAnimationFrame(function tick(time) {
      const goal = READY[at.to];
      const way = Math.sign(goal - at.beat);
      const next = Math.max(1, READY.findIndex((beat) => beat > at.beat + (way > 0 ? 1e-6 : -1e-6)));
      const pace = (READY[next] - READY[next - 1]) / TIMES[next];
      const hurry = way < 0 || at.to > next ? 2.6 : 1;
      const move = Math.min(Math.abs(goal - at.beat), pace * hurry * Math.min(64, Math.max(0, time - at.last)));
      at.last = time;
      at.beat += way * move;
      hall.current?.paint(at.beat);
      at.frame = at.beat === goal ? 0 : requestAnimationFrame(tick);
    });
  }, []);
  useEffect(() => {
    const at = play.current;
    hall.current?.paint(at.beat);
    return () => { cancelAnimationFrame(at.frame); at.frame = 0; };
  }, []);

  const { scrollYProgress } = useScroll({ target: track, offset: ['start start', 'end end'] });
  useMotionValueEvent(scrollYProgress, 'change', (p) => {
    if (still()) return;
    play.current.to = Math.min(END, Math.max(0, Math.round(p * END)));
    run();
  });

  const step = (by: 1 | -1) => {
    const at = play.current;
    const next = Math.min(END, Math.max(0, at.to + by));
    triggerHaptic('light');
    if (still()) { at.to = next; at.beat = READY[next]; hall.current?.paint(at.beat); return; }
    const node = track.current!;
    window.scrollTo({ top: node.getBoundingClientRect().top + window.scrollY + (next / END) * (node.offsetHeight - window.innerHeight), behavior: 'smooth' });
  };

  return (
    <section ref={track} id={id} aria-labelledby={`${id}-heading`} className={clsx(styles.hand, className)} style={{ '--beats': END } as CSSProperties}>
      {READY.map((beat, index) => <span key={beat} data-stop="" className={styles.anchor} style={{ '--rest': index } as CSSProperties} aria-hidden="true" />)}
      <Cinema ref={hall} id={id} onStep={step} />
    </section>
  );
}
