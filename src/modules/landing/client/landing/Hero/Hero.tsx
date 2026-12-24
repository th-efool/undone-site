'use client';

import { useRef } from 'react';
import type { CSSProperties, PointerEvent } from 'react';
import { motion, useScroll, useSpring, useTransform } from 'framer-motion';
import { useTheme } from '@/src/client/hooks/useTheme';
import { HeaderNav } from './components/HeaderNav';
import { CentralInterface } from './components/CentralInterface';
import { FeaturedCohortsStrip } from './components/FeaturedCohortsStrip';
import { Curtain } from './Curtain';
import { useWorlds } from './useWorlds';
import { WORLDS } from './worlds';
import styles from './Hero.module.css';

/** Small things adrift in each world: stars, bubbles, sand, notes. They keep to the sides, clear of the words. */
const ADRIFT = Array.from({ length: 16 }, (_, i) => ({
  '--x': `${(i % 2 ? 73 : 0) + ((i * 11 + 3) % 27)}%`,
  '--y': `${(i * 23 + 9) % 74}%`,
  '--s': `${0.6 + ((i * 7) % 10) / 10}`,
  '--d': `${-((i * 13) % 17)}s`,
}) as CSSProperties);

const still = { stiffness: 60, damping: 18, mass: 0.6 };

export function Hero() {
  useTheme(); // Always light here, also when somebody arrives from a dark page.
  const { root, at, was, held, arrived, typed, choose, follow } = useWorlds();
  const { tone } = WORLDS[at];

  // The painting leans away from the pointer and she leans further, so the picture has depth.
  const px = useSpring(0, still);
  const py = useSpring(0, still);
  const farX = useTransform(px, (v) => v * -14);
  const nearX = useTransform(px, (v) => v * -38);
  const nearY = useTransform(py, (v) => v * -16);
  const lean = (event: PointerEvent<HTMLDivElement>) => {
    if (event.pointerType !== 'mouse' || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    px.set(event.clientX / window.innerWidth - 0.5);
    py.set(event.clientY / window.innerHeight - 0.5);
  };
  // Leaving, the world sinks more slowly than the page.
  const frame = useRef<HTMLDivElement>(null);
  const { scrollYProgress } = useScroll({ target: frame, offset: ['start start', 'end start'] });
  const sink = useTransform(scrollYProgress, [0, 1], ['0%', '16%']);

  /** The new world opens from under the finger, because that is where the eye is. */
  const enter = (index: number, button: HTMLElement) => {
    const [hero, place] = [frame.current!.getBoundingClientRect(), button.getBoundingClientRect()];
    frame.current!.style.setProperty('--from', `${Math.round(place.left + place.width / 2 - hero.left)}px ${Math.round(place.top + place.height / 2 - hero.top)}px`);
    choose(index);
  };

  /** A picture that failed counts as arrived too: the sky behind it is still there. */
  const here = (index: number) => ({ onLoad: () => arrived(index), onError: () => arrived(index) });

  return (
    <div ref={frame} id="hero" className={styles.heroWrapper} data-tone={tone} data-at={WORLDS[at].id} onPointerMove={lean}>
      {/* First, or a slow phone shows a bare header before it. */}
      <Curtain />
      <motion.div className={styles.worlds} style={{ y: sink }} aria-hidden="true">
        {WORLDS.map(({ id }, index) => (
          <div key={id} className={styles.world} data-world={id} data-state={index === at ? (was === null ? 'first' : 'on') : index === was ? 'was' : undefined}>
            <motion.div className={styles.scene} style={{ x: farX }}>
              {held.includes(index) && <picture>
                <source media="(max-aspect-ratio: 11/10)" type="image/avif" srcSet={`/images/landing/hand/world-${id}.avif`} />
                <source media="(max-aspect-ratio: 11/10)" srcSet={`/images/landing/hand/world-${id}.webp`} />
                <img src={`/images/landing/worlds/${id}.webp`} alt="" fetchPriority={index === 0 ? 'high' : 'low'} decoding="async" {...here(index)} />
              </picture>}
            </motion.div>
            <div className={styles.adrift}>
              {ADRIFT.map((place, n) => <i key={n} style={place}>{id === 'music' ? '♪♫♩'[n % 3] : null}</i>)}
            </div>
            <motion.div className={styles.her} style={{ x: nearX, y: nearY }}>
              {held.includes(index) && <picture>
                <source type="image/avif" srcSet={`/images/landing/worlds/her-${id}.avif`} />
                <img src={`/images/landing/worlds/her-${id}.webp`} alt="" fetchPriority={index === 0 ? 'high' : 'low'} decoding="async" {...here(index)} />
              </picture>}
            </motion.div>
          </div>
        ))}
      </motion.div>

      <HeaderNav onDark={tone === 'dark'} />
      <div ref={root} className={styles.middle} id="explore">
        <CentralInterface at={at} typed={typed} onChoose={enter} onType={follow} />
      </div>
      <div className={styles.quests}>
        <p>or fall down one with other people</p>
        <FeaturedCohortsStrip />
      </div>
    </div>
  );
}
