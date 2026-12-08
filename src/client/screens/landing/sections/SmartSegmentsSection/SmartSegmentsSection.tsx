'use client';

import Image from 'next/image';
import React, { useRef } from 'react';
import clsx from 'clsx';
import { m, useTransform, type MotionValue } from 'framer-motion';
import { ArrowRight, Check, Sparkles } from 'lucide-react';
import { Reveal, mapRange, useMinWidth, useReducedMotionPref, useSceneProgress } from '../../system';
import styles from './SmartSegmentsSection.module.css';

export interface SmartSegmentsSectionProps {
  id?: string;
  className?: string;
}

const PLAYLIST_FRAMES = [
  '/images/landing/player/lecture-intro.jpg',
  '/images/landing/player/ten-min-hashing.jpg',
  '/images/landing/player/load-balancing-basics.jpg',
  '/images/landing/player/hashing-ring.jpg',
];

const PARTS = [
  { frame: '/images/landing/player/lecture-intro.jpg', title: 'What a distributed system is', part: 1, minutes: 6 },
  { frame: '/images/landing/player/ten-min-hashing.jpg', title: 'Hashing, explained simply', part: 2, minutes: 8 },
  { frame: '/images/landing/player/load-balancing-basics.jpg', title: 'Why we balance load', part: 3, minutes: 5 },
] as const;
const TOTAL_PARTS = 22;

// Scene timeline (fractions of the pinned scroll distance).
const CARD_IN: [number, number] = [0.04, 0.2];
const ARROW_IN: [number, number] = [0.24, 0.38];
const PART_START = 0.42;
const PART_STEP = 0.13;
const PART_DUR = 0.12;

const FIGURE_LABEL =
  'A saved playlist, Distributed Systems Full Course, 18 videos, 2 hours 14 minutes, 3% watched, goes into Undone with no setup and comes out as a feed of short complete parts: part 1 of 22, 6 minutes, playing now, then part 2 and part 3 up next.';

function PlaylistCard({ progress, animate }: { progress: MotionValue<number>; animate: boolean }) {
  const opacity = useTransform(progress, (v: number) => mapRange(v, CARD_IN, [0, 1]));
  const y = useTransform(progress, (v: number) => mapRange(v, CARD_IN, [24, 0]));
  return (
    <m.div className={clsx('lx-card', styles.playlist)} style={animate ? { opacity, y } : undefined}>
      <p className={styles.kicker}>Your saved playlist</p>
      <div className={styles.grid}>
        {PLAYLIST_FRAMES.map((src) => (
          <div key={src} className={styles.gridCell}>
            <Image src={src} alt="" fill sizes="160px" className={styles.img} />
          </div>
        ))}
      </div>
      <h3 className={styles.playlistTitle}>Distributed Systems — Full Course</h3>
      <p className={clsx('lx-mono', styles.meta)}>18 videos · 2h 14m</p>
      <div className={styles.progress}>
        <span className={styles.progressFill} style={{ width: '3%' }} />
      </div>
      <p className={styles.metaRow}>
        <span>3% watched</span>
        <span>Saved 3 months ago</span>
      </p>
    </m.div>
  );
}

function Middle({ progress, animate }: { progress: MotionValue<number>; animate: boolean }) {
  const opacity = useTransform(progress, (v: number) => mapRange(v, ARROW_IN, [0, 1]));
  const scaleX = useTransform(progress, (v: number) => mapRange(v, ARROW_IN, [0, 1]));
  return (
    <m.div className={styles.middle} style={animate ? { opacity } : undefined}>
      <span className={styles.badge}>
        <Sparkles strokeWidth={2} />
        Undone
      </span>
      <div className={styles.arrowLine}>
        <m.span className={styles.arrowFill} style={animate ? { scaleX } : undefined} />
        <ArrowRight className={styles.arrowHead} strokeWidth={2.2} />
      </div>
      <span className={styles.noSetup}>
        <Check strokeWidth={2.6} />
        No setup
      </span>
      <span className={styles.middleNote}>Done for you, automatically</span>
    </m.div>
  );
}

function PartCard({
  part,
  index,
  progress,
  animate,
}: {
  part: (typeof PARTS)[number];
  index: number;
  progress: MotionValue<number>;
  animate: boolean;
}) {
  const start = PART_START + index * PART_STEP;
  const opacity = useTransform(progress, (v: number) => mapRange(v, [start, start + PART_DUR], [0, 1]));
  const y = useTransform(progress, (v: number) => mapRange(v, [start, start + PART_DUR], [28, 0]));
  const now = index === 0;
  return (
    <m.li className={clsx(styles.part, now && styles.partNow)} style={animate ? { opacity, y } : undefined}>
      <div className={styles.partFrame}>
        <Image src={part.frame} alt="" fill sizes="140px" className={styles.img} />
      </div>
      <div className={styles.partText}>
        <span className={clsx(styles.partTag, now && styles.partTagNow)}>{now ? 'Playing now' : 'Up next'}</span>
        <span className={styles.partTitle}>{part.title}</span>
        <span className={clsx('lx-mono', styles.partMeta)}>
          Part {part.part} of {TOTAL_PARTS} · {part.minutes} min
        </span>
      </div>
    </m.li>
  );
}

function SceneBoard({ progress, animate }: { progress: MotionValue<number>; animate: boolean }) {
  return (
    <div className={styles.board} role="img" aria-label={FIGURE_LABEL}>
      <div className={styles.col} aria-hidden="true">
        <p className={styles.colLabel}>What you paste</p>
        <PlaylistCard progress={progress} animate={animate} />
      </div>
      <div aria-hidden="true">
        <Middle progress={progress} animate={animate} />
      </div>
      <div className={styles.col} aria-hidden="true">
        <p className={styles.colLabel}>What you get: your feed</p>
        <ul className={styles.feed}>
          {PARTS.map((part, index) => (
            <PartCard key={part.part} part={part} index={index} progress={progress} animate={animate} />
          ))}
        </ul>
        <p className={styles.feedFoot}>Every part is complete. Nothing is cut.</p>
      </div>
    </div>
  );
}

export function SmartSegmentsSection({ id = 'how-it-works', className }: SmartSegmentsSectionProps) {
  const sceneRef = useRef<HTMLDivElement>(null);
  const progress = useSceneProgress(sceneRef);
  const reduced = useReducedMotionPref();
  const desktop = useMinWidth(768);
  const animate = desktop && !reduced;

  // While pinned, the headline rides inside the sticky stage so the scene never plays untitled.
  const header = (
    <div className={styles.header}>
      <Reveal as="p" className="lx-eyebrow">
        How it works
      </Reveal>
      <h2 id={`${id}-heading`} className={clsx('lx-h2', styles.heading)}>
        Undone turns your saved courses into a feed.
      </h2>
      <Reveal as="p" index={1} className={clsx('lx-lede', styles.sub)}>
        Paste a playlist. Undone breaks it into short, complete parts and lines them up for you, with nothing cut.
      </Reveal>
    </div>
  );

  return (
    <section id={id} className={clsx(styles.section, className)} data-sky="day" aria-labelledby={`${id}-heading`}>
      <div ref={sceneRef} className={clsx(styles.scene, animate && styles.sceneAnimated)}>
        <div className={clsx('lx-container', styles.stage)}>
          {header}
          <SceneBoard key={animate ? 'live' : 'static'} progress={progress} animate={animate} />
        </div>
      </div>
    </section>
  );
}
