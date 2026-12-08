'use client';

import Image from 'next/image';
import React, { useRef, useState, type KeyboardEvent } from 'react';
import clsx from 'clsx';
import { AnimatePresence, m, useTransform } from 'framer-motion';
import {
  Reveal,
  useInViewOnce,
  useMinWidth,
  useReducedMotionPref,
  useTravelProgress,
  mapRange,
} from '../../system';
import styles from './PlayerShowcaseSection.module.css';

export interface PlayerShowcaseSectionProps {
  id?: string;
  className?: string;
}

interface MoodOption {
  id: string;
  ariaLabel: string;
  legendText: string;
  /** Dial angle (deg, clockwise from 12 o'clock) of this mood's button. */
  angle: number;
  /** Which of the six chunk pills lights up for this mood. */
  pillIndex: number;
}

const MOOD_OPTIONS: MoodOption[] = [
  { id: 'bus', ariaLabel: 'Bus mode: Audio part', legendText: 'Bus → Audio part', angle: -45, pillIndex: 2 },
  { id: 'break', ariaLabel: '10m mode: Fits break', legendText: '10m → Fits break', angle: 45, pillIndex: 3 },
  {
    id: 'curious',
    ariaLabel: 'Curious mode: Explore',
    legendText: 'Curious → Explore',
    angle: 135,
    pillIndex: 4,
  },
  {
    id: 'tired',
    ariaLabel: 'Tired mode: Lighter part',
    legendText: 'Tired → Lighter part',
    angle: 225,
    pillIndex: 1,
  },
];

const PROGRESS_PILLS = [0, 1, 2, 3, 4, 5];
const PILL_PITCH = 34; // pill width 28 + gap 6
const DIAL_SPRING = { type: 'spring' as const, stiffness: 260, damping: 22 };

function MoodIcon({ index, size }: { index: number; size: number }) {
  switch (index) {
    case 0:
      return (
        <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
          <path d="M4 13.5V12a8 8 0 0 1 16 0v1.5" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" />
          <rect x="3" y="13" width="4.2" height="7" rx="2" fill="currentColor" />
          <rect x="16.8" y="13" width="4.2" height="7" rx="2" fill="currentColor" />
        </svg>
      );
    case 1:
      return (
        <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
          <path d="M13.2 2.5L5.5 13.2h5.8l-1 8.3 8.2-11h-5.8l.5-8Z" fill="currentColor" />
        </svg>
      );
    case 2:
      return (
        <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
          <path d="M21 3L3.5 10.6l6.7 2.8L13 20.1 21 3Z" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" />
          <path d="M10.2 13.4L21 3" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
        </svg>
      );
    case 3:
    default:
      return (
        <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
          <path d="M20.2 14.8A8.5 8.5 0 0 1 9.2 3.8a8.5 8.5 0 1 0 11 11Z" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" />
        </svg>
      );
  }
}

/** Real frames from saved YouTube videos. The player shows them as-is; nothing is drawn on top. */
const FRAMES = [
  '/images/landing/player/hashing-ring.jpg',
  '/images/landing/player/lecture-intro.jpg',
  '/images/landing/player/ten-min-hashing.jpg',
  '/images/landing/player/load-balancing-basics.jpg',
  '/images/landing/player/load-balancers-deep.jpg',
] as const;

/** Frame shown for each dial position (same order as MOOD_OPTIONS); prev/next frames peek at the sides. */
const FRAME_FOR_MOOD = [1, 4, 2, 3] as const;

function frameAt(index: number): string {
  return FRAMES[(index + FRAMES.length) % FRAMES.length];
}

export function PlayerShowcaseSection({ id = 'player-showcase', className }: PlayerShowcaseSectionProps) {
  const [activeMood, setActiveMood] = useState<number>(1);
  const [dialRotation, setDialRotation] = useState<number>(MOOD_OPTIONS[1].angle);
  const [pulseKey, setPulseKey] = useState(0);
  const buttonRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const stageRef = useRef<HTMLDivElement>(null);
  const slideRef = useRef<HTMLDivElement>(null);
  const titleRef = useRef<HTMLHeadingElement>(null);

  const reduced = useReducedMotionPref();
  const desktop = useMinWidth(1024);
  const tilt = desktop && !reduced;
  const headlineIn = useInViewOnce(titleRef, { threshold: 0.5 });

  const travel = useTravelProgress(stageRef);
  const rotateX = useTransform(travel, (v: number) => mapRange(v, [0, 0.42], [12, 0]));
  const scale = useTransform(travel, (v: number) => mapRange(v, [0, 0.42], [0.92, 1]));
  const peekShift = useTransform(travel, (v: number) => mapRange(v, [0, 0.42], [40, 0]));
  const peekShiftRight = useTransform(travel, (v: number) => mapRange(v, [0, 0.42], [-40, 0]));

  const currentMood = MOOD_OPTIONS[activeMood] ?? MOOD_OPTIONS[1];
  const frameIndex = FRAME_FOR_MOOD[activeMood] ?? 1;

  const selectMood = (next: number) => {
    if (next === activeMood) return;
    const target = MOOD_OPTIONS[next].angle;
    // Rotate the shortest way round from wherever the needle is now.
    setDialRotation((current) => {
      const delta = ((target - current + 540) % 360) - 180;
      return current + delta;
    });
    setActiveMood(next);
    setPulseKey((key) => key + 1);
  };

  const onDialKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const step = event.key === 'ArrowRight' || event.key === 'ArrowDown' ? 1 : event.key === 'ArrowLeft' || event.key === 'ArrowUp' ? -1 : 0;
    if (!step) return;
    event.preventDefault();
    const next = (activeMood + step + MOOD_OPTIONS.length) % MOOD_OPTIONS.length;
    selectMood(next);
    buttonRefs.current[next]?.focus();
  };

  const flip = reduced
    ? { initial: false as const, animate: { opacity: 1 }, exit: { opacity: 1 }, transition: { duration: 0 } }
    : {
        initial: { rotateY: -80, opacity: 0.4 },
        animate: { rotateY: 0, opacity: 1 },
        exit: { rotateY: 80, opacity: 0.4 },
        transition: { duration: 0.16, ease: [0.65, 0, 0.35, 1] as const },
      };

  return (
    <section
      id={id}
      className={clsx('lx-section', styles.section, className)}
      data-sky="day"
      aria-labelledby={`${id}-heading`}
    >
      <div className="lx-container">
        <header className={styles.header}>
          <h2
            ref={titleRef}
            id={`${id}-heading`}
            className={clsx('lx-h2', styles.headline)}
            data-in={headlineIn ? 'true' : 'false'}
          >
            Match your moment.
            <span className={styles.headlineSecond}>
              Skip{' '}
              <span className={styles.strikeWord}>
                strict order
                <svg className={styles.strikeInk} viewBox="0 0 400 20" preserveAspectRatio="none" aria-hidden="true">
                  <path pathLength={1} d="M4 12 C 90 6, 170 15, 250 9 S 360 8, 396 11" />
                </svg>
              </span>
              .
            </span>
          </h2>
          <Reveal as="p" index={1} className={clsx('lx-lede', styles.subtitle)}>
            Normal players stall on heavy chapters — Undone jumps to what fits now.
          </Reveal>
        </header>

        <div className={styles.stageWrap}>
          <div className={styles.callout} aria-hidden="true">
            <span className="lx-note">Spin for your mood or time</span>
            <svg className={styles.calloutArrow} viewBox="0 0 60 70" fill="none">
              <path d="M50 4C30 10 14 26 12 58" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" />
              <path d="M4 48L12 60L22 50" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </div>

          <div className={styles.perspective}>
            <m.div
              ref={stageRef}
              className={styles.stage}
              style={tilt ? { rotateX, scale, transformPerspective: 1600 } : { rotateX: 0, scale: 1 }}
            >
              <div className={styles.stageTop}>
                <div className={styles.dial} role="group" aria-label="Mood and time selector" onKeyDown={onDialKeyDown}>
                  <span className={styles.dialRing} aria-hidden="true" />
                  <m.span
                    className={styles.dialNeedle}
                    aria-hidden="true"
                    initial={false}
                    animate={{ rotate: dialRotation }}
                    transition={reduced ? { duration: 0 } : DIAL_SPRING}
                  />
                  <m.span
                    key={pulseKey}
                    className={styles.dialHub}
                    aria-hidden="true"
                    initial={pulseKey && !reduced ? { scale: 1.35 } : false}
                    animate={{ scale: 1 }}
                    transition={DIAL_SPRING}
                  />
                  {MOOD_OPTIONS.map((option, idx) => {
                    const isActive = activeMood === idx;
                    return (
                      <button
                        key={option.id}
                        ref={(node) => {
                          buttonRefs.current[idx] = node;
                        }}
                        type="button"
                        aria-pressed={isActive}
                        aria-label={option.ariaLabel}
                        onClick={() => selectMood(idx)}
                        className={clsx(styles.moodBtn, isActive && styles.moodBtnActive)}
                        style={{ ['--a' as string]: `${option.angle}deg` }}
                      >
                        <MoodIcon index={idx} size={15} />
                      </button>
                    );
                  })}
                </div>

                <div className={styles.pills} aria-hidden="true">
                  {PROGRESS_PILLS.map((pillIdx) => (
                    <span key={pillIdx} className={clsx(styles.pill, pillIdx < currentMood.pillIndex && styles.pillDone)} />
                  ))}
                  <m.span
                    className={styles.pillActive}
                    initial={false}
                    animate={{ x: currentMood.pillIndex * PILL_PITCH }}
                    transition={reduced ? { duration: 0 } : DIAL_SPRING}
                  />
                </div>

                <span className={styles.modeLabel} aria-live="polite">
                  <MoodIcon index={activeMood} size={14} />
                  {currentMood.legendText}
                </span>
              </div>

              <h3 className={styles.stageTitle}>Core Idea: How Distributed Systems Scale</h3>

              <div className={styles.metaRow}>
                <span className={styles.ytGroup}>
                  <span className={styles.ytBadge} aria-hidden="true">
                    <svg width="9" height="10" viewBox="0 0 10 12" fill="none">
                      <path d="M1.5 1.5L8.5 6L1.5 10.5V1.5Z" fill="#FFFFFF" />
                    </svg>
                  </span>
                  <span>YouTube</span>
                </span>
                <span className={styles.metaDot} aria-hidden="true">
                  &bull;
                </span>
                <span className={styles.scorePill}>94% Channel / 89% Overall</span>
                <span className={styles.metaDot} aria-hidden="true">
                  &bull;
                </span>
                <span className={clsx('lx-mono', styles.chunkText)}>Chunk 4 of 9 &middot; 00:00 &ndash; 06:40</span>
                <span className={styles.metaDivider} aria-hidden="true">
                  |
                </span>
                <span className={styles.episodeGroup}>
                  <span className={styles.tvCircle} aria-hidden="true">
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none">
                      <path d="M8.5 4.5L12 8l3.5-3.5" stroke="#FFFFFF" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />
                      <rect x="4.5" y="8" width="15" height="11" rx="2" stroke="#FFFFFF" strokeWidth="1.7" />
                    </svg>
                  </span>
                  <span className="lx-mono">S1:E2</span>
                </span>
              </div>

              <div className={styles.viewport}>
                <m.div
                  className={clsx(styles.peek, styles.peekLeft)}
                  style={tilt ? { x: peekShift, z: -80 } : { x: 0, z: 0 }}
                  aria-hidden="true"
                >
                  <Image src={frameAt(frameIndex - 1)} alt="" fill sizes="20vw" className={styles.peekImage} />
                </m.div>

                <m.div
                  className={clsx(styles.peek, styles.peekRight)}
                  style={tilt ? { x: peekShiftRight, z: -80 } : { x: 0, z: 0 }}
                  aria-hidden="true"
                >
                  <Image src={frameAt(frameIndex + 1)} alt="" fill sizes="20vw" className={styles.peekImage} />
                </m.div>

                <div ref={slideRef} className={styles.slideStage}>
                  <AnimatePresence mode="wait" initial={false}>
                    <m.div key={currentMood.id} className={styles.frameCard} {...flip}>
                      <Image src={frameAt(frameIndex)} alt="" fill sizes="(max-width: 1024px) 90vw, 900px" className={styles.frameImage} />
                    </m.div>
                  </AnimatePresence>
                </div>
              </div>
            </m.div>
          </div>
        </div>

        <div className={styles.legendRow} role="list" aria-label="Mood and time mode legend">
          {MOOD_OPTIONS.map((option, idx) => (
            <div
              key={option.id}
              className={clsx(styles.legendPill, idx === activeMood && styles.legendPillActive)}
              role="listitem"
            >
              <MoodIcon index={idx} size={15} />
              <span>{option.legendText}</span>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}

