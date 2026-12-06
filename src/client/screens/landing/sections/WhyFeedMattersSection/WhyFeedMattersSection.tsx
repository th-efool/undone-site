'use client';

import React, { useLayoutEffect, useRef, useState } from 'react';
import clsx from 'clsx';
import { m, useMotionValue, useTransform, type MotionValue } from 'framer-motion';
import {
  Reveal,
  StrikeHeadline,
  useMinWidth,
  useReducedMotionPref,
  useSceneProgress,
} from '@/src/client/screens/landing/system';
import styles from './WhyFeedMattersSection.module.css';

export interface WhyFeedMattersSectionProps {
  id?: string;
  className?: string;
}

const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);
const seg = (v: number, a: number, b: number) => clamp01((v - a) / (b - a));
const easeOut = (t: number) => 1 - Math.pow(1 - t, 3);
const easeIn = (t: number) => t * t;
const easeInOut = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);

/** Each card plays inside its own slice of the pinned scroll. */
const WINDOWS = {
  rigid: [0.06, 0.36] as const,
  summary: [0.34, 0.64] as const,
  feed: [0.62, 0.92] as const,
};

/** Maps global scene progress into a card's local 0 → 1. */
function useLocal(progress: MotionValue<number>, [a, b]: readonly [number, number]) {
  return useTransform(progress, (v) => seg(v, a, b));
}

function formatClock(totalSeconds: number) {
  const s = Math.round(totalSeconds);
  const h = Math.floor(s / 3600);
  const mm = String(Math.floor((s % 3600) / 60)).padStart(2, '0');
  const ss = String(s % 60).padStart(2, '0');
  return `${h}:${mm}:${ss}`;
}

function Stamp({ local, at, children, tone }: { local: MotionValue<number>; at: number; children: React.ReactNode; tone: 'strike' | 'ink' }) {
  const t = useTransform(local, (v) => easeOut(seg(v, at, at + 0.12)));
  const scale = useTransform(t, (v) => 1.5 - 0.5 * v);
  const opacity = useTransform(t, (v) => clamp01(v / 0.3));
  return (
    <m.span className={clsx(styles.stamp, tone === 'strike' ? styles.stampStrike : styles.stampInk)} style={{ scale, opacity, rotate: -6 }}>
      {children}
    </m.span>
  );
}

/* ---------- Card 1 · 2-Hour Rigid Courses ---------- */
function Thumb({ local, index }: { local: MotionValue<number>; index: number }) {
  const at = 0.02 + index * 0.03;
  const opacity = useTransform(local, (v) => 0.25 + 0.75 * easeOut(seg(v, at, at + 0.06)));
  const y = useTransform(local, (v) => 8 * (1 - easeOut(seg(v, at, at + 0.06))));
  const dim = useTransform(local, (v) => (index === 0 ? 0 : 0.55 * seg(v, 0.74, 0.82)));
  return (
    <m.span className={clsx(styles.thumb, index === 0 && styles.thumbActive)} style={{ opacity, y }}>
      <span className={styles.thumbLines} />
      <m.span className={styles.thumbDim} style={{ opacity: dim }} />
    </m.span>
  );
}

function RigidVisual({ local, scrubbed }: { local: MotionValue<number>; scrubbed: boolean }) {
  const clock = useTransform(local, (v) => formatClock(9900 * easeOut(seg(v, 0.05, 0.45))));
  const head = useTransform(local, (v) => 0.03 * easeOut(seg(v, 0.5, 0.72)));
  return (
    <div className={styles.rigid}>
      <div className={styles.thumbGrid} aria-hidden="true">
        {Array.from({ length: 12 }, (_, i) => (scrubbed ? <Thumb key={i} local={local} index={i} /> : (
          <span key={i} className={clsx(styles.thumb, i === 0 && styles.thumbActive, i > 0 && styles.thumbStatic)}>
            <span className={styles.thumbLines} />
          </span>
        )))}
      </div>
      <div className={styles.stampSlot}>
        {scrubbed ? (
          <Stamp local={local} at={0.8} tone="strike">Stalled at 3%</Stamp>
        ) : (
          <span className={clsx(styles.stamp, styles.stampStrike, styles.stampStatic)}>Stalled at 3%</span>
        )}
      </div>
      <div className={styles.player} aria-hidden="true">
        <span className={styles.playIcon} />
        <span className={styles.playerTrack}>
          <m.span className={styles.playerFill} style={{ scaleX: scrubbed ? head : 0.03 }} />
        </span>
        {scrubbed ? (
          <m.span className={clsx('lx-mono', styles.clock)}>{clock}</m.span>
        ) : (
          <span className={clsx('lx-mono', styles.clock)}>2:45:00</span>
        )}
      </div>
    </div>
  );
}

/* ---------- Card 2 · 2-Minute Summary Apps ---------- */
const SCRAPS = [
  { x: -46, r: -28, left: '58%' },
  { x: 22, r: 36, left: '66%' },
  { x: -12, r: 14, left: '74%' },
  { x: 40, r: -40, left: '82%' },
  { x: 8, r: 22, left: '70%' },
];

function DepthBar({ local, index, scrubbed }: { local: MotionValue<number>; index: number; scrubbed: boolean }) {
  const at = 0.14 + index * 0.14;
  const fall = useTransform(local, (v) => easeIn(seg(v, at, at + 0.22)));
  const y = useTransform(fall, (v) => v * 90);
  const rotate = useTransform(fall, (v) => v * (index % 2 ? 18 : -14));
  const opacity = useTransform(fall, (v) => (v < 0.6 ? 1 - (v / 0.6) * 0.2 : 0.8 * (1 - (v - 0.6) / 0.4)));
  return (
    <div className={styles.depthRow}>
      <span className={styles.depthKeep}>Real Depth</span>
      <m.span
        className={styles.depthCut}
        style={scrubbed ? { y, rotate, opacity } : { opacity: 0 }}
        aria-hidden="true"
      />
    </div>
  );
}

function Scrap({ local, index }: { local: MotionValue<number>; index: number }) {
  const s = SCRAPS[index];
  const t = useTransform(local, (v) => easeIn(seg(v, 0.5 + index * 0.04, 0.78 + index * 0.03)));
  const y = useTransform(t, (v) => -20 + v * 120);
  const x = useTransform(t, (v) => v * s.x);
  const rotate = useTransform(t, (v) => v * s.r * 3);
  const opacity = useTransform(t, (v) => (v < 0.1 ? v / 0.1 : v < 0.85 ? 1 : 1 - ((v - 0.85) / 0.15) * 0.45));
  return <m.span className={styles.scrap} style={{ left: s.left, x, y, rotate, opacity }} />;
}

function SummaryVisual({ local, scrubbed }: { local: MotionValue<number>; scrubbed: boolean }) {
  const scissorsY = useTransform(local, (v) => `${easeOut(seg(v, 0.08, 0.62)) * 100}%`);
  return (
    <div className={styles.summary}>
      <div className={styles.cutZone}>
        <span className={styles.cutLine} aria-hidden="true" />
        <m.span className={styles.scissors} style={scrubbed ? { top: scissorsY } : { top: '100%' }} aria-hidden="true">
          <svg width="26" height="26" viewBox="0 0 24 24" fill="none">
            <circle cx="6" cy="6" r="3" stroke="currentColor" strokeWidth="1.8" />
            <circle cx="6" cy="18" r="3" stroke="currentColor" strokeWidth="1.8" />
            <path d="M8.5 7.5 20 17M8.5 16.5 20 7" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
          </svg>
        </m.span>
        {[0, 1, 2].map((i) => (
          <DepthBar key={i} local={local} index={i} scrubbed={scrubbed} />
        ))}
        {scrubbed && (
          <div className={styles.scraps} aria-hidden="true">
            {SCRAPS.map((_, i) => (
              <Scrap key={i} local={local} index={i} />
            ))}
          </div>
        )}
      </div>
      <div className={styles.stampSlot}>
        {scrubbed ? (
          <Stamp local={local} at={0.8} tone="ink">Watered-down trivia ✕</Stamp>
        ) : (
          <span className={clsx(styles.stamp, styles.stampInk, styles.stampStatic)}>Watered-down trivia ✕</span>
        )}
      </div>
    </div>
  );
}

/* ---------- Card 3 · Undone Adaptive Feed ---------- */
function FeedVisual({ local, scrubbed }: { local: MotionValue<number>; scrubbed: boolean }) {
  const pulse = useTransform(local, (v) => 1 + 0.04 * Math.sin(seg(v, 0.02, 0.18) * Math.PI));
  const trunk = useTransform(local, (v) => 1 - easeOut(seg(v, 0.16, 0.4)));
  const matchOpacity = useTransform(local, (v) => easeOut(seg(v, 0.36, 0.48)));
  const matchY = useTransform(matchOpacity, (v) => (1 - v) * 10);
  const branch = useTransform(local, (v) => 1 - easeOut(seg(v, 0.5, 0.72)));
  const tile = useTransform(local, (v) => easeOut(seg(v, 0.68, 0.84)));
  const tileY = useTransform(tile, (v) => (1 - v) * 12);

  return (
    <div className={styles.feed}>
      <m.div className={styles.source} style={scrubbed ? { scale: pulse } : undefined}>
        <span className={styles.sourceTitle}>Your Real Playlists · 100% Depth</span>
        <span className={styles.sourceBar} aria-hidden="true" />
        <span className={clsx(styles.sourceBar, styles.sourceBarShort)} aria-hidden="true" />
      </m.div>

      <svg className={styles.route} viewBox="0 0 200 150" preserveAspectRatio="none" aria-hidden="true">
        <m.path d="M100 0 V58" pathLength={1} style={{ strokeDashoffset: scrubbed ? trunk : 0 }} />
        <m.path d="M100 92 C100 118 46 112 46 150" pathLength={1} style={{ strokeDashoffset: scrubbed ? branch : 0 }} />
        <m.path d="M100 92 C100 118 154 112 154 150" pathLength={1} style={{ strokeDashoffset: scrubbed ? branch : 0 }} />
      </svg>

      <m.span className={styles.match} style={scrubbed ? { opacity: matchOpacity, y: matchY } : undefined}>
        Matched to right now
      </m.span>

      <div className={styles.tiles}>
        {['7 min', '9 min'].map((label) => (
          <m.span key={label} className={styles.tile} style={scrubbed ? { opacity: tile, y: tileY } : undefined}>
            <span className={styles.tilePlay} aria-hidden="true" />
            <span className="lx-mono">{label}</span>
          </m.span>
        ))}
      </div>
    </div>
  );
}

interface CardSpec {
  key: 'rigid' | 'summary' | 'feed';
  pill: string;
  caption: string;
}

const CARDS: CardSpec[] = [
  { key: 'rigid', pill: '2-Hour Rigid Courses', caption: 'Demands two free hours you never have.' },
  { key: 'summary', pill: '2-Minute Summary Apps', caption: 'Shrinks courses by stripping out depth.' },
  { key: 'feed', pill: 'Undone Adaptive Feed', caption: 'Full-depth courses you chose, adapted live to you.' },
];

function Card({ spec, local, scrubbed, index }: { spec: CardSpec; local: MotionValue<number>; scrubbed: boolean; index: number }) {
  const featured = spec.key === 'feed';
  const body = (
    <article className={clsx('lx-card', styles.card, featured && styles.cardFeatured)}>
      <div className={styles.cardTop}>
        <span className={clsx('lx-mono', styles.cardIndex)}>{`0${index + 1}`}</span>
        <span className={clsx('lx-pill', styles.cardPill, featured && styles.cardPillFeatured)}>{spec.pill}</span>
      </div>
      <div className={styles.visual}>
        {spec.key === 'rigid' && <RigidVisual local={local} scrubbed={scrubbed} />}
        {spec.key === 'summary' && <SummaryVisual local={local} scrubbed={scrubbed} />}
        {spec.key === 'feed' && <FeedVisual local={local} scrubbed={scrubbed} />}
      </div>
      <p className={styles.caption}>{spec.caption}</p>
    </article>
  );
  if (scrubbed) return body;
  return (
    <Reveal index={index} className={styles.cardWrap}>
      {body}
    </Reveal>
  );
}

export function WhyFeedMattersSection({ id = 'why-the-feed', className }: WhyFeedMattersSectionProps) {
  const sectionRef = useRef<HTMLElement>(null);
  const viewportRef = useRef<HTMLDivElement>(null);
  const trackRef = useRef<HTMLDivElement>(null);
  const [overflow, setOverflow] = useState(0);

  const reduced = useReducedMotionPref();
  const wide = useMinWidth(1024);
  const scrubbed = wide && !reduced;

  const sceneProgress = useSceneProgress(sectionRef);
  const staticProgress = useMotionValue(1);
  const progress = scrubbed ? sceneProgress : staticProgress;

  const rigid = useLocal(progress, WINDOWS.rigid);
  const summary = useLocal(progress, WINDOWS.summary);
  const feed = useLocal(progress, WINDOWS.feed);
  const locals = { rigid, summary, feed };

  // Hold card 1 while it plays, then glide so the Undone card lands in view for its own beat.
  const trackX = useTransform(progress, (v) => -overflow * easeInOut(seg(v, 0.3, 0.66)));

  useLayoutEffect(() => {
    if (!scrubbed) return;
    const measure = () => {
      const vp = viewportRef.current;
      const track = trackRef.current;
      if (!vp || !track) return;
      // The track may bleed past the container; stop when its right edge mirrors the left margin.
      const left = vp.getBoundingClientRect().left;
      setOverflow(Math.max(0, left + track.scrollWidth - (window.innerWidth - left)));
    };
    measure();
    window.addEventListener('resize', measure);
    return () => window.removeEventListener('resize', measure);
  }, [scrubbed]);

  return (
    <section
      ref={sectionRef}
      id={id}
      data-sky="day"
      className={clsx(styles.section, scrubbed && styles.scrubbed, className)}
    >
      {/* Remount on mode change so motion styles from the other mode never linger. */}
      <div key={scrubbed ? 'scrubbed' : 'static'} className={styles.stage}>
        <div className={clsx('lx-container', styles.inner)}>
          <header className={styles.header}>
            <p className="lx-eyebrow">Why the feed</p>
            <StrikeHeadline
              className={styles.headline}
              problem="The secret wasn’t shorter videos."
              answer="It was the feed."
            />
            <p className="lx-lede">Feeds won by adapting to your attention — not shrinking real depth.</p>
          </header>

          <div ref={viewportRef} className={styles.viewport}>
            <m.div ref={trackRef} className={styles.track} style={scrubbed ? { x: trackX } : undefined}>
              {CARDS.map((spec, i) => (
                <Card key={spec.key} spec={spec} local={locals[spec.key]} scrubbed={scrubbed} index={i} />
              ))}
            </m.div>
          </div>
        </div>
      </div>
    </section>
  );
}
