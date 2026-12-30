/* eslint-disable @next/next/no-img-element */
'use client';

import { useEffect, useMemo, useRef, type CSSProperties, type PointerEvent } from 'react';
import { litTopics, type MapCohort } from '../../lib/catalog';
import { TOPICS, WILD, type Topic } from '@/src/modules/feed-home/shared/explore/topics';
import { TornEdge } from './TornEdge';
import styles from './World.module.css';

const ART = '/images/explore/world/';

/** 0, 1, -1, 2, -2 … so the first places sit at the top of the globe. */
const slot = (index: number) => (index % 2 ? (index + 1) / 2 : -index / 2);

export function World({ cohorts, onPick }: { cohorts: MapCohort[]; onPick: (topic: Topic) => void }) {
  const world = useRef<HTMLDivElement>(null);
  const motion = useRef({ angle: 0, speed: 0, dragX: null as number | null, travelled: 0, hover: false, lean: 0 });

  const places = useMemo(() => {
    const lit = litTopics(cohorts);
    const litIds = new Set(lit.map((entry) => entry.topic.id));
    const unlit = TOPICS.filter((topic) => !litIds.has(topic.id)).map((topic) => ({ topic, count: 0 }));
    const all = [...lit, ...unlit];
    return all.length > TOPICS.length || litIds.has(WILD.id) ? all : all.slice(0, TOPICS.length);
  }, [cohorts]);

  useEffect(() => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    let frame = 0;
    let last = 0;
    let elapsed = 0;
    const gap = 360 / places.length;
    // Phones show fewer places at once, so the globe drifts less there.
    const reach = window.matchMedia('(max-width: 768px)').matches ? 0.005 : 0.02;
    const tick = (time: number) => {
      const state = motion.current;
      const step = last ? Math.min(3, (time - last) / 16.7) : 1;
      last = time;
      elapsed += step * 16.7;
      state.lean += ((Math.max(-14, Math.min(14, -state.speed * 9)) - state.lean) * 0.16) * step;
      world.current?.style.setProperty('--lean', `${state.lean.toFixed(2)}deg`);
      if (state.dragX !== null) state.speed *= 0.8 ** step; // A pointer that rests has no speed left to throw with.
      if (state.dragX === null && world.current) {
        // Drifts back and forth, so the places that have cohorts stay in view.
        const drift = state.hover ? 0 : Math.cos(elapsed / 9000) * reach;
        state.angle += (state.speed + drift) * step;
        state.speed *= 0.965 ** step;
        // Nearly at rest after a throw: it comes to lie with a place on top.
        if (Math.abs(state.speed) > 0.004 && Math.abs(state.speed) < 0.16) state.speed += (Math.round(state.angle / gap) * gap - state.angle) * 0.004 * step;
        world.current.style.transform = `rotate(${state.angle}deg)`;
      }
      frame = requestAnimationFrame(tick);
    };
    const observer = new IntersectionObserver(([entry]) => {
      cancelAnimationFrame(frame);
      last = 0;
      if (entry.isIntersecting) frame = requestAnimationFrame(tick);
    });
    if (world.current) observer.observe(world.current);
    return () => { observer.disconnect(); cancelAnimationFrame(frame); };
  }, [places.length]);

  const onPointerMove = (event: PointerEvent<HTMLDivElement>) => {
    const state = motion.current;
    if (state.dragX === null) return;
    const dx = event.clientX - state.dragX;
    state.dragX = event.clientX;
    state.travelled += Math.abs(dx);
    if (state.travelled > 6 && !event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.setPointerCapture(event.pointerId);
    const turn = (dx / event.currentTarget.offsetWidth) * 115;
    state.speed = state.speed * 0.4 + turn * 0.6;
    state.angle += turn;
    event.currentTarget.style.transform = `rotate(${state.angle}deg)`;
  };
  const release = () => { motion.current.dragX = null; };

  return (
    <div className={styles.stage}>
      <div className={styles.sky}>
        <img data-essential className={styles.cloudA} src={`${ART}o-cloud2.webp`} alt="" /><img data-essential className={styles.cloudB} src={`${ART}o-cloud1.webp`} alt="" />
        <img data-essential className={styles.balloon} src={`${ART}o-balloon.webp`} alt="" />
        <div
          ref={world} className={styles.world}
          onPointerDown={(event) => { Object.assign(motion.current, { dragX: event.clientX, travelled: 0, speed: 0 }); }}
          onPointerMove={onPointerMove} onPointerUp={release} onPointerCancel={release}
          onPointerEnter={() => { motion.current.hover = true; }}
          onPointerLeave={() => { motion.current.hover = false; }}
        >
          <img data-essential className={styles.disc} src={`${ART}globe.webp`} alt="" draggable={false} fetchPriority="high" />
          {places.map(({ topic, count }, index) => (
            <div key={topic.id} className={styles.place} style={{ transform: `rotate(${(slot(index) * 360) / places.length}deg)` }}>
              <button
                type="button"
                aria-label={count ? `${topic.label}, ${count} ${count === 1 ? 'cohort' : 'cohorts'}` : `${topic.label}, nothing here yet`}
                onClick={() => { if (motion.current.travelled <= 6) onPick(topic); }}
              >
                <span className={styles.label}>{topic.label}</span>
                <img data-essential={index < 5 || undefined} src={topic.landmark} alt="" draggable={false} style={{ '--tilt': `${(index % 3) - 1}deg` } as CSSProperties} />
              </button>
            </div>
          ))}
        </div>
      </div>
      <TornEdge side="bottom" seed={5} />
    </div>
  );
}
