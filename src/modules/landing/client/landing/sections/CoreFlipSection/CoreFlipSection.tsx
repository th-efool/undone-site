'use client';

import React, { useRef } from 'react';
import clsx from 'clsx';
import Image, { type StaticImageData } from 'next/image';
import { m, useMotionValue, useTransform, type MotionValue } from 'framer-motion';
import { Bookmark, FileText } from 'lucide-react';
import {
  Reveal,
  mapRange,
  useMinWidth,
  useReducedMotionPref,
  useSceneProgress,
} from '@/src/modules/landing/client/landing/system';
import lectureIntro from '@/public/images/landing/player/lecture-intro.jpg';
import hashing from '@/public/images/landing/player/ten-min-hashing.jpg';
import lbBasics from '@/public/images/landing/player/load-balancing-basics.jpg';
import hashRing from '@/public/images/landing/player/hashing-ring.jpg';
import dockerThumb from '@/public/mock/thumbnails/docker.avif';
import styles from './CoreFlipSection.module.css';

export interface CoreFlipSectionProps {
  id?: string;
  className?: string;
}

/*
 * The pile. A plain "Saved" library: the Distributed Systems playlist (3% watched), a Udemy course (12%)
 * and a PDF (page 14 of 320), each stamped with when it was saved. Rows settle in, the bars creep up
 * to where they got stuck, and the "last opened" stamps appear. Scrubbed on wide screens; final state elsewhere.
 */

interface SavedItem {
  key: string;
  kind: string;
  title: string;
  meta: string;
  saved: string;
  progress: number;
  progressLabel: string;
  lastOpened: string;
}

const ITEMS: readonly SavedItem[] = [
  {
    key: 'playlist',
    kind: 'YouTube playlist',
    title: 'Distributed Systems — Full Course',
    meta: '18 videos · 2h 14m',
    saved: 'Saved 3 months ago',
    progress: 3,
    progressLabel: '3% watched',
    lastOpened: 'Last opened 11 weeks ago',
  },
  {
    key: 'udemy',
    kind: 'Udemy course',
    title: 'Docker & Kubernetes: The Practical Guide',
    meta: '142 lectures · 23h',
    saved: 'Saved 5 months ago',
    progress: 12,
    progressLabel: '12% done',
    lastOpened: 'Last opened 4 months ago',
  },
  {
    key: 'pdf',
    kind: 'PDF',
    title: 'System Design Interview',
    meta: '320 pages',
    saved: 'Saved 8 months ago',
    progress: 4,
    progressLabel: 'Page 14 of 320',
    lastOpened: 'Last opened 7 months ago',
  },
];

const PLAYLIST_FRAMES: readonly StaticImageData[] = [lectureIntro, hashing, lbBasics, hashRing];

const ARIA =
  'A saved library with three unfinished items: the Distributed Systems full course playlist, 18 videos, saved 3 months ago and 3% watched; a Udemy course saved 5 months ago at 12%; and a System Design Interview PDF saved 8 months ago, stuck on page 14 of 320.';

// Scroll timeline (0 → 1 across the pinned section).
const settleWindow = (i: number) => [0.04 + i * 0.1, 0.2 + i * 0.1] as const;
const FILL = [0.42, 0.6] as const;
const STAMP = [0.64, 0.76] as const;

function Thumb({ item }: { item: SavedItem }) {
  if (item.key === 'playlist') {
    return (
      <div className={clsx(styles.thumb, styles.grid)}>
        {PLAYLIST_FRAMES.map((src, i) => (
          <span key={i} className={styles.gridCell}>
            <Image src={src} alt="" fill sizes="(min-width: 768px) 80px, 48px" className={styles.img} />
          </span>
        ))}
        <span className={clsx('lx-mono', styles.count)}>18</span>
      </div>
    );
  }
  if (item.key === 'udemy') {
    return (
      <div className={styles.thumb}>
        <Image src={dockerThumb} alt="" fill sizes="(min-width: 768px) 160px, 96px" className={styles.img} />
      </div>
    );
  }
  return (
    <div className={clsx(styles.thumb, styles.pdf)}>
      <FileText strokeWidth={1.5} />
      <span className="lx-mono">PDF</span>
    </div>
  );
}

function Row({ item, index, progress }: { item: SavedItem; index: number; progress: MotionValue<number> }) {
  const [a, b] = settleWindow(index);
  const opacity = useTransform(progress, (v: number) => mapRange(v, [a, b], [0, 1]));
  const y = useTransform(progress, (v: number) => mapRange(v, [a, b], [28, 0]));
  const fill = useTransform(progress, (v: number) => `${mapRange(v, [FILL[0], FILL[1]], [0, item.progress])}%`);
  const stamp = useTransform(progress, (v: number) => mapRange(v, [STAMP[0], STAMP[1]], [0, 1]));

  return (
    <m.li className={styles.row} style={{ opacity, y }}>
      <Thumb item={item} />
      <div className={styles.body}>
        <p className={styles.kind}>{item.kind}</p>
        <p className={styles.title}>{item.title}</p>
        <p className={styles.meta}>
          {item.meta} <span className={styles.dot}>·</span> {item.saved}
        </p>
        <div className={styles.progressRow}>
          <span className={styles.track}>
            <m.span className={styles.fill} style={{ width: fill }} />
          </span>
          <span className={clsx('lx-mono', styles.pct)}>{item.progressLabel}</span>
        </div>
      </div>
      <m.span className={styles.stamp} style={{ opacity: stamp }}>
        {item.lastOpened}
      </m.span>
    </m.li>
  );
}

function SavedPanel({ progress }: { progress: MotionValue<number> }) {
  return (
    <div role="img" aria-label={ARIA} className={clsx('lx-card', styles.panel)}>
      <div aria-hidden="true">
        <div className={styles.panelHead}>
          <span className={styles.panelTitle}>
            <Bookmark strokeWidth={2} /> Saved
          </span>
          <span className={styles.panelCount}>3 items · none finished</span>
        </div>
        <ul className={styles.list}>
          {ITEMS.map((item, i) => (
            <Row key={item.key} item={item} index={i} progress={progress} />
          ))}
        </ul>
      </div>
    </div>
  );
}

export function CoreFlipSection({ id = 'core-flip', className }: CoreFlipSectionProps) {
  const sectionRef = useRef<HTMLElement>(null);
  const reduced = useReducedMotionPref();
  const wide = useMinWidth(768);
  const scrubbed = wide && !reduced;

  const sceneProgress = useSceneProgress(sectionRef);
  // Static mode pins progress at 1: the designed final state of every transform.
  const staticProgress = useMotionValue(1);
  const progress = scrubbed ? sceneProgress : staticProgress;

  return (
    <section
      ref={sectionRef}
      id={id}
      data-sky="dawn"
      className={clsx(styles.section, scrubbed && styles.scrubbed, className)}
    >
      <div key={scrubbed ? 'scrubbed' : 'static'} className={styles.stage}>
        <div className={clsx('lx-container', styles.inner)}>
          <header className={styles.header}>
            <h2 className={clsx('lx-h2', styles.headline)}>You saved it. You never finished it.</h2>
            <p className={styles.lede}>
              Most of us have a pile like this: a long playlist, a paid course and a PDF we meant to get to.
            </p>
          </header>

          {scrubbed ? (
            <SavedPanel progress={progress} />
          ) : (
            <Reveal>
              <SavedPanel progress={progress} />
            </Reveal>
          )}
        </div>
      </div>
    </section>
  );
}
