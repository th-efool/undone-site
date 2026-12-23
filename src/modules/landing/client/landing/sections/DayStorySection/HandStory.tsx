'use client';

import { Fragment, useCallback, useEffect, useRef, useState } from 'react';
import type { CSSProperties, PointerEvent } from 'react';
import Link from 'next/link';
import clsx from 'clsx';
import { motion, useMotionValueEvent, useScroll, useTransform } from 'framer-motion';
import { ArrowDown, ArrowLeft, ArrowRight } from 'lucide-react';
import { triggerHaptic } from '@/src/client/utils/haptics';
import { CHANNEL_ICONS, KIND_ICONS } from './FeedPlayer';
import { BEATS, PHONE, beatAt, pieceBeat, restOf } from './beats';
import { CHANNELS, PARTS, SCENES } from './story';
import type { Clip, Scene } from './story';
import type { DayStorySectionProps } from './DayStorySection';
import styles from './HandStory.module.css';

const MOMENTS = SCENES.slice(1);
const PIECES = 1 + BEATS.findIndex(({ kind }) => kind === 'bits');
const END = BEATS.length - 1;
const KINDS: Record<Clip['kind'], string> = { video: 'Video', book: 'From a book', article: 'Article' };
/** The long strip, and the pieces it comes apart into. */
const STRIP = ['clip-light', 'page-book', 'clip-gold', 'page-pdf', 'clip-dark', 'page-article', 'clip-leavitt', 'clip-distance', 'clip-blackhole'].map((name, index) => ({ image: `/images/landing/day/${name}.webp`, minutes: PARTS[index] }));
const nameOf = ({ channel }: Scene) => CHANNELS.find(({ id }) => id === channel)!.label;
/** "She taps Listen. Undone reads the page out loud." is two moments here: her tap, then what comes. */
const [taps, does] = [0, 1].map((part) => (scene: Scene) => scene.why.split(/(?<=\.) /)[part]);
/** Undone's own line, in two halves like every headline: "Undone picks / a video that fits." */
const said = (scene: Scene) => does(scene).split(/ (?=(?:a|the) )/, 2);
/** The least time a beat is on screen on the way forward. A hard swipe plays what it passed instead of dropping it. */
const LOOK = 1000;
const still = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

export function HandStory({ id = 'how-it-works', className }: DayStorySectionProps) {
  const track = useRef<HTMLElement>(null);
  const [now, setNow] = useState(0);
  const [awake, setAwake] = useState(false);
  /** `on` is the beat shown, `to` the one the scroll is at, `goal` one that was asked for by name. */
  const pace = useRef({ on: 0, to: 0, goal: -1, since: 0, timer: 0, here: false });
  const touch = useRef<{ x: number; y: number } | null>(null);

  const { scrollYProgress } = useScroll({ target: track, offset: ['start start', 'end end'] });
  const follow = useCallback(function step() {
    const at = pace.current;
    window.clearTimeout(at.timer);
    const show = (beat: number) => { at.on = beat; at.since = performance.now(); setNow(beat); };
    if (at.goal >= 0) {
      if (at.on !== at.goal) show(at.goal);
      if (at.to === at.goal) at.goal = -1;
    } else if (!at.here || at.to < at.on) {
      if (at.on !== at.to) show(at.to);
    } else if (at.to > at.on) {
      const wait = at.since + LOOK - performance.now();
      if (wait <= 0) show(at.on + 1);
      if (at.to > at.on) at.timer = window.setTimeout(step, Math.max(wait, 0) || LOOK);
    }
  }, []);
  useMotionValueEvent(scrollYProgress, 'change', (p) => { if (!still()) { pace.current.to = beatAt(p); follow(); } });
  // The picture leans in while you pull and settles once you let go, so the finger always moves something.
  const lean = useTransform(scrollYProgress, (p) => (p && !still() ? 1 + 0.014 * (1 - Math.cos(2 * Math.PI * p * END)) : 1));
  useEffect(() => {
    const seen = new IntersectionObserver(([entry]) => { setAwake(entry.isIntersecting); pace.current.here = entry.isIntersecting; if (!still()) follow(); }, { threshold: 0.001 });
    seen.observe(track.current!);
    const at = pace.current;
    return () => { seen.disconnect(); window.clearTimeout(at.timer); };
  }, [follow]);

  const goTo = useCallback((beat: number) => {
    const node = track.current;
    const next = Math.min(END, Math.max(0, beat));
    if (!node) return;
    if (still()) return setNow(next);
    pace.current.goal = next;
    follow();
    window.scrollTo({ top: node.getBoundingClientRect().top + window.scrollY + restOf(next) * (node.offsetHeight - window.innerHeight), behavior: 'smooth' });
  }, [follow]);

  // A sideways swipe turns the page too, because that is what a thumb tries on a feed.
  const swipe = {
    onPointerDown: (event: PointerEvent) => { pace.current.goal = -1; touch.current = { x: event.clientX, y: event.clientY }; },
    onPointerUp: (event: PointerEvent) => {
      const from = touch.current;
      touch.current = null;
      if (!from) return;
      const [x, y] = [event.clientX - from.x, event.clientY - from.y];
      if (Math.abs(x) > 44 && Math.abs(x) > Math.abs(y) * 1.5) goTo(now + (x < 0 ? 1 : -1));
    },
    onPointerCancel: () => { touch.current = null; },
  };

  const beat = BEATS[now];
  const scene = 'scene' in beat ? beat.scene : beat.kind === 'end' ? MOMENTS.length : 1;

  return (
    <section ref={track} id={id} aria-labelledby={`${id}-heading`} className={clsx(styles.section, className)} style={{ '--beats': END } as CSSProperties}>
      {BEATS.map((_, index) => <span key={index} data-stop="" className={styles.anchor} style={{ '--rest': index } as CSSProperties} aria-hidden="true" />)}
      <span id="player-showcase" className={styles.anchor} style={{ '--rest': pieceBeat(1) } as CSSProperties} aria-hidden="true" />
      <div className={styles.stage} data-beat={beat.kind} data-awake={awake || undefined} {...swipe}>
        <motion.div className={styles.view} style={{ scale: lean }}>

        {MOMENTS.map((moment, index) => (
          <div key={moment.id} className={styles.place} data-place={moment.id} data-on={scene === index + 1 || undefined}>
            <Painting name={`day-${moment.id}`} />
            {/* One voice, always in this spot: first what she is up to, then what Undone does about it. */}
            <div className={styles.words}>
              <p className={styles.time}>{moment.time}</p>
              <div className={styles.turn}>
                <p className={styles.line} data-on={now === pieceBeat(index + 1) - 1 || undefined}>{moment.lead} <em>{moment.accent}</em></p>
                <p className={styles.line} data-on={now === pieceBeat(index + 1) || undefined}>{said(moment)[0]} <em>{said(moment)[1]}</em></p>
              </div>
            </div>
          </div>
        ))}

        {/* What she taps opens out of the button she tapped, under the words. */}
        {MOMENTS.map((moment, index) => {
          const own = pieceBeat(index + 1);
          return (
            <div key={moment.id} className={styles.piece} data-kind={moment.clip.kind} data-open={now === own || undefined} style={{ '--button': index } as CSSProperties} aria-hidden={now !== own}>
              <div className={styles.head}>
                <b>{CHANNEL_ICONS[moment.channel]}{nameOf(moment)}{moment.clip.kind === 'book' && <i data-run={(awake && now === own) || undefined}><u /><u /><u /><u /><u /></i>}</b>
                <span>{KIND_ICONS[moment.clip.kind]}{KINDS[moment.clip.kind]}, {moment.clip.minutes} min</span>
              </div>
              {moment.clip.kind === 'video' ? <Video clip={moment.clip} on={awake && now === own} /> : <Reading clip={moment.clip} on={awake && now === own} />}
            </div>
          );
        })}

        {/* The pile, the long strip and the pieces it comes apart into, before the day begins. */}
        <div className={styles.before} data-open={now < PIECES || undefined} style={{ '--px': PHONE[0], '--py': PHONE[1] } as CSSProperties}>
          <Painting name="pile" />
          <div className={styles.words} data-on={beat.kind === 'pile' || undefined}>
            <p className={styles.time}>What is Undone?</p>
            <h2 id={`${id}-heading`} className={styles.line}>{SCENES[0].lead} <em>{SCENES[0].accent}</em></h2>
            <p className={styles.why}>{SCENES[0].why} On your own or with friends.</p>
          </div>
          <div className={styles.strip} aria-hidden="true">
            {[...STRIP, ...STRIP].map(({ image, minutes }, index) => <span key={index} style={{ backgroundImage: `url(${image})`, '--n': index } as CSSProperties}><b>{minutes} min</b></span>)}
          </div>
          <div className={styles.words} data-on={beat.kind === 'long' || undefined}>
            <p className={clsx(styles.line, styles.huge)}>Too much.</p>
            <p className={styles.why}>A 300-page book, a two-hour video, nine open tabs.</p>
          </div>
          <div className={styles.words} data-on={beat.kind === 'bits' || undefined}>
            <p className={styles.line}>Undone breaks it up. <em>Now each bit takes minutes.</em></p>
          </div>
          <span className={styles.onward} data-on={beat.kind === 'pile' || undefined}><ArrowDown aria-hidden="true" /></span>
        </div>

        <div className={styles.channels} role="group" aria-label="Pick what you are in the mood for" data-on={beat.kind === 'place' || undefined}>
          {MOMENTS.map((moment, index) => (
            <button key={moment.id} type="button" tabIndex={beat.kind === 'place' ? 0 : -1} aria-pressed={scene === index + 1} aria-label={nameOf(moment)} onClick={() => { triggerHaptic('light'); goTo(pieceBeat(index + 1)); }}>
              <b>{CHANNEL_ICONS[moment.channel]}</b><span>{nameOf(moment)}</span>
              {beat.kind === 'place' && scene === index + 1 && <em>{taps(moment)}</em>}
            </button>
          ))}
        </div>

        <div className={styles.end} data-on={beat.kind === 'end' || undefined} aria-hidden={beat.kind !== 'end'}>
          <div className={styles.words} data-on={beat.kind === 'end' || undefined}>
            <p className={styles.line}>No study time needed. <em>It just fit in.</em></p>
          </div>
          <div className={styles.today}>
            <p>All this, today</p>
            <ul>
              {MOMENTS.map(({ id: key, time, spot, clip }, index) => (
                <li key={key} style={{ '--n': index } as CSSProperties}>
                  <i style={{ backgroundImage: `url(${clip.image})` }} />
                  <span><b>{clip.title}</b>{spot}, {time}</span>
                </li>
              ))}
            </ul>
            <Link href="/quest/start" tabIndex={beat.kind === 'end' ? 0 : -1}>Try it with something of yours</Link>
          </div>
        </div>

        {/* Only without motion: there is no scroll to turn the pages then. */}
        <div className={styles.steps}>
          <button type="button" aria-label="Back in the story" onClick={() => goTo(now - 1)}><ArrowLeft aria-hidden="true" /></button>
          <button type="button" aria-label="On in the story" onClick={() => goTo(now + 1)}><ArrowRight aria-hidden="true" /></button>
        </div>
        </motion.div>
      </div>
    </section>
  );
}

/** A painting that covers the screen. */
function Painting({ name }: { name: string }) {
  return (
    <div className={styles.painting} aria-hidden="true">
      {/* eslint-disable-next-line @next/next/no-img-element -- already the right size for a phone, and placed by its own shape */}
      <img src={`/images/landing/hand/${name}.webp`} alt="" width={864} height={1536} loading="lazy" fetchPriority="low" decoding="async" draggable={false} />
    </div>
  );
}

/** A line someone is saying. Its words light up as they are spoken, so there is never a doubt about where to read. */
function Spoken({ line, n, of }: { line: string; n: number; of: number }) {
  const words = line.split(' ');
  return (
    <p style={{ '--line': n, '--lines': of, '--words': words.length } as CSSProperties}>
      {words.map((word, at) => <Fragment key={at}><span style={{ '--at': at } as CSSProperties}>{word}</span> </Fragment>)}
    </p>
  );
}

/** What is said in a video is written on the video, where you are looking already. */
function Video({ clip, on }: { clip: Clip; on: boolean }) {
  return (
    <div className={styles.video}>
      <div className={styles.film} style={{ backgroundImage: `url(${clip.image})` }}>
        <div className={styles.says} data-run={on || undefined}>{clip.captions.map((line, n) => <Spoken key={line} line={line} n={n} of={clip.captions.length} />)}</div>
        <i data-run={on || undefined} />
      </div>
      <p className={styles.title}>{clip.title}</p>
    </div>
  );
}

/** A page as the real reader shows it. A book page is being read out, and the words being spoken light up. */
function Reading({ clip, on }: { clip: Clip; on: boolean }) {
  return (
    <div className={styles.reading} data-run={(on && clip.kind === 'book') || undefined}>
      {clip.kind === 'article' && <div className={styles.film} style={{ backgroundImage: 'url(/images/landing/day/clip-dark.webp)' }} />}
      <p className={styles.title}>{clip.title}</p>
      <div className={styles.page}>{clip.captions.map((line, n) => <Spoken key={line} line={line} n={n} of={clip.captions.length} />)}</div>
    </div>
  );
}
