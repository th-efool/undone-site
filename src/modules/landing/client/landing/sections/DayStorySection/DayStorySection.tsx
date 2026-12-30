'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import type { CSSProperties, PointerEvent } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import clsx from 'clsx';
import { useMotionValueEvent, useScroll, useSpring } from 'framer-motion';
import { ArrowLeft, ArrowRight } from 'lucide-react';
import { CHANNEL_ICONS, FeedPlayer, KIND_ICONS } from './FeedPlayer';
import {
  PARTS, PART_SPANS, PICK, READY, RESTS, SCENES, SCENE_COUNT, TURN, WISHES, cloudPath, frameAt, percentWatched, playedScenes, ramp, spotOf,
} from './story';
import type { ChannelId, Scene } from './story';
import type { Rest } from '../../pace/cadence';
import { glideTo, restsOf } from '../../pace/cadence';
import { Screens } from '../Screens';
import { HandStory } from './HandStory';
import styles from './DayStory.module.css';

export interface DayStorySectionProps {
  id?: string;
  className?: string;
}

/** The painted figures' own sizes. All were drawn at one scale. */
const HER: Record<Scene['id'], [number, number]> = { desk: [736, 790], ten: [406, 1026], curious: [504, 998] };
const CLOUD = cloudPath();
/** What the long strip is made of where none of today’s pieces sit. */
const FRAMES = ['page-pdf', 'clip-gold', 'page-book', 'clip-light', 'page-article', 'clip-leavitt', 'clip-dark'].map((name) => `/images/landing/day/${name}.webp`);
const TODAY = [{ kind: 'video', text: 'a short video' }, { kind: 'article', text: 'an article' }] as const;
/** What she saved, in the order she thinks of it. */
const SAVED = [['book', 287, 458, 'A 300-page book.'], ['video', 390, 339, 'A 13-hour video.'], ['tabs', 307, 356, 'Nine open tabs.']] as const;
/** One push of the wheel plays from one of these to the next. What comes before “Too much.” is quick, but can be hurried less than the rest, because it has to be read. The first time she uses the menu it takes its time, after that you know it. */
const CADENCE = restsOf(READY.map((at, index): Rest => [at, [950, 2000, 1300, 1200, 2000, 2100, 1500, 3000, 1500, 2600, 1100][index], [1, 1.2, 1.6, 1.6][index]]));
const lerp = (a: number, b: number, x: number) => a + (b - a) * x;
const reducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

interface Box { x: number; y: number; w: number; h: number }

function DayStoryWide({ id = 'how-it-works', className }: DayStorySectionProps) {
  const track = useRef<HTMLElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const scenes = useRef<(HTMLDivElement | null)[]>([]);
  const walls = useRef<(HTMLDivElement | null)[]>([]);
  const parts = useRef<(HTMLSpanElement | null)[]>([]);
  const reel = useRef<HTMLDivElement>(null);
  const place = useRef(0);
  /** A finger on the feed takes over from the scroll: `to` is the scene shown while `held`. */
  const drag = useRef({ on: false, held: false, x: 0, from: 0, to: 0 });
  const boxes = useRef<{ w: number; bar: Box; ribbon: Box; map: Box; end: Box } | null>(null);
  const [now, setNow] = useState({ scene: 0, feed: 0, channel: 'default' as ChannelId, aim: null as ChannelId | null, open: false, tapped: false, moment: 0, got: false, made: false, pick: false, ended: false, played: 0, percent: 3 });
  const [awake, setAwake] = useState(false);
  /** She starts thinking once she is properly on screen, and only once. */
  const [met, setMet] = useState(false);

  const { scrollYProgress } = useScroll({ target: track, offset: ['start start', 'end end'] });
  const smooth = useSpring(scrollYProgress, { stiffness: 900, damping: 48, mass: 0.35 });

  const paint = useCallback((p: number) => {
    place.current = p;
    const root = stage.current;
    const box = boxes.current;
    if (!root || !box) return;
    const frame = frameAt(p);
    const held = drag.current.held ? drag.current.to : null;
    const day = held ?? frame.day;
    const feed = held ?? frame.feed;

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
    reel.current?.style.setProperty('--feed', feed.toFixed(4));
    const { hand } = frame;
    const target = held === null && frame.moment ? spotOf(SCENES[frame.moment].channel) : [0, 0, 0];
    const vars: Record<string, number> = {
      veil: held === null && frame.hole < 1 ? frame.veil : 0, fan: frame.fan, wish: frame.wish, hole: frame.hole,
      hx: hand.x, hy: hand.y, tilt: hand.tilt, there: held === null ? hand.there : 0, press: hand.press,
      hubpress: Math.hypot(hand.x, hand.y) < 30 ? hand.press : 0, ring: frame.ring, rx: hand.x, ry: hand.y, cx: target[0], cy: target[1],
      // The dashed line follows her finger from the button on, once the menu is out.
      spoke: frame.moment && frame.fan > 0.9 && hand.there > 0.5 ? Math.hypot(hand.x, hand.y) : 0,
    };
    for (const [name, value] of Object.entries(vars)) root.style.setProperty(`--${name}`, value.toFixed(4));
    root.style.setProperty('--turn', `${((Math.atan2(hand.y, hand.x) * 180) / Math.PI).toFixed(2)}deg`);
    root.style.setProperty('--stretch', frame.stretch.toFixed(4));
    root.style.setProperty('--said', frame.said.toFixed(4));
    root.style.setProperty('--video', Math.min(1, frame.saved).toFixed(4));
    root.style.setProperty('--tabs', Math.max(0, frame.saved - 1).toFixed(4));
    root.style.setProperty('--made', frame.made.toFixed(4));
    root.style.setProperty('--ended', frame.ended.toFixed(4));

    // The long strip: squeezed out of what she saved, one strip wider than the screen, the map of its parts, then one strip again.
    const apart = ramp(frame.made, 0, 0.45);
    // It gathers into the player first and only then drops, so it never crosses her.
    const shrink = ramp(frame.made, 0.2, 0.75);
    const drop = ramp(frame.made, 0.5, 1);
    const swell = ramp(frame.stretch, 0, 0.55);
    const mix = (key: keyof Box, by = shrink) =>
      lerp(lerp(lerp(box.bar[key], box.ribbon[key], key === 'x' || key === 'w' ? frame.stretch : swell), box.map[key], by), box.end[key], frame.ended);
    const strip = { x: mix('x'), y: mix('y', drop), w: mix('w'), h: mix('h', drop) };
    const gap = lerp(lerp(0, 14, apart), 3, shrink);
    parts.current.forEach((node, index) => {
      if (!node) return;
      const span = PART_SPANS[index];
      // Parts leave one after another, from the middle out.
      const hop = Math.sin(Math.PI * apart) * (index % 2 ? 1 : -1) * 7 * (1 - shrink);
      node.style.transform = `translate3d(${strip.x + span.start * strip.w + gap / 2}px,${strip.y + hop}px,0)`;
      // A pixel of overlap hides the seams while it is still one bar.
      node.style.width = `${Math.max(2, span.size * strip.w - gap + (apart === 0 ? 1 : 0))}px`;
      node.style.height = `${strip.h}px`;
    });

    const next = {
      scene: Math.round(day),
      feed: Math.round(feed),
      // The button names the channel the player is on, which changes the instant she taps.
      channel: SCENES[held === null ? (frame.moment ? frame.moment - (frame.tapped ? 0 : 1) : 0) : Math.round(held)].channel,
      aim: held === null && frame.moment && frame.lit ? SCENES[frame.moment].channel : null,
      open: held === null && frame.fan > 0.12 && !frame.tapped,
      tapped: frame.moment > 0 && frame.tapped,
      moment: frame.moment,
      got: frame.hole > 0.35 || held !== null,
      made: frame.made > 0.5,
      pick: p > lerp(TURN, PICK, 0.3),
      ended: frame.ended > 0.5,
      played: playedScenes(feed).length,
      percent: percentWatched(feed),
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
      boxes.current = { w: origin.width, bar: find('bar'), ribbon: find('ribbon'), map: find('map'), end: find('end') };
      paint(place.current);
    };
    measure();
    root.dataset.ready = 'true';
    const size = new ResizeObserver(measure);
    size.observe(root);
    const seen = new IntersectionObserver(([entry]) => {
      setAwake(entry.isIntersecting);
      if (entry.intersectionRatio >= 0.6) setMet(true);
    }, { threshold: [0, 0.6] });
    seen.observe(root);
    return () => { size.disconnect(); seen.disconnect(); };
  }, [paint]);

  useMotionValueEvent(smooth, 'change', (p) => { if (!reducedMotion()) paint(p); });

  const goTo = useCallback((p: number, behavior: 'glide' | 'instant' = 'glide') => {
    const node = track.current;
    if (!node) return;
    if (reducedMotion()) return paint(p);
    const top = node.getBoundingClientRect().top + window.scrollY;
    // The same place where the wheel would have stopped, so the next push goes on from there.
    const rest = READY.reduce((best, at) => (Math.abs(at - p) < Math.abs(best - p) ? at : best));
    const y = top + rest * (node.offsetHeight - window.innerHeight);
    if (behavior === 'glide') glideTo(y);
    else window.scrollTo({ top: y, behavior });
  }, [paint]);

  const step = (by: 1 | -1) => {
    const here = READY.reduce((best, stop, index) => (Math.abs(stop - place.current) < Math.abs(READY[best] - place.current) ? index : best), 0);
    goTo(READY[Math.min(READY.length - 1, Math.max(0, here + by))]);
  };
  /** The visitor taps a channel in the open menu themselves: on to the moment she uses it, and her finger does the same. */
  const choose = (channel: ChannelId) => {
    const scene = SCENES.findIndex((one, index) => index > 0 && one.channel === channel);
    if (scene < 0) return;
    if (scene !== frameAt(place.current).moment) goTo(WISHES[scene - 1], 'instant');
    goTo(RESTS[scene]);
  };

  // Swiping the feed drags the day along with it. Letting go carries on to the next moment, or falls back.
  const settle = useCallback((target: number) => {
    const from = drag.current.to;
    const start = performance.now();
    drag.current.on = false;
    const tick = (time: number) => {
      if (drag.current.on) return;
      const x = Math.min(1, (time - start) / 420);
      drag.current.to = lerp(from, target, 1 - (1 - x) ** 3);
      // The page is moved underneath meanwhile. The scroll takes over again once it has caught up.
      const caughtUp = reducedMotion() || Math.abs(smooth.get() - scrollYProgress.get()) < 0.01 || time - start > 650;
      if (x === 1 && caughtUp) drag.current.held = false;
      paint(place.current);
      if (drag.current.held) requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  }, [paint, scrollYProgress, smooth]);

  const hold = {
    onPointerDown: (event: PointerEvent<HTMLElement>) => {
      const { day, feed, veil, hole } = frameAt(place.current);
      if (!now.made || now.ended || event.button !== 0 || drag.current.held || (veil > 0.02 && hole < 1) || Math.abs(day - feed) > 0.02) return;
      const scene = Math.round(feed);
      drag.current = { on: true, held: true, x: event.clientX, from: scene, to: scene };
      event.currentTarget.setPointerCapture(event.pointerId);
    },
    onPointerMove: (event: PointerEvent<HTMLElement>) => {
      const { on, x, from } = drag.current;
      if (!on) return;
      drag.current.to = Math.min(SCENES.length - 1, Math.max(0, from + (x - event.clientX) / event.currentTarget.offsetWidth));
      paint(place.current);
    },
    onPointerUp: (event: PointerEvent<HTMLElement>) => {
      const { on, from, to } = drag.current;
      if (!on) return;
      try { event.currentTarget.releasePointerCapture(event.pointerId); } catch {}
      const target = Math.abs(to - from) > 0.12 ? from + Math.sign(to - from) : from;
      if (target !== from) goTo(target === 0 ? TURN : RESTS[target], 'instant');
      settle(target);
    },
    onPointerCancel: () => { if (drag.current.on) settle(drag.current.from); },
  };

  const lit = new Set(SCENES.slice(1, now.played + 1).map((scene) => scene.clip.part));
  const active = now.made && !now.ended ? SCENES[now.feed] : null;

  return (
    <section ref={track} id={id} {...CADENCE} aria-labelledby={`${id}-heading`} className={clsx(styles.section, className)}>
      <span id="player-showcase" className={styles.anchor} aria-hidden="true" />
      <div ref={stage} className={styles.stage} data-scene={SCENES[now.scene].id} data-made={now.made || undefined} data-pick={now.pick || undefined} data-ended={now.ended || undefined} data-awake={awake || undefined} data-met={met || undefined}>
        {SCENES.map((scene, index) => (
          <div key={scene.id} ref={(node) => { scenes.current[index] = node; }} className={styles.scene} data-place={scene.id}>
            <Place scene={scene} />
            <div className={styles.hold}>
              <div className={styles.copy}>
                <p className={styles.time}>{scene.time}</p>
                {index === 0 ? (
                  <>
                    <h2 id={`${id}-heading`} className={clsx(styles.line, styles.before)}>{scene.lead} <em>{scene.accent}</em></h2>
                    <p className={clsx(styles.why, styles.promise)}><span>{scene.gets} </span><b>On your own or with friends.</b></p>
                    <p className={clsx(styles.line, styles.after)}>Undone breaks it up. <em>Now each bit takes minutes.</em></p>
                    <p className={clsx(styles.line, styles.pick)}>No two moments are alike, <em>so she picks what fits.</em></p>
                  </>
                ) : (
                  <div className={clsx(index === SCENE_COUNT && styles.last)}>
                    <p className={styles.line}>{scene.lead} <em>{scene.accent}</em></p>
                    <p className={clsx(styles.why, styles.gets)} data-on={now.moment > index || (now.moment === index && now.got) || undefined}>{scene.gets}</p>
                  </div>
                )}
                {index === SCENE_COUNT && (
                  <p className={clsx(styles.line, styles.finale)}>No study time needed. <em>It just fit in.</em></p>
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
            <div className={styles.saved}>
              {SAVED.map(([name, width, height, text]) => (
                <div key={name} data-saved={name}>
                  <Image src={`/images/landing/day/saved-${name}.webp`} alt="" width={width} height={height} />
                  <p>{text}</p>
                </div>
              ))}
            </div>
            <i data-slot="bar" />
            <strong>Too much.</strong>
            <i data-slot="ribbon" />
          </div>

          <FeedPlayer scene={now.feed} channel={now.channel} aim={now.aim} open={now.open} tapped={now.tapped} asks={now.moment === 0} wish={now.moment ? SCENES[now.moment].wish : 'What are you in the mood for?'} percent={now.percent} awake={awake && now.made && !now.ended} reelRef={reel} hold={hold} onStep={step} onChannel={choose} />

          <div className={styles.total} aria-hidden={!now.ended}>
            <p><strong>All this, today</strong></p>
            <i data-slot="end" />
            <ul>{TODAY.map(({ kind, text }) => <li key={text}>{KIND_ICONS[kind]}{text}</li>)}</ul>
            <Link href="/quest/start" tabIndex={now.ended ? 0 : -1}>Try it with something of yours</Link>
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
                style={{ '--frame': `url(${scene?.clip.image ?? FRAMES[index % FRAMES.length]})` } as CSSProperties}
              >
                {index === 0 && <u />}
                {scene && scene.id !== 'desk' && <b>{CHANNEL_ICONS[scene.channel]}</b>}
              </span>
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

/** What is behind her: a painted set. */
function Place({ scene }: { scene: Scene }) {
  return (
    <div className={styles.place} aria-hidden="true">
      <Image src={`/images/landing/day/place-${scene.id}.webp`} alt="" fill sizes="(max-aspect-ratio: 11/10) 180vh, 118vw" className={styles.back} />
    </div>
  );
}

export function DayStorySection(props: DayStorySectionProps) {
  return <Screens wide={<DayStoryWide {...props} />} hand={<HandStory {...props} />} />;
}
