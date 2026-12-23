'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import type { CSSProperties, PointerEvent } from 'react';
import Link from 'next/link';
import clsx from 'clsx';
import { useMotionValueEvent, useScroll } from 'framer-motion';
import { ArrowDown, ArrowLeft, ArrowRight, Bookmark, ChevronLeft, Volume2 } from 'lucide-react';
import { triggerHaptic } from '@/src/client/utils/haptics';
import { CHANNEL_ICONS, KIND_ICONS } from './FeedPlayer';
import { BEATS, PHONES, beatAt, pieceBeat, restOf } from './beats';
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
const still = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

export function HandStory({ id = 'how-it-works', className }: DayStorySectionProps) {
  const track = useRef<HTMLElement>(null);
  const [now, setNow] = useState(0);
  const [awake, setAwake] = useState(false);
  const touch = useRef<{ x: number; y: number } | null>(null);

  const { scrollYProgress } = useScroll({ target: track, offset: ['start start', 'end end'] });
  useMotionValueEvent(scrollYProgress, 'change', (p) => { if (!still()) setNow(beatAt(p)); });
  useEffect(() => {
    const seen = new IntersectionObserver(([entry]) => setAwake(entry.isIntersecting), { threshold: 0.02 });
    seen.observe(track.current!);
    return () => seen.disconnect();
  }, []);

  const goTo = useCallback((beat: number) => {
    const node = track.current;
    const next = Math.min(END, Math.max(0, beat));
    if (!node) return;
    if (still()) return setNow(next);
    window.scrollTo({ top: node.getBoundingClientRect().top + window.scrollY + restOf(next) * (node.offsetHeight - window.innerHeight), behavior: 'smooth' });
  }, []);

  // A sideways swipe turns the page too, because that is what a thumb tries on a feed.
  const swipe = {
    onPointerDown: (event: PointerEvent) => { touch.current = { x: event.clientX, y: event.clientY }; },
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
  const played = MOMENTS.filter((_, index) => now >= pieceBeat(index + 1));

  return (
    <section ref={track} id={id} aria-labelledby={`${id}-heading`} className={clsx(styles.section, className)} style={{ '--beats': END } as CSSProperties}>
      <span id="player-showcase" className={styles.anchor} style={{ '--rest': pieceBeat(1) } as CSSProperties} aria-hidden="true" />
      <div className={styles.stage} data-beat={beat.kind} data-awake={awake || undefined} {...swipe}>

        {MOMENTS.map((moment, index) => (
          <div key={moment.id} className={styles.place} data-place={moment.id} data-on={scene === index + 1 || undefined} data-here={(beat.kind === 'place' && scene === index + 1) || undefined}>
            <Painting name={`day-${moment.id}`} tap={PHONES[moment.id]} />
            <div className={styles.words}>
              <p className={styles.time}>{moment.time}</p>
              <p className={styles.line}>{moment.lead} <em>{moment.accent}</em></p>
            </div>
            <p className={styles.taps}>{taps(moment)}</p>
          </div>
        ))}

        {/* What she taps comes out of her phone and fills yours. */}
        {MOMENTS.map((moment, index) => {
          const own = pieceBeat(index + 1);
          const [x, y] = PHONES[(now > own ? MOMENTS[Math.min(index + 1, MOMENTS.length - 1)] : moment).id];
          return (
            <div key={moment.id} className={styles.piece} data-kind={moment.clip.kind} data-open={now === own || undefined} style={{ '--px': x, '--py': y } as CSSProperties} aria-hidden={now !== own}>
              <div className={styles.head}><ChevronLeft /><b>{CHANNEL_ICONS[moment.channel]}{nameOf(moment)}</b><Bookmark /></div>
              {moment.clip.kind === 'video' ? <Video clip={moment.clip} on={awake && now === own} /> : <Reading clip={moment.clip} on={awake && now === own} />}
              <div className={styles.foot}>
                <p>{does(moment)}</p>
                <i>{PARTS.map((minutes, part) => <u key={part} style={{ flexGrow: minutes }} data-lit={played.some(({ clip }) => clip.part === part + 1) || undefined} data-now={(now === own && moment.clip.part === part + 1) || undefined} />)}</i>
              </div>
            </div>
          );
        })}

        {/* The pile, the long strip and the pieces it comes apart into, before the day begins. */}
        <div className={styles.before} data-open={now < PIECES || undefined} style={{ '--px': PHONES.bus[0], '--py': PHONES.bus[1] } as CSSProperties}>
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
            <button key={moment.id} type="button" tabIndex={beat.kind === 'place' ? 0 : -1} aria-pressed={scene === index + 1} onClick={() => { triggerHaptic('light'); goTo(pieceBeat(index + 1)); }}>
              <b>{CHANNEL_ICONS[moment.channel]}</b><span>{nameOf(moment)}</span>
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
      </div>
    </section>
  );
}

/** A painting that covers the screen, and the glow on the phone in it. */
function Painting({ name, tap }: { name: string; tap?: [number, number] }) {
  return (
    <div className={styles.painting} aria-hidden="true">
      {/* eslint-disable-next-line @next/next/no-img-element -- already the right size for a phone, and placed by its own shape */}
      <img src={`/images/landing/hand/${name}.webp`} alt="" width={864} height={1536} loading="lazy" fetchPriority="low" decoding="async" draggable={false} />
      {tap && <i className={styles.tap} style={{ left: `${tap[0] * 100}%`, top: `${tap[1] * 100}%` }} />}
    </div>
  );
}

const lineStyle = (n: number, of: number) => ({ '--line': n, '--lines': of }) as CSSProperties;

function Video({ clip, on }: { clip: Clip; on: boolean }) {
  return (
    <div className={styles.video}>
      <div className={styles.film} style={{ backgroundImage: `url(${clip.image})` }}><i data-run={on || undefined} /></div>
      <p className={styles.title}>{clip.title}</p>
      <p className={styles.meta}>{KIND_ICONS[clip.kind]}{KINDS[clip.kind]}, {clip.minutes} minutes</p>
      <div className={styles.says} data-run={on || undefined}>{clip.captions.map((line, n) => <p key={line} style={lineStyle(n, clip.captions.length)}>{line}</p>)}</div>
    </div>
  );
}

/** A page as the real reader shows it. A book page is being read out, and the line being spoken is tinted. */
function Reading({ clip, on }: { clip: Clip; on: boolean }) {
  return (
    <div className={styles.reading} data-run={(on && clip.kind === 'book') || undefined}>
      {clip.kind === 'article' && <div className={styles.film} style={{ backgroundImage: 'url(/images/landing/day/clip-dark.webp)' }} />}
      <p className={styles.title}>{clip.title}</p>
      <p className={styles.meta}>{KIND_ICONS[clip.kind]}{KINDS[clip.kind]}, {clip.minutes} minutes</p>
      {clip.captions.map((line, n) => <p key={line} style={lineStyle(n, clip.captions.length)}>{line}</p>)}
      {clip.kind === 'book' && <span><Volume2 aria-hidden="true" /><i /><i /><i /><i /><i /><i /><i />reading to her</span>}
    </div>
  );
}
