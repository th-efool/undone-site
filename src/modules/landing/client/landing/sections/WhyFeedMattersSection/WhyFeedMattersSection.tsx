'use client';

import React, { useRef } from 'react';
import clsx from 'clsx';
import Image, { type StaticImageData } from 'next/image';
import { m, useMotionValue, useTransform, type MotionValue } from 'framer-motion';
import { Pause, Play } from 'lucide-react';
import {
  Reveal,
  mapRange,
  useMinWidth,
  useReducedMotionPref,
  useSceneProgress,
} from '@/src/modules/landing/client/landing/system';
import lectureIntro from '@/public/images/landing/player/lecture-intro.jpg';
import reactThumb from '@/public/mock/thumbnails/react.webp';
import jsThumb from '@/public/mock/thumbnails/javascript.jpeg';
import dataThumb from '@/public/mock/thumbnails/data-science.avif';
import mlThumb from '@/public/mock/thumbnails/machine-learning.avif';
import dockerThumb from '@/public/mock/thumbnails/docker.avif';
import sysThumb from '@/public/mock/thumbnails/system-design.jpeg';
import styles from './WhyFeedMattersSection.module.css';

export interface WhyFeedMattersSectionProps {
  id?: string;
  className?: string;
}

/*
 * Why feeds win. Left: a phone feed that keeps scrolling smoothly, with "Up next" always ready.
 * Right: the saved course: a 2h 14m video whose playhead creeps to 3% and parks there, above a long list
 * of lectures nobody has started. Scrubbed by scroll on wide screens; final state elsewhere.
 */

interface FeedPost {
  src: StaticImageData;
  title: string;
  length: string;
}

const FEED: readonly FeedPost[] = [
  { src: reactThumb, title: 'React in 100 seconds', length: '1:40' },
  { src: dataThumb, title: 'Why your chart lies', length: '0:52' },
  { src: jsThumb, title: 'One JS trick, explained', length: '1:15' },
  { src: mlThumb, title: 'Neural nets, drawn out', length: '2:05' },
  { src: dockerThumb, title: 'Docker in one minute', length: '1:00' },
  { src: sysThumb, title: 'How Netflix scales', length: '1:30' },
];

// Feed is rendered twice so the scroll can travel one full set and still look endless.
const FEED_LOOP = [...FEED, ...FEED];
const POST_H = 168; // px per post incl. gap (kept in sync with CSS)

const LECTURES = [
  { n: 1, title: 'Introduction and course map', length: '9:12', current: true },
  { n: 2, title: 'Clocks and ordering', length: '7:40' },
  { n: 3, title: 'Load balancing basics', length: '8:05' },
  { n: 4, title: 'Consistent hashing', length: '6:30' },
  { n: 5, title: 'Replication', length: '7:55' },
  { n: 6, title: 'Consensus and Raft', length: '8:20' },
];

const PARKED = 3; // % of the 2h 14m lecture actually watched
const ARIA =
  'Side by side: a social feed keeps scrolling with the next short video always ready, while your saved course sits on its first lecture, paused at 3%, with 17 more lectures not started.';

function SocialFeed({ progress }: { progress: MotionValue<number> }) {
  const y = useTransform(progress, (v: number) => -mapRange(v, [0, 1], [0, FEED.length * POST_H]));
  return (
    <div className={styles.col}>
      <p className={styles.label}>Social feed</p>
      <div className={styles.phone}>
        <div className={styles.screen}>
          <m.ul className={styles.feed} style={{ y }}>
            {FEED_LOOP.map((post, i) => (
              <li key={i} className={styles.post}>
                <span className={styles.postImg}>
                  <Image src={post.src} alt="" fill sizes="240px" loading="eager" className={styles.img} />
                </span>
                <span className={styles.postMeta}>
                  <span className={styles.postTitle}>{post.title}</span>
                  <span className="lx-mono">{post.length}</span>
                </span>
              </li>
            ))}
          </m.ul>
        </div>
      </div>
      <span className={styles.upNext}>
        <Play strokeWidth={2.4} /> Up next: ready
      </span>
      <p className={styles.caption}>Short, fresh and always something next.</p>
    </div>
  );
}

function SavedCourse({ progress }: { progress: MotionValue<number> }) {
  const head = useTransform(progress, (v: number) => `${mapRange(v, [0.05, 0.35], [0, PARKED])}%`);
  const paused = useTransform(progress, (v: number) => mapRange(v, [0.35, 0.45], [0, 1]));
  return (
    <div className={styles.col}>
      <p className={styles.label}>Your saved course</p>
      <div className={clsx(styles.course)}>
        <div className={styles.video}>
          <Image src={lectureIntro} alt="" fill sizes="(min-width: 768px) 520px, 90vw" className={styles.img} />
        </div>
        <div className={styles.controls}>
          <Pause strokeWidth={2.4} />
          <span className={styles.scrub}>
            <m.span className={styles.scrubFill} style={{ width: head }} />
            <m.span className={styles.scrubHead} style={{ left: head }} />
          </span>
          <span className="lx-mono">0:17 / 9:12</span>
        </div>
        <p className={styles.courseTitle}>Distributed Systems — Full Course</p>
        <m.p className={styles.paused} style={{ opacity: paused }}>
          Paused at 3% · 17 more videos after this
        </m.p>
        <ol className={styles.lectures}>
          {LECTURES.map((lec) => (
            <li key={lec.n} className={clsx(styles.lecture, lec.current && styles.current)}>
              <span className="lx-mono">{lec.n}</span>
              <span className={styles.lecTitle}>{lec.title}</span>
              <span className="lx-mono">{lec.length}</span>
            </li>
          ))}
          <li className={styles.more}>+ 12 more lectures</li>
        </ol>
      </div>
      <p className={styles.caption}>Long, fixed, and waiting where you left it.</p>
    </div>
  );
}

function Comparison({ progress }: { progress: MotionValue<number> }) {
  return (
    <div role="img" aria-label={ARIA} className={styles.figure}>
      <div aria-hidden="true" className={styles.pair}>
        <SocialFeed progress={progress} />
        <SavedCourse progress={progress} />
      </div>
    </div>
  );
}

export function WhyFeedMattersSection({ id = 'why-the-feed', className }: WhyFeedMattersSectionProps) {
  const sectionRef = useRef<HTMLElement>(null);
  const reduced = useReducedMotionPref();
  const wide = useMinWidth(768);
  const scrubbed = wide && !reduced;

  const sceneProgress = useSceneProgress(sectionRef);
  const staticProgress = useMotionValue(1);
  const progress = scrubbed ? sceneProgress : staticProgress;

  return (
    <section
      ref={sectionRef}
      id={id}
      data-sky="day"
      className={clsx(styles.section, scrubbed && styles.scrubbed, className)}
    >
      <div key={scrubbed ? 'scrubbed' : 'static'} className={styles.stage}>
        <div className={clsx('lx-container', styles.inner)}>
          <header className={styles.header}>
            <h2 className={clsx('lx-h2', styles.headline)}>You finish a feed. You quit a course.</h2>
            <p className={styles.lede}>
              A feed adapts to you every time you open it; a course makes you adapt to it.
            </p>
          </header>

          {scrubbed ? (
            <Comparison progress={progress} />
          ) : (
            <Reveal>
              <Comparison progress={progress} />
            </Reveal>
          )}
        </div>
      </div>
    </section>
  );
}
