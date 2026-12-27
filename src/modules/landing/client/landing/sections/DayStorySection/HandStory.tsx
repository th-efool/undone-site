'use client';

import { Fragment, useCallback, useEffect, useRef, useState } from 'react';
import type { CSSProperties, PointerEvent } from 'react';
import Link from 'next/link';
import clsx from 'clsx';
import { motion, useMotionValueEvent, useScroll, useTransform } from 'framer-motion';
import { ArrowDown, ArrowLeft, ArrowRight, ChevronDown } from 'lucide-react';
import { triggerHaptic } from '@/src/client/utils/haptics';
import { holdPage } from '../../pace/hold';
import { CHANNEL_ICONS, KIND_ICONS } from './FeedPlayer';
import { BEATS, PHONE, beatAt, pieceBeat, restOf } from './beats';
import { CHANNELS, FAN, PARTS, SCENES } from './story';
import type { ChannelId, Clip, Scene } from './story';
import type { DayStorySectionProps } from './DayStorySection';
import styles from './HandStory.module.css';

const MOMENTS = SCENES.slice(1);
const PIECES = 1 + BEATS.findIndex(({ kind }) => kind === 'bits');
const END = BEATS.length - 1;
const KINDS: Record<Clip['kind'], string> = { video: 'Video', book: 'From a book', article: 'Article' };
/** The long strip, and the pieces it comes apart into. */
const STRIP = ['clip-light', 'page-book', 'clip-gold', 'page-pdf', 'clip-dark', 'page-article', 'clip-leavitt', 'clip-distance', 'clip-blackhole'].map((name, index) => ({ image: `/images/landing/day/${name}.webp`, minutes: PARTS[index] }));
const nameOf = ({ channel }: Scene) => CHANNELS.find(({ id }) => id === channel)!.label;
/** Undone's own line, in two halves like every headline: "Undone picks / a video that fits." */
const said = (scene: Scene) => scene.gets.split(/ (?=(?:a|her) )/, 2);
/** The channel menu of the real player on a phone: a half circle around the button, here opening upwards and a little taller, so each name has room. Pixels of the design. */
const spotOf = (channel: ChannelId) => {
  const angle = Math.PI * (1 + FAN.findIndex(({ id }) => id === channel) / (FAN.length - 1));
  return { '--nx': (Math.cos(angle) * 150).toFixed(1), '--ny': (Math.sin(angle) * 177).toFixed(1) } as CSSProperties;
};
/** The least time a beat is on screen on the way forward. A hard swipe plays what it passed instead of dropping it. */
const LOOK = 1000;
/** The first pictures say what this is about, so they stay long enough to be read. */
const OPENING_LOOK = 1800;
/** The very first is only a headline. */
const FIRST_LOOK = 1200;
/** A swipe before that is over leaves it this much longer. */
const FINISH = 500;
/** A piece needs longer: first she taps. */
const TAPS = 1250;
const still = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

export function HandStory({ id = 'how-it-works', className }: DayStorySectionProps) {
  const track = useRef<HTMLElement>(null);
  const [now, setNow] = useState(0);
  /** Straight to the piece, without the taps: on the way back, and for someone who has already swiped on. */
  const [brief, setBrief] = useState(false);
  const [awake, setAwake] = useState(false);
  /** `on` is the beat shown, `to` the one the scroll is at, `goal` one that was asked for by name. */
  const pace = useRef({ on: 0, to: 0, goal: -1, since: 0, timer: 0, here: false, look: FIRST_LOOK });
  const touch = useRef<{ x: number; y: number } | null>(null);

  const { scrollYProgress } = useScroll({ target: track, offset: ['start start', 'end end'] });
  const follow = useCallback(function step() {
    const at = pace.current;
    window.clearTimeout(at.timer);
    const show = (beat: number) => {
      const hurry = beat < at.on || (at.goal < 0 && at.to > beat);
      setBrief(hurry);
      at.look = (beat === 0 ? FIRST_LOOK : beat <= PIECES ? OPENING_LOOK : LOOK) + (BEATS[beat].kind === 'piece' && !hurry ? TAPS : 0);
      at.on = beat;
      at.since = performance.now();
      setNow(beat);
    };
    if (at.goal >= 0) {
      if (at.on !== at.goal) show(at.goal);
      if (at.to === at.goal) at.goal = -1;
    } else if (!at.here || at.to < at.on) {
      if (at.on !== at.to) show(at.to);
    } else if (at.to > at.on) {
      const wait = at.since + at.look - performance.now();
      if (wait <= 0) show(at.on + 1);
      if (at.to > at.on) at.timer = window.setTimeout(step, Math.max(wait, 0) || at.look);
    }
  }, []);
  useMotionValueEvent(scrollYProgress, 'change', (p) => { if (!still()) { pace.current.to = beatAt(p); follow(); } });
  // The picture leans in while you pull and settles once you let go, so the finger always moves something.
  const lean = useTransform(scrollYProgress, (p) => (p && !still() ? 1 + 0.014 * (1 - Math.cos(2 * Math.PI * p * END)) : 1));
  useEffect(() => {
    const seen = new IntersectionObserver(([entry]) => {
      setAwake(entry.isIntersecting);
      if (entry.isIntersecting && !pace.current.here) pace.current.since = performance.now();
      pace.current.here = entry.isIntersecting;
      if (!still()) follow();
    }, { threshold: 0.001 });
    seen.observe(track.current!);
    const at = pace.current;
    const letGo = holdPage(track.current!, {
      busy: () => !still() && at.goal < 0 && at.on <= at.to && (at.on < at.to || performance.now() < at.since + at.look),
      finish: () => {
        const look = performance.now() - at.since + FINISH;
        if (look >= at.look) return;
        at.look = look;
        setBrief(true);
        follow();
      },
    });
    return () => { letGo(); seen.disconnect(); window.clearTimeout(at.timer); };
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
  const choosing = beat.kind === 'place' || beat.kind === 'piece';
  const scene = 'scene' in beat ? beat.scene : beat.kind === 'end' ? MOMENTS.length : 1;

  return (
    <section ref={track} id={id} aria-labelledby={`${id}-heading`} className={clsx(styles.section, className)} style={{ '--beats': END } as CSSProperties}>
      {BEATS.map((_, index) => <span key={index} data-stop="" className={styles.anchor} style={{ '--rest': index } as CSSProperties} aria-hidden="true" />)}
      <span id="player-showcase" className={styles.anchor} style={{ '--rest': pieceBeat(1) } as CSSProperties} aria-hidden="true" />
      <div className={styles.stage} data-beat={beat.kind} data-brief={brief || undefined} data-awake={awake || undefined} {...swipe}>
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

        {/* What she taps opens out of the channel she tapped, under the words. */}
        {MOMENTS.map((moment, index) => {
          const own = pieceBeat(index + 1);
          return (
            <div key={moment.id} className={styles.piece} data-kind={moment.clip.kind} data-open={now === own || undefined} style={spotOf(moment.channel)} aria-hidden={now !== own}>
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
            <p className={styles.why}>{SCENES[0].gets} On your own or with friends.</p>
          </div>
          <div className={styles.strip} aria-hidden="true">
            {[...STRIP, ...STRIP].map(({ image, minutes }, index) => <span key={index} style={{ backgroundImage: `url(${image})`, '--n': index } as CSSProperties}><b>{minutes} min</b></span>)}
          </div>
          <div className={styles.words} data-on={beat.kind === 'long' || undefined}>
            <p className={clsx(styles.line, styles.huge)}>Too much.</p>
            <p className={styles.why}>A 300-page book, a 13-hour video, nine open tabs.</p>
          </div>
          <div className={styles.words} data-on={beat.kind === 'bits' || undefined}>
            <p className={styles.line}>Undone breaks it up. <em>Now each bit takes minutes.</em></p>
          </div>
          <span className={styles.onward} data-on={beat.kind === 'pile' || undefined}><ArrowDown aria-hidden="true" /></span>
        </div>

        {/* A wish, then two taps as in the real player: the button that names the channel, and the channel that says what she wished for. */}
        <div key={choosing ? scene : 0} className={styles.choose} data-on={choosing || undefined} data-go={beat.kind === 'piece' || undefined} style={spotOf(SCENES[scene].channel)}>
          <i className={styles.scrim} />
          <p className={styles.wish}>“{SCENES[scene].wish}”</p>
          <div className={styles.fan} aria-hidden="true">
            {FAN.map(({ id: channel, label, means }) => (
              <span key={channel} style={spotOf(channel)} data-aim={channel === SCENES[scene].channel || undefined}><b>{CHANNEL_ICONS[channel]}</b>{label}<small>{means}</small></span>
            ))}
          </div>
          <button type="button" tabIndex={beat.kind === 'place' ? 0 : -1} aria-label={`${nameOf(SCENES[scene - 1])} channel. Choose another`} onClick={() => { triggerHaptic('light'); goTo(pieceBeat(scene)); }}>
            {CHANNEL_ICONS[SCENES[scene - 1].channel]}{nameOf(SCENES[scene - 1])}<ChevronDown aria-hidden="true" />
          </button>
          {/* eslint-disable-next-line @next/next/no-img-element -- a small cut-out that has to be there the moment she taps */}
          <img src="/images/landing/day/hand.webp" alt="" width={300} height={849} loading="lazy" draggable={false} />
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
