'use client';

import React, { useCallback, useLayoutEffect, useRef, useState } from 'react';
import clsx from 'clsx';
import { m, useMotionValue, useMotionValueEvent, useTransform, type MotionValue } from 'framer-motion';
import {
  StrikeHeadline,
  useInViewLive,
  useMinWidth,
  useReducedMotionPref,
  useSceneProgress,
} from '@/src/client/screens/landing/system';
import styles from './CoreFlipSection.module.css';

export interface CoreFlipSectionProps {
  id?: string;
  className?: string;
}

interface RoutingItem {
  id: string;
  condition: string;
  outcome: string;
  icon: React.ReactNode;
}

const ICON = { width: 18, height: 18, viewBox: '0 0 24 24', fill: 'none', 'aria-hidden': true } as const;

const ROUTING_ITEMS: RoutingItem[] = [
  {
    id: 'tired',
    condition: 'Tired',
    outcome: 'Lighter part',
    icon: (
      <svg {...ICON}>
        <path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5Z" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" />
      </svg>
    ),
  },
  {
    id: 'bus',
    condition: 'On a bus',
    outcome: 'Audio-friendly part',
    icon: (
      <svg {...ICON}>
        <path d="M4 14v-2a8 8 0 0 1 16 0v2" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
        <rect x="3" y="14" width="4" height="6" rx="2" fill="currentColor" />
        <rect x="17" y="14" width="4" height="6" rx="2" fill="currentColor" />
      </svg>
    ),
  },
  {
    id: 'ten',
    condition: '10 minutes',
    outcome: 'Piece that fits 10m',
    icon: (
      <svg {...ICON}>
        <circle cx="12" cy="13" r="8" stroke="currentColor" strokeWidth="1.8" />
        <path d="M12 9v4l2.5 2M10 3h4" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
      </svg>
    ),
  },
  {
    id: 'curious',
    condition: 'Curious',
    outcome: 'Exploratory part',
    icon: (
      <svg {...ICON}>
        <circle cx="12" cy="12" r="8.5" stroke="currentColor" strokeWidth="1.8" />
        <path d="m15.5 8.5-2 5-5 2 2-5 5-2Z" fill="currentColor" />
      </svg>
    ),
  },
];

const LIFE_PILLS = ['Work ran late', 'On a bus', 'Too tired'] as const;

/** Where each thrown note starts (relative to its resting spot) and when it lands. */
const PILL_FLIGHT = [
  { x: -260, y: -140, r: -22, at: 0.1 },
  { x: 280, y: -90, r: 18, at: 0.18 },
  { x: -220, y: 170, r: 14, at: 0.26 },
] as const;

// Scene timeline (scroll progress 0 → 1 across the pinned section)
const T = {
  barStart: 0.06,
  barEnd: 0.32,
  stall: 0.34,
  flatten: [0.4, 0.48] as const,
  split: [0.48, 0.54] as const,
  dock: [0.56, 0.84] as const,
};

const SLAB_COUNT = 4;

const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);
const seg = (v: number, a: number, b: number) => clamp01((v - a) / (b - a));
const easeOut = (t: number) => 1 - Math.pow(1 - t, 3);
const easeInOut = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);

interface DockTarget {
  dx: number;
  dy: number;
  sx: number;
  sy: number;
}

function Pill({ label, index, progress, scrubbed }: { label: string; index: number; progress: MotionValue<number>; scrubbed: boolean }) {
  const f = PILL_FLIGHT[index];
  const t = useTransform(progress, (v) => easeOut(seg(v, f.at - 0.08, f.at)));
  const x = useTransform(t, (v) => (1 - v) * f.x);
  const y = useTransform(t, (v) => (1 - v) * f.y);
  const rotate = useTransform(t, (v) => (1 - v) * f.r + (index - 1) * 4);
  const opacity = useTransform(progress, (v) => clamp01(easeOut(seg(v, f.at - 0.08, f.at)) / 0.15) * (1 - 0.55 * seg(v, T.split[0], T.split[1] + 0.06)));
  return (
    <m.span
      className={clsx('lx-pill', styles.lifePill, styles[`lifePill${index}`])}
      style={scrubbed ? { x, y, rotate, opacity } : { rotate: (index - 1) * 4 }}
    >
      {label}
    </m.span>
  );
}

function Crack({ index, d, progress, scrubbed }: { index: number; d: string; progress: MotionValue<number>; scrubbed: boolean }) {
  const at = PILL_FLIGHT[index].at;
  const draw = useTransform(progress, (v) => 1 - easeOut(seg(v, at, at + 0.035)));
  return (
    <m.path
      d={d}
      pathLength={1}
      className={styles.crack}
      style={scrubbed ? { strokeDashoffset: draw } : { strokeDashoffset: 0 }}
    />
  );
}

function Slab({
  index,
  progress,
  targets,
}: {
  index: number;
  progress: MotionValue<number>;
  targets: React.MutableRefObject<DockTarget[]>;
}) {
  const opacity = useTransform(progress, (v) => {
    const appear = seg(v, T.split[0], T.split[0] + 0.02);
    const dockEnd = T.dock[0] + index * 0.035 + 0.2;
    const fade = seg(v, dockEnd - 0.02, dockEnd + 0.03);
    return appear * (1 - fade);
  });
  const motion = useTransform(progress, (v) => {
    const spread = easeOut(seg(v, T.split[0], T.split[1]));
    const start = T.dock[0] + index * 0.035;
    const travel = easeInOut(seg(v, start, start + 0.2));
    return { spread, travel };
  });
  const x = useTransform(motion, ({ spread, travel }) => {
    const tg = targets.current[index];
    const fan = (index - 1.5) * 10 * spread;
    return fan * (1 - travel) + (tg ? tg.dx * travel : 0);
  });
  const y = useTransform(motion, ({ spread, travel }) => {
    const tg = targets.current[index];
    const gap = (index - 1.5) * 14 * spread;
    return gap * (1 - travel) + (tg ? tg.dy * travel : 0);
  });
  const scaleX = useTransform(motion, ({ travel }) => {
    const tg = targets.current[index];
    return tg ? 1 + (tg.sx - 1) * travel : 1;
  });
  const scaleY = useTransform(motion, ({ travel }) => {
    const tg = targets.current[index];
    return tg ? 1 + (tg.sy - 1) * travel : 1;
  });
  const rotate = useTransform(motion, ({ spread, travel }) => (index % 2 ? 3 : -3) * spread * (1 - travel));

  return (
    <m.span className={styles.slab} style={{ opacity, x, y, scaleX, scaleY, rotate }} aria-hidden="true">
      <span className={clsx('lx-mono', styles.slabLabel)}>{`0${index + 1}`}</span>
    </m.span>
  );
}

function RoutingRow({
  item,
  index,
  progress,
  scrubbed,
  dockRef,
}: {
  item: RoutingItem;
  index: number;
  progress: MotionValue<number>;
  scrubbed: boolean;
  dockRef: (node: HTMLSpanElement | null) => void;
}) {
  const arrive = T.dock[0] + index * 0.035 + 0.19;
  const fill = useTransform(progress, (v) => `inset(0 ${(1 - easeOut(seg(v, arrive, arrive + 0.04))) * 100}% 0 0 round 999px)`);
  const textOpacity = useTransform(progress, (v) => seg(v, arrive + 0.01, arrive + 0.05));
  const rowOpacity = useTransform(progress, (v) => 0.45 + 0.55 * seg(v, T.split[0], T.split[1]));

  return (
    <m.li className={styles.route} style={scrubbed ? { opacity: rowOpacity } : undefined}>
      <span className={styles.condition}>
        <span className={styles.conditionIcon}>{item.icon}</span>
        {item.condition}
      </span>
      <span className={styles.routeLine} aria-hidden="true" />
      <span ref={dockRef} className={styles.dock}>
        <m.span className={styles.dockFill} style={scrubbed ? { clipPath: fill } : undefined} aria-hidden="true" />
        <m.span className={styles.outcome} style={scrubbed ? { opacity: textOpacity } : undefined}>
          {item.outcome}
        </m.span>
      </span>
    </m.li>
  );
}

export function CoreFlipSection({ id = 'core-flip', className }: CoreFlipSectionProps) {
  const sectionRef = useRef<HTMLElement>(null);
  const sceneRef = useRef<HTMLDivElement>(null);
  const slabLayerRef = useRef<HTMLDivElement>(null);
  const dockRefs = useRef<(HTMLSpanElement | null)[]>([]);
  const targets = useRef<DockTarget[]>([]);

  const reduced = useReducedMotionPref();
  const wide = useMinWidth(960);
  const scrubbed = wide && !reduced;

  const sceneProgress = useSceneProgress(sectionRef);
  const staticProgress = useMotionValue(1);
  const progress = scrubbed ? sceneProgress : staticProgress;

  const cubeVisible = useInViewLive(sceneRef);
  const [idle, setIdle] = useState(true);
  useMotionValueEvent(sceneProgress, 'change', (v) => setIdle(v < T.flatten[0]));

  // Block: tilt flattens before the split, nudges on each hit, then hands over to the slabs.
  const flat = useTransform(progress, (v) => easeInOut(seg(v, T.flatten[0], T.flatten[1])));
  const rotateX = useTransform(flat, (v) => -14 * (1 - v));
  const rotateY = useTransform(flat, (v) => -26 * (1 - v));
  const nudge = useTransform(progress, (v) =>
    PILL_FLIGHT.reduce((acc, f, i) => {
      const t = seg(v, f.at, f.at + 0.03);
      return acc + Math.sin(t * Math.PI) * (i % 2 ? 9 : -9);
    }, 0)
  );
  const cubeOpacity = useTransform(progress, (v) => 1 - seg(v, T.split[0], T.split[0] + 0.02));
  const ghostOpacity = useTransform(progress, (v) => seg(v, T.split[0], T.split[1] + 0.04));

  // Progress bar crawls to 3%, then stalls red.
  const barFill = useTransform(progress, (v) => 0.03 * easeOut(seg(v, T.barStart, T.barEnd)));
  const stallOpacity = useTransform(progress, (v) => seg(v, T.stall - 0.02, T.stall));

  const measure = useCallback(() => {
    const layer = slabLayerRef.current;
    if (!layer) return;
    const base = layer.getBoundingClientRect();
    const slabH = base.height / SLAB_COUNT;
    targets.current = dockRefs.current.map((dock, i) => {
      if (!dock) return { dx: 0, dy: 0, sx: 1, sy: 1 };
      const r = dock.getBoundingClientRect();
      return {
        dx: r.left - base.left,
        dy: r.top - (base.top + i * slabH),
        sx: r.width / base.width,
        sy: r.height / slabH,
      };
    });
  }, []);

  useLayoutEffect(() => {
    if (!scrubbed) return;
    measure();
    const scene = sceneRef.current;
    if (!scene || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(measure);
    observer.observe(scene);
    return () => observer.disconnect();
  }, [scrubbed, measure]);

  return (
    <section
      ref={sectionRef}
      id={id}
      data-sky="dawn"
      className={clsx(styles.section, scrubbed && styles.scrubbed, className)}
    >
      {/* Remount on mode change so motion styles from the other mode never linger. */}
      <div key={scrubbed ? 'scrubbed' : 'static'} className={styles.stage}>
        <div className={clsx('lx-container', styles.inner)}>
          <header className={styles.header}>
            <p className="lx-eyebrow">The two-hour lie</p>
            <StrikeHeadline
              className={styles.headline}
              problem="Courses expect two free hours."
              answer="Undone adapts to your life."
            />
            <p className="lx-lede">Bring any normal YouTube video or playlist — no pre-made microlearning needed.</p>
          </header>

          <div ref={sceneRef} className={styles.scene}>
            <div className={clsx('lx-card', styles.panel, styles.panelPause)}>
              <h3 className={styles.panelTitle}>Pause Your Life</h3>

              <div className={styles.blockArea}>
                <div className={styles.cubeViewport}>
                  <m.div
                    className={styles.cubeTilt}
                    style={scrubbed ? { rotateX, rotateY, x: nudge, opacity: cubeOpacity } : { rotateX: -14, rotateY: -26 }}
                  >
                    <div
                      className={clsx(styles.cubeIdle, idle && cubeVisible && scrubbed && styles.cubeIdleOn)}
                    >
                      <div className={clsx(styles.face, styles.faceFront)}>
                        <span className={styles.blockBig}>2-Hour</span>
                        <span className={styles.blockSmall}>Study Block</span>
                        <svg className={styles.cracks} viewBox="0 0 240 160" preserveAspectRatio="none" aria-hidden="true">
                          <Crack index={0} progress={progress} scrubbed={scrubbed} d="M40 0 L58 38 L46 62 L70 96" />
                          <Crack index={1} progress={progress} scrubbed={scrubbed} d="M240 52 L196 70 L206 92 L168 118 L176 160" />
                          <Crack index={2} progress={progress} scrubbed={scrubbed} d="M0 128 L34 118 L52 136 L92 124" />
                        </svg>
                      </div>
                      <div className={clsx(styles.face, styles.faceBack)} />
                      <div className={clsx(styles.face, styles.faceRight)} />
                      <div className={clsx(styles.face, styles.faceLeft)} />
                      <div className={clsx(styles.face, styles.faceTop)} />
                      <div className={clsx(styles.face, styles.faceBottom)} />
                    </div>
                  </m.div>

                  {scrubbed && (
                    <m.div className={styles.ghost} style={{ opacity: ghostOpacity }} aria-hidden="true" />
                  )}
                  {scrubbed && (
                    <div ref={slabLayerRef} className={styles.slabLayer} aria-hidden="true">
                      {Array.from({ length: SLAB_COUNT }, (_, i) => (
                        <Slab key={i} index={i} progress={progress} targets={targets} />
                      ))}
                    </div>
                  )}
                </div>

                {LIFE_PILLS.map((label, i) => (
                  <Pill key={label} label={label} index={i} progress={progress} scrubbed={scrubbed} />
                ))}
              </div>

              <div className={styles.stalled}>
                <div className={styles.stalledRow}>
                  <span className={clsx('lx-mono', styles.stalledLabel)}>Saved playlist · 3%</span>
                  <m.span
                    className={styles.stalledTag}
                    style={scrubbed ? { opacity: stallOpacity } : undefined}
                    aria-hidden="true"
                  >
                    stalled
                  </m.span>
                </div>
                <div className={styles.track} aria-hidden="true">
                  <m.span className={styles.trackFill} style={{ scaleX: scrubbed ? barFill : 0.03 }} />
                  <m.span
                    className={styles.trackStall}
                    style={scrubbed ? { scaleX: barFill, opacity: stallOpacity } : { scaleX: 0.03 }}
                  />
                </div>
              </div>
            </div>

            <div className={clsx('lx-card', styles.panel, styles.panelAdapt)}>
              <h3 className={styles.panelTitle}>Adapted to Your Life</h3>
              <ul className={styles.routes}>
                {ROUTING_ITEMS.map((item, i) => (
                  <RoutingRow
                    key={item.id}
                    item={item}
                    index={i}
                    progress={progress}
                    scrubbed={scrubbed}
                    dockRef={(node) => {
                      dockRefs.current[i] = node;
                    }}
                  />
                ))}
              </ul>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
