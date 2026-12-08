'use client';

import React, { useEffect, useRef, useState } from 'react';
import Image from 'next/image';
import clsx from 'clsx';
import {
  Crow,
  Reveal,
  useInViewOnce,
  useIsClient,
  useMinWidth,
  useReducedMotionPref,
} from '@/src/modules/landing/client/landing/system';
import styles from './CompoundingPayoffSection.module.css';

export interface CompoundingPayoffSectionProps {
  id?: string;
  className?: string;
}

/* The saved playlist: 2h 14m, 3% watched (4 of 134 minutes) before Undone. */
const COURSE_MINUTES = 134;
const START_MINUTES = 4;

/* One week of short sessions that finish the remaining 130 minutes. */
const WEEK = [
  { short: 'Mon', long: 'Monday', minutes: 18 },
  { short: 'Tue', long: 'Tuesday', minutes: 12 },
  { short: 'Wed', long: 'Wednesday', minutes: 22 },
  { short: 'Thu', long: 'Thursday', minutes: 15 },
  { short: 'Fri', long: 'Friday', minutes: 20 },
  { short: 'Sat', long: 'Saturday', minutes: 25 },
  { short: 'Sun', long: 'Sunday', minutes: 18 },
] as const;

const MAX_MINUTES = Math.max(...WEEK.map((day) => day.minutes));

/** Percent watched after `days` sessions (0 = before the week). */
function percentAfter(days: number): number {
  const watched = START_MINUTES + WEEK.slice(0, days).reduce((sum, day) => sum + day.minutes, 0);
  return Math.round((Math.min(watched, COURSE_MINUTES) / COURSE_MINUTES) * 100);
}

const FIGURE_LABEL = `Distributed Systems, Full Course goes from 3% to 100% watched in one week of short sessions: ${WEEK.map(
  (day) => `${day.long} ${day.minutes} minutes`
).join(', ')}. Then it shows as completed.`;

/** Step 0 = 3% before the week; 1–7 = Mon–Sun watched; 8 = "Completed" shown. */
const FINAL_STEP = WEEK.length + 1;
/** Scroll progress thresholds (pinned desktop scene) for steps 1..8. */
const STEP_THRESHOLDS = [0.08, 0.18, 0.28, 0.38, 0.48, 0.58, 0.68, 0.8];

function stepForProgress(progress: number): number {
  let step = 0;
  for (const threshold of STEP_THRESHOLDS) if (progress >= threshold) step += 1;
  return step;
}

export function CompoundingPayoffSection({ id = 'compounding-payoff', className }: CompoundingPayoffSectionProps) {
  const sceneRef = useRef<HTMLDivElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const reduced = useReducedMotionPref();
  const wide = useMinWidth(768);
  const pinned = wide && !reduced;
  const stageInView = useInViewOnce(stageRef, { threshold: 0.35 });

  // SSR, no-JS and reduced motion render the finished state.
  const hydrated = useIsClient();
  const [scrollStep, setScrollStep] = useState(FINAL_STEP);
  const [playStep, setPlayStep] = useState(0);

  // Desktop: scroll position drives the step (reversible). setState only runs in the rAF callback.
  useEffect(() => {
    if (!hydrated || !pinned) return;
    const scene = sceneRef.current;
    if (!scene) return;
    let frame = 0;
    const measure = () => {
      frame = 0;
      const rect = scene.getBoundingClientRect();
      const travel = Math.max(1, rect.height - window.innerHeight);
      const value = Math.min(1, Math.max(0, -rect.top / travel));
      setScrollStep(stepForProgress(value));
    };
    const schedule = () => {
      if (!frame) frame = window.requestAnimationFrame(measure);
    };
    schedule();
    window.addEventListener('scroll', schedule, { passive: true });
    window.addEventListener('resize', schedule);
    return () => {
      window.removeEventListener('scroll', schedule);
      window.removeEventListener('resize', schedule);
      if (frame) window.cancelAnimationFrame(frame);
    };
  }, [hydrated, pinned]);

  // Small screens: no pin; the week plays once when the stage enters view (setState in timers only).
  useEffect(() => {
    if (!hydrated || pinned || reduced || !stageInView) return;
    const timers = Array.from({ length: FINAL_STEP }, (_, index) =>
      window.setTimeout(() => setPlayStep(index + 1), 300 + index * 320)
    );
    return () => timers.forEach((timer) => window.clearTimeout(timer));
  }, [hydrated, pinned, reduced, stageInView]);

  const step = !hydrated || reduced ? FINAL_STEP : pinned ? scrollStep : stageInView ? playStep : 0;
  const daysDone = Math.min(step, WEEK.length);
  const percent = percentAfter(daysDone);
  const completed = step >= FINAL_STEP;

  return (
    <section id={id} className={clsx(styles.section, className)} data-sky="night">
      <div ref={sceneRef} className={clsx(styles.scene, pinned && styles.scenePinned)}>
        <div className={styles.sticky}>
          <div className={clsx('lx-container', styles.inner)}>
            <header className={styles.header}>
              <Reveal as="h2" className={clsx('lx-h2', styles.headline)}>
                The course you abandoned, finished.
              </Reveal>
              <Reveal as="p" index={1} className={clsx('lx-lede', styles.lede)}>
                A few minutes a day, whenever you open it. By Sunday, the playlist you gave up on is done.
              </Reveal>
            </header>

            <div ref={stageRef} className={styles.stage} data-step={step}>
              <div className={styles.course} aria-hidden="true">
                <div className={styles.thumb}>
                  <Image
                    src="/images/landing/player/lecture-intro.jpg"
                    alt=""
                    fill
                    sizes="(min-width: 768px) 160px, 34vw"
                    loading="lazy"
                  />
                </div>
                <div className={styles.courseText}>
                  <p className={styles.courseTitle}>Distributed Systems — Full Course</p>
                  <p className={styles.courseMeta}>18 videos · 2h 14m · Saved 3 months ago</p>
                </div>
              </div>

              <div className={styles.meterRow}>
                <div
                  className={styles.track}
                  role="progressbar"
                  aria-valuenow={percent}
                  aria-valuemin={0}
                  aria-valuemax={100}
                  aria-label="Distributed Systems course watched"
                >
                  <span className={styles.fill} style={{ transform: `scaleX(${percent / 100})` }} />
                </div>
                <span className={clsx('lx-mono', styles.counter)} aria-hidden="true">
                  <span className={styles.counterValue}>{percent}%</span>
                  <span className={styles.counterUnit}>watched</span>
                </span>
              </div>

              <ol className={styles.week} role="img" aria-label={FIGURE_LABEL}>
                {WEEK.map((day, index) => (
                  <li key={day.short} aria-hidden="true" className={styles.day} data-on={step > index ? 'true' : 'false'}>
                    <span className={clsx('lx-mono', styles.dayMinutes)}>{day.minutes} min</span>
                    <span className={styles.dayBarWell}>
                      <span
                        className={styles.dayBar}
                        style={{ ['--h' as string]: `${(day.minutes / MAX_MINUTES) * 100}%` }}
                      />
                    </span>
                    <span className={styles.dayName}>{day.short}</span>
                  </li>
                ))}
              </ol>

              <div className={styles.payoffRow} data-on={completed ? 'true' : 'false'} aria-hidden="true">
                <span className={styles.badge}>Completed ✓</span>
                <span className={styles.payoffText}>Distributed Systems — Full Course · Completed</span>
                <Crow pose="cheer" width={52} className={styles.crow} />
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
