'use client';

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
const DIAGRAM_LABEL =
  'Distributed systems scaling architecture diagram: three clients connect through a load balancer to three application server replicas sharing one database';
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

// Deterministic wireframe ridge lines for the left peek.
const WIREFRAME_ROWS = Array.from({ length: 18 }, (_, rowIdx) => {
  const baseY = 58 + rowIdx * 10.5;
  const points: string[] = [];
  for (let col = 0; col <= 16; col += 1) {
    const x = col * 7.5;
    const normX = col / 16;
    const peak1 = Math.exp(-Math.pow((normX - 0.34) * 3.8, 2)) * 34;
    const peak2 = Math.exp(-Math.pow((normX - 0.72) * 4.5, 2)) * 18;
    const wave = Math.sin(normX * Math.PI * 3 + rowIdx * 0.45) * 4.5;
    const attenuation = 1 - rowIdx * 0.032;
    const y = baseY - (peak1 + peak2 + wave) * Math.max(0.25, attenuation);
    points.push(`${x.toFixed(1)},${y.toFixed(1)}`);
  }
  return { id: rowIdx, d: `M${points.join(' L')}`, opacity: (0.16 + Math.sin((rowIdx / 17) * Math.PI) * 0.42).toFixed(2) };
});

// Blurred code lines for the right peek.
const CODE_LINES = [
  { y: 20, x: 18, w: 38, o: 0.45 },
  { y: 31, x: 26, w: 54, o: 0.35 },
  { y: 42, x: 26, w: 42, o: 0.3 },
  { y: 53, x: 34, w: 62, o: 0.38 },
  { y: 64, x: 34, w: 48, o: 0.28 },
  { y: 75, x: 26, w: 28, o: 0.32 },
  { y: 92, x: 18, w: 46, o: 0.4 },
  { y: 103, x: 26, w: 68, o: 0.34 },
  { y: 114, x: 26, w: 52, o: 0.3 },
  { y: 125, x: 34, w: 60, o: 0.36 },
  { y: 136, x: 34, w: 36, o: 0.32 },
  { y: 147, x: 26, w: 44, o: 0.28 },
  { y: 164, x: 18, w: 56, o: 0.35 },
  { y: 175, x: 26, w: 64, o: 0.3 },
  { y: 186, x: 26, w: 40, o: 0.26 },
  { y: 197, x: 18, w: 32, o: 0.24 },
];

const SVG_FONT = 'var(--lx-font-body), sans-serif';

/** Architecture diagram. When `drawn` flips true, nodes pop in and wires draw (CSS). */
function Diagram({ drawn }: { drawn: boolean }) {
  const node = (i: number) => ({ className: styles.node, style: { ['--d' as string]: i } });
  const wire = (i: number) => ({ className: styles.wire, pathLength: 1, style: { ['--d' as string]: i } });

  return (
    <svg
      className={styles.diagramSvg}
      data-drawn={drawn ? 'true' : 'false'}
      viewBox="0 0 740 245"
      fill="none"
      role="img"
      aria-label={DIAGRAM_LABEL}
    >
      {[24, 96, 168].map((yPos, idx) => (
        <g key={yPos} {...node(idx)}>
          <g transform={`translate(22, ${yPos})`}>
            <rect width="128" height="50" rx="10" fill="#EEEAF9" />
            <rect x="20" y="15" width="22" height="14" rx="2" stroke="#0E1738" strokeWidth="1.9" fill="#FFFFFF" />
            <path d="M16 32h30" stroke="#0E1738" strokeWidth="2.2" strokeLinecap="round" />
            <text x="58" y="30" fill="#0E1738" fontSize="14.5" fontWeight="600" fontFamily={SVG_FONT}>
              Client
            </text>
          </g>
        </g>
      ))}

      <path d="M150 49 H172 V193 H150" stroke="#0E1738" strokeWidth="2" strokeLinejoin="round" {...wire(3)} />
      <path d="M150 121 H198" stroke="#0E1738" strokeWidth="2" {...wire(3)} />
      <path d="M192 115.5 L199 121 L192 126.5" stroke="#0E1738" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" {...wire(4)} />

      <g {...node(4)}>
        <g transform="translate(202, 74)">
          <rect width="112" height="94" rx="12" fill="#F1ECFF" stroke="#510BF6" strokeWidth="2" />
          <path d="M56 26 L45 40 M56 26 L67 40 M48 42 H64" stroke="#510BF6" strokeWidth="2" strokeLinecap="round" />
          <circle cx="56" cy="23" r="4" fill="#F1ECFF" stroke="#510BF6" strokeWidth="2" />
          <circle cx="44" cy="42" r="4" fill="#F1ECFF" stroke="#510BF6" strokeWidth="2" />
          <circle cx="68" cy="42" r="4" fill="#F1ECFF" stroke="#510BF6" strokeWidth="2" />
          <text x="56" y="64" textAnchor="middle" fill="#0E1738" fontSize="14" fontWeight="700" fontFamily={SVG_FONT}>
            Load
          </text>
          <text x="56" y="81" textAnchor="middle" fill="#0E1738" fontSize="14" fontWeight="700" fontFamily={SVG_FONT}>
            Balancer
          </text>
        </g>
      </g>

      <g {...node(5)}>
        <rect x="358" y="8" width="210" height="229" rx="14" fill="#F3F1EC" />
        <text x="463" y="34" textAnchor="middle" fill="#0E1738" fontSize="14.5" fontWeight="700" fontFamily={SVG_FONT}>
          Application Servers
        </text>
      </g>

      <path d="M314 121 H342" stroke="#0E1738" strokeWidth="2" {...wire(6)} />
      <path d="M388 73 H342 V193 H388" stroke="#0E1738" strokeWidth="2" strokeLinejoin="round" {...wire(6)} />
      <path d="M342 133 H388" stroke="#0E1738" strokeWidth="2" {...wire(6)} />
      {[73, 133, 193].map((arrowY) => (
        <path
          key={arrowY}
          d={`M382 ${arrowY - 5.5} L389 ${arrowY} L382 ${arrowY + 5.5}`}
          stroke="#0E1738"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
          {...wire(7)}
        />
      ))}

      {[
        { label: 'Replica 1', y: 49 },
        { label: 'Replica 2', y: 109 },
        { label: 'Replica 3', y: 169 },
      ].map((replica, idx) => (
        <g key={replica.label} {...node(7 + idx)}>
          <g transform={`translate(392, ${replica.y})`}>
            <rect width="148" height="48" rx="10" fill="#E9E3FB" />
            <rect x="18" y="13" width="22" height="9.5" rx="2" fill="#FFFFFF" stroke="#0E1738" strokeWidth="1.7" />
            <circle cx="22.5" cy="17.7" r="1.2" fill="#0E1738" />
            <rect x="18" y="25.5" width="22" height="9.5" rx="2" fill="#FFFFFF" stroke="#0E1738" strokeWidth="1.7" />
            <circle cx="22.5" cy="30.2" r="1.2" fill="#0E1738" />
            <text x="53" y="29" fill="#0E1738" fontSize="14" fontWeight="600" fontFamily={SVG_FONT}>
              {replica.label}
            </text>
          </g>
        </g>
      ))}

      <path d="M540 73 H586 V193 H540" stroke="#0E1738" strokeWidth="2" strokeLinejoin="round" {...wire(10)} />
      <path d="M540 133 H622" stroke="#0E1738" strokeWidth="2" {...wire(10)} />
      <path d="M616 127.5 L623 133 L616 138.5" stroke="#0E1738" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" {...wire(11)} />

      <g {...node(11)}>
        <g transform="translate(628, 78)">
          <path d="M4 15 V63 C4 70 20 75 38 75 C56 75 72 70 72 63 V15" fill="#FFFFFF" stroke="#0E1738" strokeWidth="2" />
          <path
            d="M5 31 C5 37.5 20.5 42 38 42 C55.5 42 71 37.5 71 31 V40 C71 46.5 55.5 51 38 51 C20.5 51 5 46.5 5 40 Z"
            fill="#FFE3A3"
          />
          <path
            d="M5 49 C5 55.5 20.5 60 38 60 C55.5 60 71 55.5 71 49 V58 C71 64.5 55.5 69 38 69 C20.5 69 5 64.5 5 58 Z"
            fill="#FFE3A3"
          />
          <path d="M4 15 V63 C4 70 20 75 38 75 C56 75 72 70 72 63 V15" fill="none" stroke="#0E1738" strokeWidth="2" />
          <ellipse cx="38" cy="15" rx="34" ry="11" fill="#FFFFFF" stroke="#0E1738" strokeWidth="2" />
          <text x="38" y="98" textAnchor="middle" fill="#0E1738" fontSize="14" fontWeight="700" fontFamily={SVG_FONT}>
            Shared
          </text>
          <text x="38" y="115" textAnchor="middle" fill="#0E1738" fontSize="14" fontWeight="700" fontFamily={SVG_FONT}>
            Database
          </text>
        </g>
      </g>
    </svg>
  );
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
  const drawn = useInViewOnce(slideRef, { threshold: 0.35 });
  const headlineIn = useInViewOnce(titleRef, { threshold: 0.5 });

  const travel = useTravelProgress(stageRef);
  const rotateX = useTransform(travel, (v: number) => mapRange(v, [0, 0.42], [12, 0]));
  const scale = useTransform(travel, (v: number) => mapRange(v, [0, 0.42], [0.92, 1]));
  const peekShift = useTransform(travel, (v: number) => mapRange(v, [0, 0.42], [40, 0]));
  const peekShiftRight = useTransform(travel, (v: number) => mapRange(v, [0, 0.42], [-40, 0]));

  const currentMood = MOOD_OPTIONS[activeMood] ?? MOOD_OPTIONS[1];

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
                  <svg className={styles.peekSvg} viewBox="0 0 114 248" fill="none">
                    {WIREFRAME_ROWS.map((row) => (
                      <path key={row.id} d={row.d} stroke="#B7A8FF" strokeWidth="1" strokeOpacity={row.opacity} fill="none" />
                    ))}
                  </svg>
                </m.div>

                <m.div
                  className={clsx(styles.peek, styles.peekRight)}
                  style={tilt ? { x: peekShiftRight, z: -80 } : { x: 0, z: 0 }}
                  aria-hidden="true"
                >
                  <svg className={styles.peekSvg} viewBox="0 0 114 248" fill="none">
                    {CODE_LINES.map((line) => (
                      <React.Fragment key={line.y}>
                        <circle cx="10" cy={line.y + 2.5} r="1.4" fill="#8A93B8" fillOpacity="0.5" />
                        <rect x={line.x} y={line.y} width={line.w} height="5" rx="2.5" fill="#C9CFEA" fillOpacity={line.o} />
                      </React.Fragment>
                    ))}
                  </svg>
                </m.div>

                <div ref={slideRef} className={styles.slideStage}>
                  <AnimatePresence mode="wait" initial={false}>
                    <m.div key={currentMood.id} className={styles.slideCard} {...flip}>
                      <div className={styles.diagramWrap}>
                        <Diagram drawn={drawn} />
                      </div>
                      <div className={styles.slideProgressTrack} aria-hidden="true">
                        <div className={styles.slideProgressFill} />
                      </div>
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

