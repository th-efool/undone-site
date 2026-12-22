/* eslint-disable @next/next/no-img-element */
'use client';

import { useRef, useState, type CSSProperties, type MouseEvent, type PointerEvent } from 'react';
import Link from 'next/link';
import { ArrowRight, Maximize2, Pause, Play, SkipForward, Timer, Tv, Volume2, VolumeX } from 'lucide-react';
import { ProviderBadge } from '@/src/client/components/global/ProviderBadge';
import { getCohortHref } from '@/src/client/navigation/cohortLinks';
import type { ExploreBite } from '@/src/modules/feed-home/shared/explore/contracts';
import { useMoments } from '../../hooks/useMoments';
import { crowdLabel, lessonsLabel, sizeLabel, type MapCohort } from '../../lib/catalog';
import { Faces } from './CohortTile';
import { Picture } from './Cover';
import styles from './Moments.module.css';

const SIDE = 2;
const DASHES = 8;
const SPEEDS = [1, 1.25, 1.5, 2];
// Only the 16:9 sizes: the others have black bars, or would have to be cropped.
const still = (video: string, sizes = ['maxresdefault', 'hq720', 'mqdefault']) => sizes.map((size) => `https://i.ytimg.com/vi/${video}/${size}.jpg`);
const clock = (seconds: number) => [seconds / 60, seconds % 60].map((part) => String(Math.floor(part)).padStart(2, '0')).join(':');
const episode = (bite: ExploreBite) => `S${bite.season}:E${bite.lesson}`;

/** How a clip looks `away` slides from the middle: the feed's own shrink, fade and blur (see PlayStage). */
const pose = (offset: number, pull: number): CSSProperties => {
  const away = Math.min(1, Math.abs(offset + pull));
  return { transform: `translateX(${(offset + pull) * 98}%) scale(${1 - 0.08 * away})`, opacity: 1 - 0.45 * away, filter: away ? `blur(${3 * away}px)` : undefined };
};

/** The gallery wall: the feed's player in the big frame, the cohorts before it on the left, the next ones on the right. */
export function Gallery({ bites, cohorts }: { bites: ExploreBite[]; cohorts: MapCohort[] }) {
  const { at, turn, left, bite, started, playing, showing, muted, volume, speed, time, mount, go, toggle, toggleMute, changeVolume, changeSpeed, seek } = useMoments(bites);
  const stage = useRef<HTMLDivElement>(null);
  const middle = useRef<HTMLDivElement>(null);
  const grip = useRef<{ from: number; width: number; x: number; time: number; speed: number } | null>(null);
  const swiped = useRef(false);
  /** How far the clips are pulled aside, in slides. Null when nobody is dragging. */
  const [pull, setPull] = useState<number | null>(null);

  const cohortOf = (moment: ExploreBite) => cohorts.find((cohort) => cohort.id === moment.cohortId);
  const cohort = cohortOf(bite);
  const length = Math.round(bite.end - bite.start);
  const loud = muted ? 0 : volume;
  const after = Math.min(SIDE, Math.ceil((bites.length - 1) / 2));
  const before = Math.min(SIDE, bites.length - 1 - after);
  const steps = [...Array.from({ length: after }, (_, i) => i + 1), ...Array.from({ length: before }, (_, i) => -i - 1)];
  const first = Math.max(0, Math.min(at - DASHES / 2, bites.length - DASHES));

  const hold = (event: PointerEvent<HTMLButtonElement>) => {
    swiped.current = false;
    if (event.button || bites.length < 2) return;
    event.currentTarget.setPointerCapture?.(event.pointerId);
    grip.current = { from: event.clientX, width: middle.current?.offsetWidth || 1, x: event.clientX, time: event.timeStamp, speed: 0 };
  };
  const move = (event: PointerEvent) => {
    const held = grip.current;
    if (!held) return;
    const moved = event.clientX - held.from;
    if (pull === null && Math.abs(moved) <= 6) return;
    if (event.timeStamp > held.time) held.speed = (event.clientX - held.x) / (event.timeStamp - held.time);
    held.x = event.clientX;
    held.time = event.timeStamp;
    swiped.current = true;
    setPull(Math.max(-1, Math.min(1, moved / held.width)));
  };
  /** The same distance or flick that turns the page in the feed. */
  const release = (event: PointerEvent) => {
    const held = grip.current;
    grip.current = null;
    setPull(null);
    if (!held || !swiped.current) return;
    const moved = event.clientX - held.from;
    const enough = Math.max(40, Math.min(70, held.width * 0.12));
    if (moved < -enough || held.speed < -0.3) go(1);
    else if (moved > enough || held.speed > 0.3) go(-1);
  };
  const tap = (event: MouseEvent) => {
    if (swiped.current) { swiped.current = false; return; }
    const box = middle.current?.getBoundingClientRect();
    // `detail` is 0 for the keyboard, which has no position.
    if (event.detail && box && bites.length > 1 && event.clientX < box.left) go(-1);
    else if (event.detail && box && bites.length > 1 && event.clientX > box.right) go(1);
    else toggle();
  };

  return (
    <div className={styles.wall}>
      <div className={styles.centre}>
        <div className={styles.frame}>
          <div className={styles.stage} ref={stage}>
            <div className={styles.dashes}>
              {bites.slice(first, first + DASHES).map((moment, i) => (
                <button key={`${moment.video}:${moment.start}`} type="button" aria-label={`Go to moment ${first + i + 1}`} aria-current={first + i === at || undefined} onClick={() => { if (first + i !== at) go(first + i - at); }} />
              ))}
            </div>
            <div className={styles.head}>
              <div className={styles.lesson}>
                <h3 title={bite.title}>{bite.title}</h3>
                <div className={styles.source}><ProviderBadge provider="youtube" label="" /><i />Chunk {bite.chunk} of {bite.chunks}<i />{clock(0)} - {clock(length)}</div>
              </div>
              <div className={styles.course}>
                <span className={styles.ring}><Tv size={16} aria-hidden="true" /></span>
                <p><b>{episode(bite)}</b><span>{bite.cohort}</span></p>
              </div>
            </div>
            <div className={styles.reel} data-held={pull !== null || undefined}>
              <div className={styles.slide} ref={middle} style={pose(0, pull ?? 0)}><div className={styles.player} ref={mount} /></div>
              {(bites.length > 1 ? [-1, 0, 1] : [0]).map((offset) => {
                const moment = bites[left?.side === offset && pull === null ? left.at : (at + offset + bites.length) % bites.length];
                // Also while paused: YouTube covers a paused video with its own buttons.
                const live = offset === 0 && showing && playing;
                return (
                  <div key={turn + offset} className={styles.slide} style={pose(offset, pull ?? 0)}>
                    <Picture key={moment.video} sources={still(moment.video)} className={`${styles.still} ${live ? styles.gone : ''}`} />
                    {offset === 0 && !playing && <span className={styles.play}><Play fill="currentColor" aria-hidden="true" /></span>}
                  </div>
                );
              })}
              {/* Over the video, so that a swipe reaches us and not YouTube. */}
              <button
                type="button" className={styles.touch} aria-label={playing ? 'Pause video' : 'Play video'}
                onPointerDown={hold} onPointerMove={move} onPointerUp={release} onPointerCancel={() => { grip.current = null; setPull(null); }} onClick={tap}
              />
            </div>
            <input
              type="range" className={styles.timeline} aria-label="Position in this moment" aria-valuetext={clock(time)}
              min={0} max={length - 1} value={Math.min(Math.floor(time), length - 1)} disabled={!started}
              onChange={(event) => seek(Number(event.target.value))}
              style={{ '--done': `${Math.min(100, (time / length) * 100)}%` } as CSSProperties}
            />
            <div className={styles.dock}>
              {document.fullscreenEnabled && (
                <button type="button" aria-label="Full screen" onClick={() => void (document.fullscreenElement ? document.exitFullscreen() : stage.current?.requestFullscreen())}><Maximize2 aria-hidden="true" /></button>
              )}
              <span className={styles.volume}>
                <button type="button" onClick={toggleMute} aria-label={muted ? 'Turn sound on' : 'Turn sound off'}>{loud ? <Volume2 aria-hidden="true" /> : <VolumeX aria-hidden="true" />}</button>
                <input type="range" aria-label="Volume" min={0} max={100} value={loud} onChange={(event) => changeVolume(Number(event.target.value))} style={{ '--done': `${loud}%` } as CSSProperties} />
              </span>
              <button type="button" onClick={toggle} aria-label={playing ? 'Pause' : 'Play'}>{playing ? <Pause aria-hidden="true" /> : <Play aria-hidden="true" />}</button>
              {bites.length > 1 && <button type="button" onClick={() => go(1)} aria-label="Next moment"><SkipForward aria-hidden="true" /></button>}
              <button type="button" onClick={() => changeSpeed(SPEEDS[(SPEEDS.indexOf(speed) + 1) % SPEEDS.length])} aria-label={`Speed: ${speed}x`}><Timer aria-hidden="true" />{speed}x</button>
            </div>
          </div>
        </div>
        <div className={styles.under}>
          <Link className={styles.plaque} href={getCohortHref(bite.cohortId)} prefetch={false}>
            <b>{bite.cohort}</b>
            {cohort && <span className={styles.facts}>{sizeLabel(cohort)}<span><Faces key={cohort.id} cohort={cohort} />{crowdLabel(cohort)}</span></span>}
            <strong>See the cohort<ArrowRight size={16} aria-hidden="true" /></strong>
          </Link>
          {bites.length > 1 && (
            <button type="button" className={styles.swipe} onClick={() => go(1)} aria-label="Swipe to the next moment">
              <img src="/images/explore/world/hand.webp" alt="" width={420} height={167} loading="lazy" />
              <span>swipe</span>
            </button>
          )}
        </div>
      </div>
      <ul className={styles.sides} aria-label="Before and after this one">
        {steps.map((step) => {
          const moment = bites[(at + step + bites.length) % bites.length];
          const its = cohortOf(moment);
          return (
            <li key={step} data-step={step}>
              <button type="button" onClick={() => go(step)}>
                <span className={styles.frame}><span className={styles.screen}><Picture key={moment.video} sources={still(moment.video)} className={styles.still} /></span></span>
                <span className={styles.caption}>
                  <b>{Math.abs(step) === 1 && <em>{step > 0 ? 'up next' : 'previous'}</em>}{moment.cohort}</b>
                  <small><strong>{episode(moment)}</strong>{its && [lessonsLabel(its), crowdLabel(its)].filter(Boolean).map((fact) => <span key={fact}> · {fact}</span>)}</small>
                </span>
              </button>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
