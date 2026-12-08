'use client';

import Image from 'next/image';
import React, { useRef } from 'react';
import clsx from 'clsx';
import { m, useTransform, type MotionValue } from 'framer-motion';
import { Check, CornerDownLeft, Pause } from 'lucide-react';
import { Reveal, mapRange, useMinWidth, useReducedMotionPref, useTravelProgress } from '../../system';
import styles from './FlexibleOrderSection.module.css';

export interface FlexibleOrderSectionProps {
  id?: string;
  className?: string;
}

interface Lecture {
  n: number;
  minutes: number;
  frame: string;
  heavy?: boolean;
}

const LECTURES: Record<number, Lecture> = {
  1: { n: 1, minutes: 18, frame: '/images/landing/player/lecture-intro.jpg' },
  2: { n: 2, minutes: 22, frame: '/images/landing/player/ten-min-hashing.jpg' },
  3: { n: 3, minutes: 45, frame: '/images/landing/player/load-balancers-deep.jpg', heavy: true },
  4: { n: 4, minutes: 24, frame: '/images/landing/player/load-balancing-basics.jpg' },
  5: { n: 5, minutes: 25, frame: '/images/landing/player/hashing-ring.jpg' },
};

const REGULAR_ORDER = [1, 2, 3, 4, 5];
const UNDONE_ORDER = [1, 2, 4, 5, 3];
const SLOTS = REGULAR_ORDER.length;
/** The regular player's playhead parks in the middle of Lecture 3. */
const STUCK_AT = 2.5 / SLOTS;
/** Travel progress window in which the playheads run. */
const RUN: [number, number] = [0.22, 0.62];

const FIGURE_LABEL =
  'Two ways through the same course. A regular player plays lectures 1 to 5 in order and gets stuck on Lecture 3, a dense 45 minute lecture, so lectures 4 and 5 never get watched. The Undone feed moves on to lectures 4 and 5, then brings Lecture 3 back later, and all five are finished.';

function Tile({
  lecture,
  slot,
  head,
  animate,
  track,
}: {
  lecture: Lecture;
  slot: number;
  head: MotionValue<number>;
  animate: boolean;
  track: 'regular' | 'undone';
}) {
  const doneAt = (slot + 1) / SLOTS;
  const stuck = track === 'regular' && lecture.heavy;
  const blocked = track === 'regular' && slot > 2;
  const returned = track === 'undone' && lecture.heavy;
  const done = !stuck && !blocked;

  const markOpacity = useTransform(head, (v: number) =>
    stuck ? mapRange(v, [STUCK_AT - 0.04, STUCK_AT], [0, 1]) : mapRange(v, [doneAt - 0.04, doneAt], [0, 1])
  );

  return (
    <li
      className={clsx(styles.tile, stuck && styles.tileStuck, blocked && styles.tileBlocked, returned && styles.tileReturned)}
    >
      <div className={styles.frame}>
        <Image src={lecture.frame} alt="" fill sizes="(min-width: 768px) 200px, 40vw" className={styles.img} />
        {(done || stuck) && (
          <m.span
            className={clsx(styles.mark, stuck && styles.markStuck)}
            style={animate ? { opacity: markOpacity } : undefined}
          >
            {stuck ? <Pause strokeWidth={2.6} /> : <Check strokeWidth={3} />}
          </m.span>
        )}
      </div>
      <span className={styles.tileTitle}>Lecture {lecture.n}</span>
      <span className={clsx('lx-mono', styles.tileMeta)}>
        {lecture.minutes} min
        {lecture.heavy ? ' · dense' : ''}
      </span>
      {stuck && <span className={clsx(styles.tag, styles.tagStuck)}>Stuck here</span>}
      {blocked && <span className={styles.tag}>Never reached</span>}
      {returned && (
        <span className={clsx(styles.tag, styles.tagReturned)}>
          <CornerDownLeft strokeWidth={2.4} />
          Came back later
        </span>
      )}
    </li>
  );
}

function Track({
  name,
  status,
  order,
  progress,
  animate,
  track,
}: {
  name: string;
  status: string;
  order: number[];
  progress: MotionValue<number>;
  animate: boolean;
  track: 'regular' | 'undone';
}) {
  const end = track === 'regular' ? STUCK_AT : 1;
  const head = useTransform(progress, (v: number) => (animate ? mapRange(v, RUN, [0, 1]) : 1) * end);
  const left = useTransform(head, (v: number) => `${(v * 100).toFixed(2)}%`);

  return (
    <div className={clsx('lx-card', styles.track, track === 'undone' && styles.trackUndone)}>
      <div className={styles.trackHead}>
        <span className={styles.trackName}>{name}</span>
        <span className={clsx(styles.status, track === 'undone' ? styles.statusGood : styles.statusBad)}>{status}</span>
      </div>
      <div className={styles.rail}>
        <m.span className={styles.railFill} style={{ width: left }} />
        <m.span className={styles.railHead} style={{ left }} />
      </div>
      <ol className={styles.tiles}>
        {order.map((n, slot) => (
          <Tile key={n} lecture={LECTURES[n]} slot={slot} head={head} animate={animate} track={track} />
        ))}
      </ol>
    </div>
  );
}

function Figure({ animate }: { animate: boolean }) {
  const ref = useRef<HTMLDivElement>(null);
  const progress = useTravelProgress(ref);
  return (
    <div ref={ref} className={styles.figure} role="img" aria-label={FIGURE_LABEL}>
      <div className={styles.tracks} aria-hidden="true">
        <Track
          name="Regular player"
          status="Stuck on Lecture 3 (45 min)"
          order={REGULAR_ORDER}
          progress={progress}
          animate={animate}
          track="regular"
        />
        <Track
          name="Undone feed"
          status="Moves on, returns to Lecture 3 later ✓"
          order={UNDONE_ORDER}
          progress={progress}
          animate={animate}
          track="undone"
        />
      </div>
    </div>
  );
}

export function FlexibleOrderSection({ id = 'flexible-order', className }: FlexibleOrderSectionProps) {
  const reduced = useReducedMotionPref();
  const desktop = useMinWidth(768);
  const animate = desktop && !reduced;

  return (
    <section id={id} className={clsx('lx-section', styles.section, className)} data-sky="day" aria-labelledby={`${id}-heading`}>
      <div className="lx-container">
        <div className={styles.header}>
          <Reveal as="p" className="lx-eyebrow">
            The hard parts
          </Reveal>
          <h2 id={`${id}-heading`} className={clsx('lx-h2', styles.heading)}>
            Hit a heavy lecture? It comes back later.
          </h2>
          <Reveal as="p" index={1} className="lx-lede">
            When a part is dense and you&rsquo;re not in the zone, the feed keeps you moving and brings it back when it
            fits. You still finish everything.
          </Reveal>
        </div>
        <Figure key={animate ? 'live' : 'static'} animate={animate} />
      </div>
    </section>
  );
}
