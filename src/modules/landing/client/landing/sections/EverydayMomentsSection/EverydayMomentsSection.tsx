'use client';

import React, { useEffect, useRef, useState } from 'react';
import Image from 'next/image';
import clsx from 'clsx';
import { m, useMotionValueEvent, useTransform } from 'framer-motion';
import {
  Crow,
  type CrowPose,
  type SkyTone,
  mapRange,
  useMinWidth,
  useReducedMotionPref,
  useSceneProgress,
} from '@/src/modules/landing/client/landing/system';
import styles from './EverydayMomentsSection.module.css';

export interface EverydayMomentsSectionProps {
  id?: string;
  className?: string;
}

interface DayStop {
  key: string;
  time: string;
  place: string;
  sky: SkyTone;
  photo: string;
  frame: string;
  part: number;
  title: string;
  minutes: number;
  crow?: CrowPose;
}

const TOTAL_PARTS = 22;

/* One ordinary day. Each time the app opens, the next part of the same course is waiting. */
const DAY: readonly DayStop[] = [
  {
    key: 'train',
    time: '8:10 am',
    place: 'On the train',
    sky: 'day',
    photo: '/images/landing/metro-ride.webp',
    frame: '/images/landing/player/lecture-intro.jpg',
    part: 2,
    title: 'What makes a system distributed',
    minutes: 7,
    crow: 'peek',
  },
  {
    key: 'coffee',
    time: '1:15 pm',
    place: 'Coffee',
    sky: 'day',
    photo: '/images/landing/coffee-break.webp',
    frame: '/images/landing/player/ten-min-hashing.jpg',
    part: 3,
    title: 'Hashing in ten minutes',
    minutes: 10,
  },
  {
    key: 'waiting',
    time: '6:40 pm',
    place: 'Waiting room',
    sky: 'dusk',
    photo: '/images/landing/waiting.webp',
    frame: '/images/landing/player/load-balancing-basics.jpg',
    part: 4,
    title: 'Load balancing basics',
    minutes: 6,
  },
  {
    key: 'bed',
    time: '10:30 pm',
    place: 'Before bed',
    sky: 'night',
    photo: '/images/landing/before-sleep.webp',
    frame: '/images/landing/player/hashing-ring.jpg',
    part: 5,
    title: 'The consistent hashing ring',
    minutes: 8,
    crow: 'sleep',
  },
];

const FIGURE_LABEL =
  'One day with Undone: on the train at 8:10 am, over coffee at 1:15 pm, in a waiting room at 6:40 pm and before bed at 10:30 pm, the app opens straight to the next part of Distributed Systems, parts 2 to 5 in order, each 6 to 10 minutes long.';

/* Sky bands across the pinned scroll: the probe (viewport middle) moves from 50vh to 250vh of
   the 300vh section, so band edges sit at the midpoints between cards (p = 1/6, 1/2, 5/6). */
const SKY_BANDS: readonly { sky: SkyTone; top: string; height: string }[] = [
  { sky: 'day', top: '0%', height: '27.8%' },
  { sky: 'day', top: '27.8%', height: '22.2%' },
  { sky: 'dusk', top: '50%', height: '22.2%' },
  { sky: 'night', top: '72.2%', height: '27.8%' },
];

export function EverydayMomentsSection({ id = 'everyday-moments', className }: EverydayMomentsSectionProps) {
  const sectionRef = useRef<HTMLElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const trackRef = useRef<HTMLDivElement>(null);

  const reduced = useReducedMotionPref();
  const isDesktop = useMinWidth(768);
  const staticMode = reduced || !isDesktop;

  const progress = useSceneProgress(sectionRef);
  const [distance, setDistance] = useState(0);
  const [active, setActive] = useState(0);

  const x = useTransform(progress, (value: number) => mapRange(value, [0, 1], [0, -distance]));
  const timelineFill = useTransform(progress, (value: number) => `scaleX(${mapRange(value, [0, 1], [0, 1])})`);

  useMotionValueEvent(progress, 'change', (value) => {
    setActive(Math.max(0, Math.min(DAY.length - 1, Math.round(value * (DAY.length - 1)))));
  });

  // ResizeObserver reports once on observe, so the travel distance is set from its callback only.
  useEffect(() => {
    const track = trackRef.current;
    const stage = stageRef.current;
    if (!track || !stage || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(() => {
      setDistance(Math.max(0, track.scrollWidth - stage.clientWidth));
    });
    observer.observe(track);
    observer.observe(stage);
    return () => observer.disconnect();
  }, []);

  return (
    <section
      ref={sectionRef}
      id={id}
      data-sky="day"
      className={clsx(styles.section, staticMode && styles.static, className)}
    >
      {!staticMode &&
        SKY_BANDS.map((band, index) => (
          <span
            key={index}
            className={styles.skyBand}
            data-sky={band.sky}
            style={{ top: band.top, height: band.height }}
            aria-hidden="true"
          />
        ))}

      <div ref={stageRef} className={styles.stage}>
        <header className={clsx('lx-container', styles.header)}>
          <h2 className={clsx('lx-h2', styles.heading)}>
            Open it any time. <span className={styles.headingSoft}>It knows what&apos;s next.</span>
          </h2>
          <p className={clsx('lx-lede', styles.lede)}>
            On the train, over coffee, before bed: you just open it, and the next part is already waiting.
          </p>
        </header>

        <m.div
          ref={trackRef}
          className={styles.track}
          style={staticMode ? undefined : { x }}
          role="img"
          aria-label={FIGURE_LABEL}
        >
          <div className={styles.timeline} aria-hidden="true">
            <m.span className={styles.timelineFill} style={staticMode ? undefined : { transform: timelineFill }} />
          </div>

          {DAY.map((stop, index) => {
            const isActive = staticMode || index === active;
            return (
              <div
                key={stop.key}
                className={styles.slot}
                data-sky={staticMode && !isDesktop ? stop.sky : undefined}
                data-active={isActive ? 'true' : 'false'}
                aria-hidden="true"
              >
                <span className={styles.time}>
                  <span className={styles.timeDot} />
                  <span className="lx-mono">{stop.time}</span>
                  <span className={styles.place}>{stop.place}</span>
                </span>

                <div className={styles.scene}>
                  <div className={styles.print}>
                    <Image src={stop.photo} alt="" fill sizes="(min-width: 768px) 280px, 70vw" loading="lazy" />
                  </div>

                  {stop.crow && <Crow pose={stop.crow} width={58} className={styles.crow} />}

                  <div className={styles.card}>
                    <div className={styles.cardTop}>
                      <span className={styles.upNext}>
                        <span className={styles.upNextDot} />
                        Up next
                      </span>
                      <span className={clsx('lx-mono', styles.length)}>{stop.minutes} min</span>
                    </div>
                    <div className={styles.frame}>
                      <Image src={stop.frame} alt="" fill sizes="(min-width: 768px) 240px, 60vw" loading="lazy" />
                    </div>
                    <p className={styles.partTitle}>{stop.title}</p>
                    <p className={styles.partMeta}>
                      Part {stop.part} of {TOTAL_PARTS} · Distributed Systems
                    </p>
                  </div>
                </div>
              </div>
            );
          })}
        </m.div>
      </div>
    </section>
  );
}
