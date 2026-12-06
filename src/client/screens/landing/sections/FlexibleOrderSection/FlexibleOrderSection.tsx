'use client';

import React, { useCallback, useLayoutEffect, useRef, useState } from 'react';
import clsx from 'clsx';
import { useMotionValueEvent } from 'framer-motion';
import {
  useInViewOnce,
  useMinWidth,
  useReducedMotionPref,
  useSceneProgress,
} from '@/src/client/screens/landing/system';
import styles from './FlexibleOrderSection.module.css';

export interface FlexibleOrderSectionProps {
  id?: string;
  className?: string;
}

/* Scroll thresholds (scene progress 0 → 1) for each playhead step. */
const LINEAR_STEPS = [0.05, 0.18, 0.32, 0.46] as const; // start, P1, P2, stall at P3
const FEED_STEPS = [0.07, 0.21, 0.36, 0.56, 0.74] as const; // start, P1, P2, jump → P4, P6
const TAKEAWAY_STEP = 0.82;

const LINEAR_FINAL = LINEAR_STEPS.length;
const FEED_FINAL = FEED_STEPS.length;

function stepFor(progress: number, thresholds: readonly number[]): number {
  let step = 0;
  for (const threshold of thresholds) if (progress >= threshold) step += 1;
  return step;
}

function CheckIcon({ className }: { className?: string }) {
  return (
    <svg className={className} width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true">
      <path d="M3.5 8.4L6.6 11.4L12.5 4.8" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function ChevronIcon({ className }: { className?: string }) {
  return (
    <svg className={className} width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true">
      <path d="M6 3.5L10.5 8L6 12.5" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function CrossIcon({ className }: { className?: string }) {
  return (
    <svg className={className} width="13" height="13" viewBox="0 0 16 16" fill="none" aria-hidden="true">
      <path d="M4 4L12 12M12 4L4 12" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" />
    </svg>
  );
}

function PlayIcon({ className }: { className?: string }) {
  return (
    <svg className={className} width="12" height="12" viewBox="0 0 16 16" fill="none" aria-hidden="true">
      <path d="M4.5 2.8L13 8L4.5 13.2V2.8Z" fill="currentColor" />
    </svg>
  );
}

function BookmarkRibbon({ className }: { className?: string }) {
  return (
    <svg className={className} width="16" height="22" viewBox="0 0 16 22" fill="none" aria-hidden="true">
      <path d="M1.5 1.5H14.5V20L8 15.2L1.5 20V1.5Z" fill="#FFB000" stroke="#C98A00" strokeWidth="1.2" strokeLinejoin="round" />
    </svg>
  );
}

const TAKEAWAYS = ['Zero lost momentum', 'Pulls across all your playlists', "Heavy parts wait until you're sharp"] as const;

interface Stops {
  linear: number[]; // fractions of the lane row width: [0, P1, P2, P3-entry]
  feed: number[]; // [0, P1, P2, P4, P6]
  feedGap: [number, number]; // skipped span: from P2 to P4 (no trail drawn)
}

const EMPTY_STOPS: Stops = { linear: [0, 0, 0, 0], feed: [0, 0, 0, 0, 0], feedGap: [0, 0] };

export function FlexibleOrderSection({ id = 'flexible-order', className }: FlexibleOrderSectionProps) {
  const sectionRef = useRef<HTMLElement>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const linearRowRef = useRef<HTMLDivElement>(null);
  const feedRowRef = useRef<HTMLDivElement>(null);
  const linearPills = useRef<(HTMLElement | null)[]>([]);
  const feedPills = useRef<(HTMLElement | null)[]>([]);

  const reduced = useReducedMotionPref();
  const isDesktop = useMinWidth(768);
  const staticMode = reduced || !isDesktop;

  const headingIn = useInViewOnce(headingRef, { threshold: 0.5 });
  const progress = useSceneProgress(sectionRef);

  const [linearStep, setLinearStep] = useState(0);
  const [feedStep, setFeedStep] = useState(0);
  const [takeawaysIn, setTakeawaysIn] = useState(false);
  const [stops, setStops] = useState<Stops>(EMPTY_STOPS);

  useMotionValueEvent(progress, 'change', (value) => {
    if (staticMode) return;
    setLinearStep(stepFor(value, LINEAR_STEPS));
    setFeedStep(stepFor(value, FEED_STEPS));
    setTakeawaysIn(value >= TAKEAWAY_STEP);
  });

  const measure = useCallback(() => {
    const linearRow = linearRowRef.current;
    const feedRow = feedRowRef.current;
    if (!linearRow || !feedRow) return;
    const lr = linearRow.getBoundingClientRect();
    const fr = feedRow.getBoundingClientRect();
    if (!lr.width || !fr.width) return;

    const center = (node: HTMLElement | null | undefined, row: DOMRect) => {
      if (!node) return 0;
      const rect = node.getBoundingClientRect();
      return (rect.left + rect.width / 2 - row.left) / row.width;
    };
    const entry = (node: HTMLElement | null | undefined, row: DOMRect) => {
      if (!node) return 0;
      const rect = node.getBoundingClientRect();
      return (rect.left + 18 - row.left) / row.width;
    };

    const [l1, l2, l3] = linearPills.current;
    const [f1, f2, f4, f6] = feedPills.current;
    const p2 = center(f2, fr);
    const p4 = center(f4, fr);
    setStops({
      linear: [0, center(l1, lr), center(l2, lr), entry(l3, lr)],
      feed: [0, center(f1, fr), p2, p4, center(f6, fr)],
      feedGap: [p2, p4],
    });
  }, []);

  useLayoutEffect(() => {
    measure();
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(() => measure());
    if (linearRowRef.current) observer.observe(linearRowRef.current);
    if (feedRowRef.current) observer.observe(feedRowRef.current);
    return () => observer.disconnect();
  }, [measure]);

  const lStep = staticMode ? LINEAR_FINAL : linearStep;
  const fStep = staticMode ? FEED_FINAL : feedStep;
  const showTakeaways = staticMode || takeawaysIn;

  const linearPos = lStep === 0 ? 0 : stops.linear[Math.min(lStep, LINEAR_FINAL) - 1] ?? 0;
  const feedPos = fStep === 0 ? 0 : stops.feed[Math.min(fStep, FEED_FINAL) - 1] ?? 0;

  const linearVisited = (index: number) => lStep >= index + 2; // P1 visited at step 2, P2 at step 3
  const stalled = lStep >= LINEAR_FINAL;
  const feedVisited = (index: number) => fStep >= index + 2;
  const jumped = fStep >= 4;
  const reachedPartSix = fStep >= FEED_FINAL;

  // Feed trail is drawn in two pieces so the skipped Part 3 never gets a trail.
  const [gapStart, gapEnd] = stops.feedGap;
  const trailA = gapStart > 0 ? Math.min(feedPos, gapStart) / gapStart : 0;
  const trailB = jumped && gapEnd < 1 ? (feedPos - gapEnd) / (1 - gapEnd) : 0;

  return (
    <section
      ref={sectionRef}
      id={id}
      data-sky="day"
      className={clsx(styles.section, staticMode && styles.static, className)}
    >
      <div className={styles.stage}>
        <div className="lx-container">
          <header className={styles.header}>
            <p className="lx-eyebrow">Afternoon</p>
            <h2 ref={headingRef} className={clsx('lx-h2', styles.heading)} data-in={headingIn ? 'true' : 'false'}>
              Never stall out on a <span className={styles.heavy}>heavy chapter</span> again.
            </h2>
            <p className="lx-lede">If you watched strictly in order, one dense lecture would stop you cold.</p>
          </header>

          <div className={clsx('lx-card', styles.board)}>
            {/* Lane 1: strict linear order */}
            <div className={clsx(styles.lane, styles.laneLinear)}>
              <h3 className={styles.laneTitle}>
                <span className={styles.laneDot} aria-hidden="true" />
                Normal Video Player · Strict Linear Order
              </h3>
              <div ref={linearRowRef} className={styles.row} data-stalled={stalled ? 'true' : 'false'}>
                <div className={styles.track} aria-hidden="true">
                  <span className={styles.trackFill} style={{ transform: `scaleX(${linearPos})` }} />
                  <span
                    className={styles.playheadRail}
                    style={{ transform: `translate3d(${(linearPos - 1) * 100}%, 0, 0)` }}
                  >
                    <span className={clsx(styles.playhead, stalled && styles.playheadStalled)} />
                  </span>
                </div>

                <div
                  ref={(node) => {
                    linearPills.current[0] = node;
                  }}
                  className={styles.pill}
                  data-visited={linearVisited(0) ? 'true' : 'false'}
                >
                  <span>Part 1</span>
                  <CheckIcon className={styles.check} />
                </div>
                <ChevronIcon className={styles.chevron} />
                <div
                  ref={(node) => {
                    linearPills.current[1] = node;
                  }}
                  className={styles.pill}
                  data-visited={linearVisited(1) ? 'true' : 'false'}
                >
                  <span>Part 2</span>
                  <CheckIcon className={styles.check} />
                </div>
                <ChevronIcon className={styles.chevron} />
                <div
                  ref={(node) => {
                    linearPills.current[2] = node;
                  }}
                  className={clsx(styles.pill, styles.pillHeavy)}
                  data-stalled={stalled ? 'true' : 'false'}
                >
                  <span>
                    Part 3 · 45m Heavy Theory
                    <span className={styles.stallNote}> — Brain too tired, stalled here</span>
                  </span>
                  <CrossIcon className={styles.cross} />
                </div>
                <span className={styles.dashed} aria-hidden="true" />
                <div className={clsx(styles.pill, styles.pillFaded)}>Part 4</div>
                <ChevronIcon className={clsx(styles.chevron, styles.chevronFaded)} />
                <div className={clsx(styles.pill, styles.pillFaded)}>Part 5</div>
              </div>
            </div>

            {/* Lane 2: Undone feed */}
            <div className={clsx(styles.lane, styles.laneFeed)}>
              <h3 className={styles.laneTitle}>
                <span className={clsx(styles.laneDot, styles.laneDotFeed)} aria-hidden="true" />
                Undone Feed · Adapts Across Your Playlists
              </h3>
              <div ref={feedRowRef} className={styles.row} data-jumped={jumped ? 'true' : 'false'}>
                <div className={styles.track} aria-hidden="true">
                  <span
                    className={styles.trackFill}
                    style={{ width: `${gapStart * 100}%`, transform: `scaleX(${trailA})` }}
                  />
                  <span
                    className={styles.trackFill}
                    style={{
                      left: `${gapEnd * 100}%`,
                      width: `${(1 - gapEnd) * 100}%`,
                      transform: `scaleX(${Math.max(0, trailB)})`,
                    }}
                  />
                  <span
                    className={styles.playheadRail}
                    style={{ transform: `translate3d(${(feedPos - 1) * 100}%, 0, 0)` }}
                  >
                    <span className={clsx(styles.playhead, styles.playheadFeed)} />
                  </span>
                </div>

                <div
                  ref={(node) => {
                    feedPills.current[0] = node;
                  }}
                  className={clsx(styles.pill, styles.pillFeed)}
                  data-visited={feedVisited(0) ? 'true' : 'false'}
                >
                  <span>Part 1</span>
                  <CheckIcon className={styles.check} />
                </div>
                <ChevronIcon className={styles.chevron} />
                <div
                  ref={(node) => {
                    feedPills.current[1] = node;
                  }}
                  className={clsx(styles.pill, styles.pillFeed)}
                  data-visited={feedVisited(1) ? 'true' : 'false'}
                >
                  <span>Part 2</span>
                  <CheckIcon className={styles.check} />
                </div>

                <div className={styles.skipSlot}>
                  <svg className={styles.jumpArc} viewBox="0 0 200 48" preserveAspectRatio="none" aria-hidden="true">
                    <path pathLength={1} d="M2 46 C 40 2, 160 2, 198 46" />
                  </svg>
                  <div className={clsx(styles.pill, styles.pillSkipped)} data-jumped={jumped ? 'true' : 'false'}>
                    <BookmarkRibbon className={styles.ribbon} />
                    Part 3 · Saved for fresh focus
                  </div>
                </div>

                <div
                  ref={(node) => {
                    feedPills.current[2] = node;
                  }}
                  className={clsx(styles.pill, styles.pillPlaying)}
                  data-playing={jumped ? 'true' : 'false'}
                >
                  <span className={styles.eq} aria-hidden="true">
                    <i />
                    <i />
                    <i />
                    <i />
                  </span>
                  <span>Part 4 · Lighter Intuition · 6m — Playing now</span>
                  <PlayIcon className={styles.play} />
                </div>
                <ChevronIcon className={styles.chevron} />
                <div
                  ref={(node) => {
                    feedPills.current[3] = node;
                  }}
                  className={clsx(styles.pill, styles.pillFeed)}
                  data-visited={reachedPartSix ? 'true' : 'false'}
                >
                  <span>Part 6 · Audio · 8m</span>
                </div>
              </div>
            </div>

            <ul className={styles.takeaways} data-in={showTakeaways ? 'true' : 'false'}>
              {TAKEAWAYS.map((text, index) => (
                <li key={text} className={styles.takeaway} style={{ ['--i' as string]: index }}>
                  <span className={styles.takeawayCheck}>
                    <CheckIcon />
                  </span>
                  {text}
                </li>
              ))}
            </ul>
          </div>
        </div>
      </div>
    </section>
  );
}
