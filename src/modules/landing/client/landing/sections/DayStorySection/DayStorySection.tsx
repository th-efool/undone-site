'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import type { CSSProperties, PointerEvent, ReactNode } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import clsx from 'clsx';
import { useMotionValueEvent, useScroll, useSpring } from 'framer-motion';
import { ArrowLeft, ArrowRight, Headphones, Moon, Sparkles, Timer } from 'lucide-react';
import { FeedPlayer } from './FeedPlayer';
import {
  COURSE, END, MINUTES_TODAY, PARTS, PART_SPANS, RESTS, SCENES, TURN, cloudPath, frameAt, percentWatched, playedScenes, ramp,
} from './story';
import type { MomentId, Scene } from './story';
import styles from './DayStory.module.css';

export interface DayStorySectionProps {
  id?: string;
  className?: string;
}

const CHIPS: { id: MomentId; label: string; icon: ReactNode }[] = [
  { id: 'bus', label: 'On a bus', icon: <Headphones /> },
  { id: 'ten', label: '10 minutes', icon: <Timer /> },
  { id: 'curious', label: 'Curious', icon: <Sparkles /> },
  { id: 'tired', label: 'Tired', icon: <Moon /> },
];
/** The painted figures' own sizes. All five were drawn at one scale. */
const HER: Record<Scene['id'], [number, number]> = { desk: [736, 790], bus: [656, 932], ten: [406, 1026], curious: [504, 998], tired: [1154, 768] };
const ICONS = Object.fromEntries(CHIPS.map(({ id, icon }) => [id, icon]));
const CLOUD = cloudPath();
const STOPS = [RESTS[0], TURN, ...RESTS.slice(1), END];
const lerp = (a: number, b: number, x: number) => a + (b - a) * x;
const reducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

interface Box { x: number; y: number; w: number; h: number }

export function DayStorySection({ id = 'how-it-works', className }: DayStorySectionProps) {
  const track = useRef<HTMLElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const scenes = useRef<(HTMLDivElement | null)[]>([]);
  const walls = useRef<(HTMLDivElement | null)[]>([]);
  const parts = useRef<(HTMLSpanElement | null)[]>([]);
  const reel = useRef<HTMLDivElement>(null);
  const place = useRef(0);
  const drag = useRef({ on: false, x: 0, by: 0 });
  const boxes = useRef<{ w: number; ribbon: Box; map: Box; end: Box } | null>(null);
  const [now, setNow] = useState({ scene: 0, made: false, ended: false, played: 0, percent: 3 });
  const [awake, setAwake] = useState(false);

  const { scrollYProgress } = useScroll({ target: track, offset: ['start start', 'end end'] });
  const smooth = useSpring(scrollYProgress, { stiffness: 140, damping: 30, mass: 0.35 });

  const paint = useCallback((p: number) => {
    place.current = p;
    const root = stage.current;
    const box = boxes.current;
    if (!root || !box) return;
    const frame = frameAt(p);
    const day = Math.min(SCENES.length - 1, Math.max(0, frame.day + drag.current.by));

    // The day: each scene is one screen wide, and its words and its woman hold still while the wall wipes past them.
    scenes.current.forEach((node, index) => {
      if (!node) return;
      const away = index - day;
      node.style.visibility = Math.abs(away) < 1 ? 'visible' : 'hidden';
      node.style.transform = `translate3d(${away * box.w}px,0,0)`;
      node.style.setProperty('--hold', `${-away * box.w}px`);
      node.style.setProperty('--slow', `${-away * box.w * 0.16}px`);
    });
    walls.current.forEach((node, index) => {
      if (!node) return;
      const away = index + 1 - day;
      node.style.visibility = away > -0.4 && away < 1.4 ? 'visible' : 'hidden';
      node.style.transform = `translate3d(${away * box.w}px,0,0) translateX(-50%)`;
    });
    reel.current?.style.setProperty('--feed', day.toFixed(4));

    root.style.setProperty('--made', frame.made.toFixed(4));
    root.style.setProperty('--ended', frame.ended.toFixed(4));

    // The long video: one strip wider than the screen, then the map of its parts, then one strip again.
    const apart = ramp(frame.made, 0, 0.45);
    // It gathers into the player first and only then drops, so it never crosses her.
    const shrink = ramp(frame.made, 0.2, 0.75);
    const drop = ramp(frame.made, 0.5, 1);
    const from = box.ribbon;
    const mix = (key: keyof Box, by = shrink) => lerp(lerp(from[key], box.map[key], by), box.end[key], frame.ended);
    const strip = { x: mix('x'), y: mix('y', drop), w: mix('w'), h: mix('h', drop) };
    const gap = lerp(lerp(0, 14, apart), 3, shrink);
    parts.current.forEach((node, index) => {
      if (!node) return;
      const span = PART_SPANS[index];
      // Parts leave one after another, from the middle out.
      const hop = Math.sin(Math.PI * apart) * (index % 2 ? 1 : -1) * 7 * (1 - shrink);
      node.style.transform = `translate3d(${strip.x + span.start * strip.w + gap / 2}px,${strip.y + hop}px,0)`;
      node.style.width = `${Math.max(2, span.size * strip.w - gap)}px`;
      node.style.height = `${strip.h}px`;
    });

    const next = {
      scene: Math.round(day),
      made: frame.made > 0.5,
      ended: frame.ended > 0.5,
      played: playedScenes(day).length,
      percent: percentWatched(day),
    };
    setNow((old) => (Object.keys(next) as (keyof typeof next)[]).every((key) => old[key] === next[key]) ? old : next);
  }, []);

  // Where the strip starts, where the map sits and where the strip ends up, in the stage's own pixels.
  useEffect(() => {
    const root = stage.current;
    if (!root) return;
    const measure = () => {
      const origin = root.getBoundingClientRect();
      const find = (name: string): Box => {
        const rect = root.querySelector(`[data-slot="${name}"]`)!.getBoundingClientRect();
        return { x: rect.left - origin.left, y: rect.top - origin.top, w: rect.width, h: rect.height };
      };
      boxes.current = { w: origin.width, ribbon: find('ribbon'), map: find('map'), end: find('end') };
      paint(place.current);
    };
    measure();
    root.dataset.ready = 'true';
    const size = new ResizeObserver(measure);
    size.observe(root);
    const seen = new IntersectionObserver(([entry]) => setAwake(entry.isIntersecting));
    seen.observe(root);
    return () => { size.disconnect(); seen.disconnect(); };
  }, [paint]);

  useMotionValueEvent(smooth, 'change', (p) => { if (!reducedMotion()) paint(p); });

  const goTo = useCallback((p: number) => {
    const node = track.current;
    if (!node) return;
    if (reducedMotion()) return paint(p);
    const top = node.getBoundingClientRect().top + window.scrollY;
    window.scrollTo({ top: top + p * (node.offsetHeight - window.innerHeight), behavior: 'smooth' });
  }, [paint]);

  const step = (by: 1 | -1) => {
    const here = STOPS.reduce((best, stop, index) => (Math.abs(stop - place.current) < Math.abs(STOPS[best] - place.current) ? index : best), 0);
    goTo(STOPS[Math.min(STOPS.length - 1, Math.max(0, here + by))]);
  };

  // Swiping the feed drags the day along with it. Letting go carries on to the next moment, or falls back.
  const settle = useCallback((from: number, to: number) => {
    const start = performance.now();
    const tick = (time: number) => {
      const x = Math.min(1, (time - start) / 420);
      drag.current.by = lerp(from, to, 1 - (1 - x) ** 3);
      paint(place.current);
      if (x < 1 && !drag.current.on) requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  }, [paint]);

  const hold = {
    onPointerDown: (event: PointerEvent<HTMLElement>) => {
      if (!now.made || now.ended || event.button !== 0) return;
      drag.current = { on: true, x: event.clientX, by: 0 };
      event.currentTarget.setPointerCapture(event.pointerId);
    },
    onPointerMove: (event: PointerEvent<HTMLElement>) => {
      if (!drag.current.on) return;
      drag.current.by = (drag.current.x - event.clientX) / event.currentTarget.offsetWidth;
      paint(place.current);
    },
    onPointerUp: () => {
      if (!drag.current.on) return;
      const { by } = drag.current;
      drag.current.on = false;
      const scene = Math.round(frameAt(place.current).day);
      const target = Math.min(SCENES.length - 1, Math.max(0, scene + (Math.abs(by) > 0.12 ? Math.sign(by) : 0)));
      if (target !== scene) goTo(target === 0 ? TURN : RESTS[target]);
      settle(by, 0);
    },
    onPointerCancel: () => {
      if (!drag.current.on) return;
      drag.current.on = false;
      settle(drag.current.by, 0);
    },
  };

  const lit = new Set(SCENES.slice(1, now.played + 1).map((scene) => scene.clip.part));
  const active = now.made && !now.ended ? SCENES[now.scene] : null;

  return (
    <section ref={track} id={id} aria-labelledby={`${id}-heading`} className={clsx(styles.section, className)}>
      <span id="player-showcase" className={styles.anchor} aria-hidden="true" />
      <div ref={stage} className={styles.stage} data-scene={SCENES[now.scene].id} data-made={now.made || undefined} data-ended={now.ended || undefined} data-awake={awake || undefined}>
        {SCENES.map((scene, index) => (
          <div key={scene.id} ref={(node) => { scenes.current[index] = node; }} className={styles.scene} data-place={scene.id}>
            <Place scene={scene} />
            <div className={styles.hold}>
              <div className={styles.copy}>
                <p className={styles.time}>{scene.time}</p>
                {index === 0 ? (
                  <>
                    <h2 id={`${id}-heading`} className={clsx(styles.line, styles.before)}>{scene.lead} <em>{scene.accent}</em></h2>
                    <p className={clsx(styles.line, styles.after)}>Undone makes it <em>fit.</em></p>
                  </>
                ) : (
                  <p className={clsx(styles.line, scene.id === 'tired' && styles.last)}>{scene.lead} <em>{scene.accent}</em></p>
                )}
                {scene.id === 'tired' && (
                  <p className={clsx(styles.line, styles.finale)}>{MINUTES_TODAY} minutes today. <em>None of it planned.</em></p>
                )}
              </div>
              <Image src={`/images/landing/day/her-${scene.id}.webp`} alt="" width={HER[scene.id][0]} height={HER[scene.id][1]} sizes="(max-width: 768px) 70vw, 40vw" className={styles.her} />
              <i className={styles.dots} aria-hidden="true"><b /><b /><b /></i>
            </div>
          </div>
        ))}
        {SCENES.slice(1).map((scene, index) => (
          <div key={scene.id} ref={(node) => { walls.current[index] = node; }} className={styles.wall} data-into={scene.id} aria-hidden="true" />
        ))}

        <div className={styles.cloud}>
          <svg className={styles.puffs} viewBox="0 0 920 660" preserveAspectRatio="none" aria-hidden="true">
            <path className={styles.cream} d={CLOUD} />
            <path className={styles.black} d={CLOUD} />
          </svg>

          <div className={styles.long}>
            <strong>{COURSE.length}</strong>
            <span>{COURSE.title}, full course. Stopped at {COURSE.stoppedAt}</span>
            <i data-slot="ribbon" />
          </div>

          <FeedPlayer scene={now.scene} percent={now.percent} awake={awake && now.made && !now.ended} reelRef={reel} hold={hold} onStep={step} />

          <div className={styles.total} aria-hidden={!now.ended}>
            <p><span>3%</span><ArrowRight aria-hidden="true" /><strong>{now.percent}%</strong></p>
            <i data-slot="end" />
            <span>The same {COURSE.length} video.</span>
            <Link href="/quest/start" tabIndex={now.ended ? 0 : -1}>Try it with your long video</Link>
          </div>

        </div>

        <div className={styles.parts} aria-hidden="true">
          {PARTS.map((minutes, index) => {
            const scene = SCENES.find(({ clip }) => clip.part === index + 1);
            return (
              <span
                key={index}
                ref={(node) => { parts.current[index] = node; }}
                data-lit={lit.has(index + 1) || undefined}
                data-now={active?.clip.part === index + 1 || undefined}
                style={{ '--frame': `url(${(scene ?? SCENES[0]).clip.image})` } as CSSProperties}
              >
                {index === 0 && <u />}
                {scene && scene.id !== 'desk' && <b>{ICONS[scene.id]}</b>}
              </span>
            );
          })}
        </div>

        <div className={styles.chips} role="group" aria-label="Pick a moment">
          {CHIPS.map(({ id: moment, label, icon }) => {
            const index = SCENES.findIndex((scene) => scene.id === moment);
            return (
              <button key={moment} type="button" aria-pressed={active?.id === moment} onClick={() => goTo(RESTS[index])}>
                {icon}<span>{label}</span>
              </button>
            );
          })}
        </div>

        {/* Shown only when the visitor asked for less motion: there is no scroll to tell the story then. */}
        <div className={styles.steps}>
          <button type="button" aria-label="Back in the story" onClick={() => step(-1)}><ArrowLeft aria-hidden="true" /></button>
          <button type="button" aria-label="On in the story" onClick={() => step(1)}><ArrowRight aria-hidden="true" /></button>
        </div>
      </div>
    </section>
  );
}

/** What is behind her: a painted set, plus whatever in it moves. */
function Place({ scene }: { scene: Scene }) {
  return (
    <div className={styles.place} aria-hidden="true">
      {scene.id === 'bus' && <div className={styles.street}><i /></div>}
      <Image src={`/images/landing/day/place-${scene.id}.webp`} alt="" fill sizes="(max-aspect-ratio: 11/10) 180vh, 118vw" className={styles.back} />
    </div>
  );
}
