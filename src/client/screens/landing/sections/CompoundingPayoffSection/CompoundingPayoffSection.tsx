'use client';

import React, { useEffect, useRef, useState } from 'react';
import clsx from 'clsx';
import {
  Crow,
  Reveal,
  useInViewOnce,
  useIsClient,
  useMinWidth,
  useReducedMotionPref,
} from '@/src/client/screens/landing/system';
import styles from './CompoundingPayoffSection.module.css';

export interface CompoundingPayoffSectionProps {
  id?: string;
  className?: string;
}

function HeadphonesIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path d="M4 13V12a8 8 0 0 1 16 0v1" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" />
      <rect x="3" y="13" width="4.5" height="7" rx="2.25" fill="currentColor" />
      <rect x="16.5" y="13" width="4.5" height="7" rx="2.25" fill="currentColor" />
    </svg>
  );
}

function LightningIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path d="M13.5 2.5L5.5 13.5H11.5L10.5 21.5L18.5 10.5H12.5L13.5 2.5Z" fill="currentColor" />
    </svg>
  );
}

function MoonIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path
        d="M19.5 14.5c-1.3.6-2.8.8-4.3.5-3.8-.7-6.4-4.4-5.7-8.2.3-1.5 1.1-2.8 2.2-3.8-4.4.4-7.9 4.1-7.9 8.7 0 4.9 3.9 8.8 8.8 8.8 3.2 0 6-1.8 7.5-4.5-.2-.5-.4-1-.6-1.5Z"
        fill="currentColor"
      />
    </svg>
  );
}

function CompassIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <circle cx="12" cy="12" r="9" stroke="currentColor" strokeWidth="2" />
      <path d="M15.4 8.6L13.5 13.5L8.6 15.4L10.5 10.5L15.4 8.6Z" fill="currentColor" />
    </svg>
  );
}

const SESSION_PILLS = [
  { label: 'Tue Bus · +8m', minutes: 8, icon: <HeadphonesIcon /> },
  { label: 'Wed Break · +10m', minutes: 10, icon: <LightningIcon /> },
  { label: 'Thu Couch · +6m', minutes: 6, icon: <MoonIcon /> },
  { label: 'Fri Walk · +9m', minutes: 9, icon: <CompassIcon /> },
];

const TOTAL_MINUTES = SESSION_PILLS.reduce((sum, pill) => sum + pill.minutes, 0);
/** Where each session's segment starts on the bar (fraction of the total). */
const SEGMENT_STARTS = SESSION_PILLS.map(
  (_, index) => SESSION_PILLS.slice(0, index).reduce((sum, pill) => sum + pill.minutes, 0) / TOTAL_MINUTES
);
/** Step 0 = empty; 1–4 = sessions poured; 5 = badge stamped; 6 = course struck through. */
const FINAL_STEP = 6;
/** Scroll progress thresholds (pinned desktop scene) for steps 1..6. */
const STEP_THRESHOLDS = [0.1, 0.24, 0.38, 0.52, 0.68, 0.8];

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

  // Desktop: scroll position drives the step (reversible). Measured directly from layout so it
  // stays correct when sections above change height.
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

  // Small screens: no pin; the sequence plays once when the stage enters view.
  useEffect(() => {
    if (!hydrated || pinned || reduced || !stageInView) return;
    const timers = Array.from({ length: FINAL_STEP }, (_, index) =>
      window.setTimeout(() => setPlayStep(index + 1), 260 + index * 420)
    );
    return () => timers.forEach((timer) => window.clearTimeout(timer));
  }, [hydrated, pinned, reduced, stageInView]);

  const step = !hydrated || reduced ? FINAL_STEP : pinned ? scrollStep : stageInView ? playStep : 0;

  const poured = Math.min(step, SESSION_PILLS.length);
  const minutes = SESSION_PILLS.slice(0, poured).reduce((sum, pill) => sum + pill.minutes, 0);
  const percent = Math.round((minutes / TOTAL_MINUTES) * 100);

  return (
    <section id={id} className={clsx(styles.section, className)} data-sky="night">
      <div ref={sceneRef} className={clsx(styles.scene, pinned && styles.scenePinned)}>
        <div className={styles.sticky}>
          <div className={clsx('lx-container', styles.inner)}>
            <header className={styles.header}>
              <Reveal as="p" className="lx-eyebrow">
                One week, four pockets
              </Reveal>
              <Reveal as="h2" index={1} className={clsx('lx-h2', styles.headline)}>
                Finish courses you put off for months.
              </Reveal>
              <Reveal as="p" index={2} className={clsx('lx-lede', styles.subheadline)}>
                Wasted pockets of time quietly stack into finished goals.
              </Reveal>
            </header>

            <div ref={stageRef} className={styles.stage} data-step={step}>
              <ol className={styles.pills} aria-label="Sessions this week">
                {SESSION_PILLS.map((pill, index) => (
                  <li
                    key={pill.label}
                    className={styles.pillSlot}
                    data-on={step > index ? 'true' : 'false'}
                    style={{ ['--i' as string]: index }}
                  >
                    {index > 0 && (
                      <span className={styles.plus} aria-hidden="true">
                        +
                      </span>
                    )}
                    <span className={styles.pill}>
                      <span className={styles.pillIcon}>{pill.icon}</span>
                      <span>{pill.label}</span>
                    </span>
                    <span className={styles.pour} aria-hidden="true" />
                  </li>
                ))}
              </ol>

              <div className={styles.meterRow}>
                <div
                  className={styles.track}
                  role="progressbar"
                  aria-valuenow={percent}
                  aria-valuemin={0}
                  aria-valuemax={100}
                  aria-label="Course completion progress"
                >
                  {SESSION_PILLS.map((pill, index) => {
                    const start = SEGMENT_STARTS[index];
                    const width = pill.minutes / TOTAL_MINUTES;
                    return (
                      <span
                        key={pill.label}
                        className={styles.segment}
                        data-on={step > index ? 'true' : 'false'}
                        style={{ left: `${start * 100}%`, width: `${width * 100}%` }}
                        aria-hidden="true"
                      />
                    );
                  })}
                  <span className={clsx(styles.divider, styles.divider25)} aria-hidden="true" />
                  <span className={clsx(styles.divider, styles.divider50)} aria-hidden="true" />
                  <span className={clsx(styles.divider, styles.divider75)} aria-hidden="true" />
                </div>
                <span className={clsx('lx-mono', styles.counter)} aria-hidden="true">
                  <span className={styles.counterValue}>{minutes}</span>
                  <span className={styles.counterUnit}>/ {TOTAL_MINUTES} min</span>
                </span>
              </div>

              <div className={styles.payoffRow}>
                <div className={styles.badge} data-on={step >= 5 ? 'true' : 'false'}>
                  100% — Procrastinated Course Finished ✓
                </div>
                <div className={styles.course} data-on={step >= FINAL_STEP ? 'true' : 'false'}>
                  <span className={styles.courseLabel}>Course</span>
                  <span className={styles.courseTitle}>
                    Distributed Systems Full Course
                    <svg className={styles.courseInk} viewBox="0 0 400 20" preserveAspectRatio="none" aria-hidden="true">
                      <path pathLength={1} d="M4 12 C 90 6, 170 15, 250 9 S 360 8, 396 11" />
                    </svg>
                  </span>
                  <Crow pose="cheer" width={56} className={styles.crow} />
                </div>
              </div>

              <ul className={styles.facts}>
                <li>Zero two-hour study blocks</li>
                <li>Zero weekend cramming</li>
                <li>Real courses completed naturally</li>
              </ul>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
