'use client';

import React, { useCallback, useLayoutEffect, useRef, useState } from 'react';
import Image from 'next/image';
import clsx from 'clsx';
import { m, useMotionValueEvent, useTransform } from 'framer-motion';
import {
  Crow,
  type CrowPose,
  type SkyTone,
  useInViewOnce,
  useMinWidth,
  useReducedMotionPref,
  useSceneProgress,
} from '@/src/client/screens/landing/system';
import styles from './EverydayMomentsSection.module.css';

export interface EverydayMomentsSectionProps {
  id?: string;
  className?: string;
}

type MomentKind = 'bus' | 'break' | 'tired' | 'curious';

interface Moment {
  kind: MomentKind;
  time: string;
  sky: SkyTone;
  pill: string;
  title: string;
  photo: { src: string; alt: string };
  crow?: CrowPose;
}

/* The day, in order: morning → midday → evening → night. */
const MOMENTS: readonly Moment[] = [
  {
    kind: 'bus',
    time: 'Morning',
    sky: 'day',
    pill: "When you're on a bus",
    title: 'Plays an audio-friendly segment hands-free.',
    photo: { src: '/images/landing/metro-ride.webp', alt: 'Commuter with headphones waiting on a metro platform' },
    crow: 'peek',
  },
  {
    kind: 'break',
    time: 'Midday',
    sky: 'day',
    pill: 'Have 10 minutes',
    title: 'Starts and finishes one complete 10-minute idea.',
    photo: { src: '/images/landing/coffee-break.webp', alt: 'Person holding a coffee mug during a short break' },
  },
  {
    kind: 'tired',
    time: 'Evening',
    sky: 'dusk',
    pill: "When you're tired",
    title: 'Gives a lighter, low-effort concept tonight.',
    photo: { src: '/images/landing/before-sleep.webp', alt: 'Person in bed lit by a phone screen at night' },
    crow: 'sleep',
  },
  {
    kind: 'curious',
    time: 'Night',
    sky: 'night',
    pill: 'Mood to explore',
    title: 'Opens a curious side-quest from saves.',
    photo: { src: '/images/landing/waiting.webp', alt: 'Hands browsing a phone on an orange armchair' },
    crow: 'look-up',
  },
];

/* Sky bands across the pinned scroll: the probe (viewport middle) moves from 50vh to 250vh of
   the 300vh section, so band edges sit at the midpoints between cards (p = 1/6, 1/2, 5/6). */
const SKY_BANDS: readonly { sky: SkyTone; top: string; height: string }[] = [
  { sky: 'day', top: '0%', height: '27.8%' },
  { sky: 'day', top: '27.8%', height: '22.2%' },
  { sky: 'dusk', top: '50%', height: '22.2%' },
  { sky: 'night', top: '72.2%', height: '27.8%' },
];

function PillIcon({ kind }: { kind: MomentKind }) {
  switch (kind) {
    case 'bus':
      return (
        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" aria-hidden="true">
          <path d="M4 13V12a8 8 0 0 1 16 0v1" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" />
          <rect x="3" y="13" width="4.5" height="7" rx="2.25" fill="currentColor" />
          <rect x="16.5" y="13" width="4.5" height="7" rx="2.25" fill="currentColor" />
        </svg>
      );
    case 'break':
      return (
        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" aria-hidden="true">
          <path d="M13.5 2.5L5.5 13.5H11.5L10.5 21.5L18.5 10.5H12.5L13.5 2.5Z" fill="#FFB000" />
        </svg>
      );
    case 'tired':
      return (
        <svg width="15" height="15" viewBox="0 0 16 16" fill="none" aria-hidden="true">
          <path d="M11.8 10.4A5.4 5.4 0 0 1 5.6 4.2a5.4 5.4 0 1 0 6.2 6.2Z" fill="#ECC029" stroke="#D8A712" strokeWidth="0.9" strokeLinejoin="round" />
        </svg>
      );
    case 'curious':
      return (
        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" aria-hidden="true">
          <circle cx="12" cy="12" r="9" stroke="currentColor" strokeWidth="2" />
          <path d="M15.5 8.5L13.4 13.4L8.5 15.5L10.6 10.6L15.5 8.5Z" fill="currentColor" />
        </svg>
      );
  }
}

const WAVE = [0.35, 0.6, 0.85, 0.5, 1, 0.7, 0.45, 0.9, 0.62, 0.38, 0.78, 0.55, 0.95, 0.48, 0.3];

function MomentVisual({ kind }: { kind: MomentKind }) {
  switch (kind) {
    case 'bus':
      return (
        <div className={clsx(styles.visual, styles.visualBus)}>
          <div className={styles.wave} aria-hidden="true">
            {WAVE.map((height, index) => (
              <i key={index} style={{ ['--h' as string]: height, ['--d' as string]: `${(index % 5) * 70}ms` }} />
            ))}
          </div>
          <span className={styles.bottomPill}>Audio part · 8 min</span>
        </div>
      );
    case 'break':
      return (
        <div className={clsx(styles.visual, styles.visualBreak)}>
          <div className={styles.ringWrap}>
            <svg className={styles.ring} viewBox="0 0 120 120" aria-hidden="true">
              <circle className={styles.ringBase} cx="60" cy="60" r="48" />
              <circle className={styles.ringFill} cx="60" cy="60" r="48" pathLength={1} />
            </svg>
            <span className={clsx('lx-mono', styles.ringValue)}>9 min</span>
          </div>
          <span className={clsx(styles.bottomPill, styles.breakTick)}>10m break ✓</span>
        </div>
      );
    case 'tired':
      return (
        <div className={clsx(styles.visual, styles.visualTired)}>
          <div className={styles.segments} aria-hidden="true">
            <span className={styles.segmentOn} />
            <span className={styles.segmentOn} />
            <span />
            <span />
          </div>
          <svg className={styles.orbs} viewBox="0 0 196 82" fill="none" aria-hidden="true">
            <circle className={styles.orbA} cx="48" cy="41" r="26" fill="#542CF6" fillOpacity="0.18" />
            <circle className={styles.orbB} cx="148" cy="41" r="26" fill="#F5A623" fillOpacity="0.24" />
            <path d="M48 41C78 24 114 64 148 41" stroke="#6133F6" strokeWidth="2.2" strokeLinecap="round" />
            <circle cx="48" cy="41" r="5.5" fill="#542CF6" />
            <circle cx="148" cy="41" r="4.5" fill="#F5A623" fillOpacity="0.8" />
          </svg>
          <span className={styles.bottomPill}>Light part · 6 min</span>
        </div>
      );
    case 'curious':
      return (
        <div className={clsx(styles.visual, styles.visualCurious)}>
          <svg className={styles.trail} viewBox="0 0 160 60" fill="none" aria-hidden="true">
            <circle cx="10" cy="44" r="4" fill="#510BF6" />
            <path d="M16 42C46 30 70 14 112 22" stroke="#510BF6" strokeWidth="2" strokeLinecap="round" strokeDasharray="4 6" />
            <path d="M104 15L114 22L104 28" stroke="#510BF6" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
          <span className={styles.compass} aria-hidden="true">
            <svg viewBox="0 0 48 48" fill="none">
              <path d="M24 4L28 20L44 24L28 28L24 44L20 28L4 24L20 20Z" fill="#510BF6" />
              <circle cx="24" cy="24" r="3" fill="#FFB000" />
            </svg>
          </span>
          <span className={styles.bottomPill}>Explore · 7 min</span>
        </div>
      );
  }
}

export function EverydayMomentsSection({ id = 'everyday-moments', className }: EverydayMomentsSectionProps) {
  const sectionRef = useRef<HTMLElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const trackRef = useRef<HTMLDivElement>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);

  const reduced = useReducedMotionPref();
  const isDesktop = useMinWidth(768);
  const staticMode = reduced || !isDesktop;

  const headingIn = useInViewOnce(headingRef, { threshold: 0.5 });
  const progress = useSceneProgress(sectionRef);
  const [distance, setDistance] = useState(0);
  const [active, setActive] = useState(0);

  const x = useTransform(progress, (value) => -value * distance);
  const timelineFill = useTransform(progress, (value) => `scaleX(${value})`);

  useMotionValueEvent(progress, 'change', (value) => {
    const next = Math.max(0, Math.min(MOMENTS.length - 1, Math.round(value * (MOMENTS.length - 1))));
    setActive(next);
  });

  const measure = useCallback(() => {
    const track = trackRef.current;
    const stage = stageRef.current;
    if (!track || !stage) return;
    setDistance(Math.max(0, track.scrollWidth - stage.clientWidth));
  }, []);

  useLayoutEffect(() => {
    measure();
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(() => measure());
    if (trackRef.current) observer.observe(trackRef.current);
    if (stageRef.current) observer.observe(stageRef.current);
    return () => observer.disconnect();
  }, [measure]);

  return (
    <section
      ref={sectionRef}
      id={id}
      data-sky="day"
      className={clsx(styles.section, staticMode && styles.static, className)}
    >
      {!staticMode &&
        SKY_BANDS.map((band, index) => (
          <span
            key={index}
            className={styles.skyBand}
            data-sky={band.sky}
            style={{ top: band.top, height: band.height }}
            aria-hidden="true"
          />
        ))}

      <div ref={stageRef} className={styles.stage}>
        <header className={clsx('lx-container', styles.header)}>
          <p className="lx-eyebrow">One day</p>
          <h2 ref={headingRef} className={clsx('lx-h2', styles.heading)} data-in={headingIn ? 'true' : 'false'}>
            Four moments that used to{' '}
            <span className={styles.waste}>
              go to waste.
              <svg className={styles.wasteInk} viewBox="0 0 400 20" preserveAspectRatio="none" aria-hidden="true">
                <path pathLength={1} d="M4 12 C 90 6, 170 15, 250 9 S 360 8, 396 11" />
              </svg>
            </span>
          </h2>
          <p className="lx-lede">Undone fits your saved courses into the day you already live.</p>
        </header>

        <m.div ref={trackRef} className={styles.track} style={staticMode ? undefined : { x }}>
          <div className={styles.timeline} aria-hidden="true">
            <m.span className={styles.timelineFill} style={staticMode ? undefined : { transform: timelineFill }} />
          </div>

          {MOMENTS.map((moment, index) => {
            const isActive = staticMode || index === active;
            return (
              <div
                key={moment.kind}
                className={styles.slot}
                data-sky={staticMode ? moment.sky : undefined}
                data-active={isActive ? 'true' : 'false'}
              >
                <span className={clsx('lx-mono', styles.time)}>
                  <span className={styles.timeDot} aria-hidden="true" />
                  {moment.time}
                </span>

                <div className={styles.print} aria-hidden="true">
                  <Image src={moment.photo.src} alt="" fill sizes="(min-width: 768px) 190px, 140px" loading="lazy" />
                </div>

                <article className={clsx('lx-card', styles.card)}>
                  {moment.crow && (
                    <Crow pose={moment.crow} width={72} className={clsx(styles.crow, styles[`crow_${moment.kind}`])} />
                  )}
                  <div className={styles.copy}>
                    <span className={clsx('lx-pill', styles.pill, styles[`pill_${moment.kind}`])}>
                      <PillIcon kind={moment.kind} />
                      {moment.pill}
                    </span>
                    <p className={styles.title}>{moment.title}</p>
                  </div>
                  <MomentVisual kind={moment.kind} />
                </article>
              </div>
            );
          })}
        </m.div>
      </div>
    </section>
  );
}
