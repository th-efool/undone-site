'use client';

import { useCallback, useEffect, useRef } from 'react';
import clsx from 'clsx';
import { useMotionValueEvent, useScroll, useSpring } from 'framer-motion';
import { glideTo, restsOf } from '../../pace/cadence';
import { Screens } from '../Screens';
import { Cinema } from './Cinema';
import type { CinemaHandle } from './Cinema';
import { HandGoodParts } from './HandGoodParts';
import { LAST, READY, TIMES } from './hall';
import styles from './GoodPartsSection.module.css';

const CADENCE = restsOf(READY.map((beat, index) => [beat / LAST, TIMES[index]]));
const still = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

function GoodPartsWide({ id = 'good-parts', className }: { id?: string; className?: string }) {
  const track = useRef<HTMLElement>(null);
  const hall = useRef<CinemaHandle>(null);
  const at = useRef(0);
  const paint = useCallback((p: number) => { at.current = p * LAST; hall.current?.paint(at.current); }, []);

  const { scrollYProgress } = useScroll({ target: track, offset: ['start start', 'end end'] });
  const smooth = useSpring(scrollYProgress, { stiffness: 900, damping: 48, mass: 0.35 });
  useMotionValueEvent(smooth, 'change', (p) => { if (!still()) paint(p); });
  useEffect(() => {
    const frame = requestAnimationFrame(() => paint(still() ? 0 : smooth.get()));
    return () => cancelAnimationFrame(frame);
  }, [paint, smooth]);

  const step = (by: 1 | -1) => {
    const node = track.current!;
    const here = READY.reduce((best, beat, index) => (Math.abs(beat - at.current) < Math.abs(READY[best] - at.current) ? index : best), 0);
    const p = READY[Math.min(READY.length - 1, Math.max(0, here + by))] / LAST;
    if (still()) paint(p);
    else glideTo(node.getBoundingClientRect().top + window.scrollY + p * (node.offsetHeight - window.innerHeight));
  };

  return (
    <section ref={track} id={id} {...CADENCE} aria-labelledby={`${id}-heading`} className={clsx(styles.wide, className)}>
      <Cinema ref={hall} id={id} onStep={step} />
    </section>
  );
}

export function GoodPartsSection(props: { id?: string; className?: string }) {
  return <Screens wide={<GoodPartsWide {...props} />} hand={<HandGoodParts {...props} />} />;
}
