'use client';

import React, { useEffect, useRef } from 'react';
import clsx from 'clsx';
import { m, useMotionValueEvent, useTransform, type MotionValue } from 'framer-motion';
import { Reveal, useInViewOnce, useMinWidth, useReducedMotionPref, useSceneProgress, mapRange } from '../../system';
import styles from './SmartSegmentsSection.module.css';

export interface SmartSegmentsSectionProps {
  id?: string;
  className?: string;
}

interface SituationCapsule {
  id: string;
  title: string;
  detail: string;
  minutes: number;
  highlighted?: boolean;
  icon: 'headphones' | 'bolt' | 'plane' | 'moon';
  /** Vertical anchor of the capsule inside the 322px routing board. */
  targetY: number;
}

const SITUATION_CAPSULES: SituationCapsule[] = [
  { id: 'bus', title: 'On a bus', detail: 'Audio-friendly part', minutes: 8, icon: 'headphones', targetY: 35 },
  {
    id: 'break',
    title: 'Have 10 minutes',
    detail: 'Fits your break',
    minutes: 6,
    highlighted: true,
    icon: 'bolt',
    targetY: 119,
  },
  { id: 'curious', title: 'Feeling curious', detail: 'Exploratory part', minutes: 7, icon: 'plane', targetY: 203 },
  { id: 'tired', title: 'Tired tonight', detail: 'Lighter intuition', minutes: 5, icon: 'moon', targetY: 287 },
];

/** Routing curves from the deck (origin y=161) to each capsule anchor. */
const ROUTE_PATHS = SITUATION_CAPSULES.map(
  (capsule) => `M 0 161 C 100 161, 112 ${capsule.targetY}, 220 ${capsule.targetY}`
);

/** 17 video cards sit behind the front course card: 18 videos in total. */
const BACK_CARDS = Array.from({ length: 17 }, (_, index) => index);

// Scene timeline (fractions of the pinned scroll distance)
const FAN_END = 0.32;
const ROUTE_START = 0.36;
const ROUTE_END = 0.62;
const CAPSULE_START = 0.5;
const CAPSULE_STEP = 0.08;

function CapsuleIcon({ icon }: { icon: SituationCapsule['icon'] }) {
  switch (icon) {
    case 'headphones':
      return (
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true">
          <path d="M4 13V12a8 8 0 0 1 16 0v1" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" />
          <rect x="3.5" y="13" width="4.5" height="7" rx="2.25" fill="currentColor" />
          <rect x="16" y="13" width="4.5" height="7" rx="2.25" fill="currentColor" />
        </svg>
      );
    case 'bolt':
      return (
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true">
          <path d="M13.5 2.5L5.5 13.5H12L10.5 21.5L18.5 10.5H12L13.5 2.5Z" fill="currentColor" />
        </svg>
      );
    case 'plane':
      return (
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true">
          <path d="M21 3L3 10.5L10.2 13.4L13.1 20.6L21 3Z" fill="currentColor" />
        </svg>
      );
    case 'moon':
    default:
      return (
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true">
          <path
            d="M19.5 14.5A8.4 8.4 0 0 1 8.6 3 8.4 8.4 0 1 0 19.5 14.5Z"
            fill="currentColor"
          />
        </svg>
      );
  }
}

/** One thin video card behind the course card; fans out like a hand of cards, then routes away. */
function DeckCard({ index, progress, animate }: { index: number; progress: MotionValue<number>; animate: boolean }) {
  const depth = index + 1;
  const spread = (index - 8) / 8; // -1 … 1
  const rotate = useTransform(progress, (v: number) => mapRange(v, [0, FAN_END, ROUTE_START + 0.1], [0, spread * 26, spread * 6]));
  const x = useTransform(progress, (v: number) => mapRange(v, [0, FAN_END, ROUTE_START + 0.1], [0, spread * 120, 150 + depth * 4]));
  const y = useTransform(progress, (v: number) => mapRange(v, [0, FAN_END], [-depth * 3, -Math.abs(spread) * 18 - 12]));
  const opacity = useTransform(progress, (v: number) => mapRange(v, [0, ROUTE_START, ROUTE_START + 0.14], [1, 1, 0]));

  return (
    <m.span
      className={styles.deckCard}
      style={
        animate
          ? { rotate, x, y, opacity, zIndex: 17 - index, z: -depth * 6 }
          : { zIndex: 17 - index, rotate: 0, x: 0, y: -depth * 3, z: -depth * 6, opacity: 1 }
      }
      aria-hidden="true"
    >
      <span className={styles.deckCardThumb} />
      <span className={styles.deckCardLine} />
    </m.span>
  );
}

function RoutePath({
  d,
  index,
  highlighted,
  progress,
  animate,
}: {
  d: string;
  index: number;
  highlighted?: boolean;
  progress: MotionValue<number>;
  animate: boolean;
}) {
  const start = ROUTE_START + index * 0.03;
  const pathLength = useTransform(progress, (v: number) => mapRange(v, [start, start + (ROUTE_END - ROUTE_START) * 0.7], [0, 1]));
  const dotRef = useRef<SVGCircleElement>(null);
  const pathRef = useRef<SVGPathElement>(null);

  useMotionValueEvent(pathLength, 'change', (value) => {
    const path = pathRef.current;
    const dot = dotRef.current;
    if (!animate || !path || !dot || typeof path.getTotalLength !== 'function') return;
    const point = path.getPointAtLength(path.getTotalLength() * value);
    dot.setAttribute('cx', point.x.toFixed(1));
    dot.setAttribute('cy', point.y.toFixed(1));
    dot.style.opacity = value > 0.02 && value < 0.98 ? '1' : '0';
  });

  return (
    <g>
      <path d={d} className={styles.routeGhost} />
      <m.path
        ref={pathRef}
        d={d}
        className={clsx(styles.route, highlighted && styles.routeHighlighted)}
        style={{ pathLength: animate ? pathLength : 1 }}
      />
      <circle ref={dotRef} r="5" cx="0" cy="161" className={styles.routeDot} style={{ opacity: 0 }} />
    </g>
  );
}

function Capsule({
  capsule,
  index,
  progress,
  animate,
}: {
  capsule: SituationCapsule;
  index: number;
  progress: MotionValue<number>;
  animate: boolean;
}) {
  const start = CAPSULE_START + index * CAPSULE_STEP;
  const opacity = useTransform(progress, (v: number) => mapRange(v, [start, start + 0.06], [0, 1]));
  const x = useTransform(progress, (v: number) => mapRange(v, [start, start + 0.08], [-28, 0]));
  const minutesRef = useRef<HTMLSpanElement>(null);
  const tick = useTransform(progress, (v: number) => mapRange(v, [start, start + 0.12], [0, capsule.minutes]));

  useMotionValueEvent(tick, 'change', (value) => {
    if (!animate || !minutesRef.current) return;
    minutesRef.current.textContent = `${Math.round(value)}m`;
  });

  return (
    <m.li
      className={clsx(styles.capsule, capsule.highlighted && styles.capsuleHighlighted)}
      style={{ ['--y' as string]: `${capsule.targetY}px`, ...(animate ? { opacity, x } : { opacity: 1, x: 0 }) }}
    >
      <span className={styles.capsuleIcon}>
        <CapsuleIcon icon={capsule.icon} />
      </span>
      <span className={styles.capsuleText}>
        <strong className={styles.capsuleTitle}>{capsule.title}</strong>
        <span className={styles.capsuleDetail}>{capsule.detail}</span>
      </span>
      <span ref={minutesRef} data-minutes={capsule.minutes} className={clsx('lx-mono', styles.capsuleMinutes)}>
        {capsule.minutes}m
      </span>
    </m.li>
  );
}

/** "Undone makes it fit." squeezes from wide to condensed until it sits inside its bracket. */
function FitLine() {
  const ref = useRef<HTMLSpanElement>(null);
  const inView = useInViewOnce(ref, { threshold: 0.6 });
  return (
    <span ref={ref} className={styles.fitLine} data-in={inView ? 'true' : 'false'}>
      <span className={styles.fitGhost} aria-hidden="true">
        Undone makes it fit.
      </span>
      <span className={styles.fitText}>Undone makes it fit.</span>
      <span className={clsx(styles.fitCorner, styles.fitCornerStart)} aria-hidden="true" />
      <span className={clsx(styles.fitCorner, styles.fitCornerEnd)} aria-hidden="true" />
    </span>
  );
}

export function SmartSegmentsSection({ id = 'how-it-works', className }: SmartSegmentsSectionProps) {
  const sceneRef = useRef<HTMLDivElement>(null);
  const progress = useSceneProgress(sceneRef);
  const reduced = useReducedMotionPref();
  const desktop = useMinWidth(1024);
  const animate = desktop && !reduced;

  // Front card leans back as the deck fans, then settles.
  const frontRotateY = useTransform(progress, (v: number) => mapRange(v, [0, FAN_END, ROUTE_START + 0.1], [-14, -4, 0]));
  const frontRotateX = useTransform(progress, (v: number) => mapRange(v, [0, FAN_END], [8, 2]));
  const hintOpacity = useTransform(progress, (v: number) => mapRange(v, [0, 0.08], [1, 0]));

  // Keep minutes text at its final value whenever the scene is static.
  useEffect(() => {
    if (animate || !sceneRef.current) return;
    sceneRef.current.querySelectorAll<HTMLElement>('[data-minutes]').forEach((node) => {
      node.textContent = `${node.dataset.minutes}m`;
    });
  }, [animate]);

  return (
    <section
      id={id}
      className={clsx(styles.section, className)}
      data-sky="day"
      aria-labelledby={`${id}-heading`}
    >
      <div className={clsx('lx-container', styles.header)}>
        <Reveal as="p" className="lx-eyebrow">
          HOW IT WORKS
        </Reveal>
        <h2 id={`${id}-heading`} className={clsx('lx-h2', styles.heading)}>
          <span className={styles.headingLine}>Your material doesn&apos;t need to be short.</span>
          <FitLine />
        </h2>
        <Reveal as="p" index={1} className="lx-lede">
          Paste any normal YouTube video, lecture, or playlist you already saved.
        </Reveal>
      </div>

      <div ref={sceneRef} className={clsx(styles.scene, animate && styles.sceneAnimated)}>
        <div className={styles.stage}>
          <div className={clsx('lx-container', styles.board)}>
            <div className={styles.deckWrap}>
              <div className={styles.deck}>
                {BACK_CARDS.map((index) => (
                  <DeckCard key={index} index={index} progress={progress} animate={animate} />
                ))}

                <m.article
                  className={clsx('lx-card', styles.courseCard)}
                  style={animate ? { rotateY: frontRotateY, rotateX: frontRotateX } : { rotateY: 0, rotateX: 0 }}
                >
                  <div className={styles.cardTopRow}>
                    <span className={styles.courseBadge}>Normal Long-Form Course</span>
                    <span className={styles.youtubeBadge} aria-label="YouTube">
                      <svg width="12" height="12" viewBox="0 0 14 12" fill="none" aria-hidden="true">
                        <path d="M12.2 6L3.2 10.8V1.2L12.2 6Z" fill="#FFFFFF" />
                      </svg>
                    </span>
                  </div>

                  <div className={styles.preview} aria-hidden="true">
                    <span className={styles.previewPlay} />
                    <span className={styles.previewTrack}>
                      <span className={styles.previewFill} />
                    </span>
                  </div>

                  <h3 className={styles.courseTitle}>Distributed Systems Full Course</h3>
                  <span className={clsx('lx-pill', 'lx-mono', styles.courseMeta)}>2h 14m &bull; 18 Videos</span>
                </m.article>
              </div>
              {animate && (
                <m.span className={clsx('lx-note', styles.scrollHint)} style={{ opacity: hintOpacity }} aria-hidden="true">
                  18 videos, one long evening…
                </m.span>
              )}
            </div>

            <div className={styles.routing}>
              <svg className={styles.routeSvg} viewBox="0 0 220 322" aria-hidden="true">
                {ROUTE_PATHS.map((d, index) => (
                  <RoutePath
                    key={SITUATION_CAPSULES[index].id}
                    d={d}
                    index={index}
                    highlighted={SITUATION_CAPSULES[index].highlighted}
                    progress={progress}
                    animate={animate}
                  />
                ))}
                <circle cx="0" cy="161" r="6" className={styles.routeOrigin} />
              </svg>

              <ul className={styles.capsules} aria-label="Parts matched to your situation">
                {SITUATION_CAPSULES.map((capsule, index) => (
                  <Capsule key={capsule.id} capsule={capsule} index={index} progress={progress} animate={animate} />
                ))}
              </ul>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
