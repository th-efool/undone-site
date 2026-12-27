'use client';

import { useCallback, useEffect, useRef } from 'react';
import type { ComponentType, CSSProperties, Ref } from 'react';
import clsx from 'clsx';
import { useMotionValueEvent, useScroll, useSpring } from 'framer-motion';
import { ArrowLeft, ArrowRight } from 'lucide-react';
import { triggerHaptic } from '@/src/client/utils/haptics';
import { glideTo, restsOf } from '../pace/cadence';
import { holdPage } from '../pace/hold';
import { Screens } from './Screens';
import styles from './Played.module.css';

/** The picture. It draws any beat it is asked for; whoever holds it decides how the beat moves. */
export interface StageHandle { paint: (beat: number) => void }
export interface StageProps { ref: Ref<StageHandle>; id: string; onStep: (by: 1 | -1) => void }
interface PlayedProps {
  id: string;
  className?: string;
  Stage: ComponentType<StageProps>;
  /** The beats it comes to rest on, and how long it takes to get to each, in milliseconds. */
  ready: number[];
  times: number[];
  /** How many times faster than that each may be pushed. */
  fast?: (number | undefined)[];
  /** The beats the arrows go through when motion is off, if there is more to see than the rests. */
  steps?: number[];
  /** What the arrows move through, when motion is off. */
  what: string;
}

const still = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const topOf = (node: HTMLElement, share: number) => node.getBoundingClientRect().top + window.scrollY + share * (node.offsetHeight - window.innerHeight);

/** The beat one step on from the one nearest to `beat`. */
const stepFrom = (beats: number[], beat: number, by: 1 | -1) => {
  const here = beats.reduce((best, other, index) => (Math.abs(other - beat) < Math.abs(beats[best] - beat) ? index : best), 0);
  return beats[Math.min(beats.length - 1, Math.max(0, here + by))];
};

function Arrows({ what, onStep }: { what: string; onStep: (by: 1 | -1) => void }) {
  return (
    <div className={styles.steps}>
      <button type="button" aria-label={`Back in ${what}`} onClick={() => onStep(-1)}><ArrowLeft aria-hidden="true" /></button>
      <button type="button" aria-label={`On in ${what}`} onClick={() => onStep(1)}><ArrowRight aria-hidden="true" /></button>
    </div>
  );
}

/** On a computer the beat follows the wheel. */
function PlayedWide({ id, className, Stage, ready, times, fast, steps = ready, what }: PlayedProps) {
  const track = useRef<HTMLElement>(null);
  const stage = useRef<StageHandle>(null);
  const at = useRef(0);
  const last = ready[ready.length - 1];
  const paint = useCallback((p: number) => { at.current = p * last; stage.current?.paint(at.current); }, [last]);

  const { scrollYProgress } = useScroll({ target: track, offset: ['start start', 'end end'] });
  const smooth = useSpring(scrollYProgress, { stiffness: 900, damping: 48, mass: 0.35 });
  useMotionValueEvent(smooth, 'change', (p) => { if (!still()) paint(p); });
  useEffect(() => {
    const frame = requestAnimationFrame(() => paint(still() ? 0 : smooth.get()));
    return () => cancelAnimationFrame(frame);
  }, [paint, smooth]);

  const step = (by: 1 | -1) => {
    const beats = still() ? steps : ready;
    const p = stepFrom(beats, at.current, by) / last;
    if (still()) paint(p);
    else glideTo(topOf(track.current!, p));
  };

  return (
    <section ref={track} id={id} {...restsOf(ready.map((beat, index) => [beat / last, times[index], fast?.[index]]))} aria-labelledby={`${id}-heading`} className={clsx(styles.wide, className)} style={{ '--beats': last } as CSSProperties}>
      <Stage ref={stage} id={id} onStep={step} />
      <Arrows what={what} onStep={step} />
    </section>
  );
}

/** A swipe during a scene brings it to its end in about this long. */
const FINISH = 700;

/** In the hand one swipe is one scene, which plays by itself. The page waits for it (`pace/hold.ts`), and a swipe meanwhile makes it hurry. */
function PlayedHand({ id, className, Stage, ready, times, fast, steps = ready, what }: PlayedProps) {
  const track = useRef<HTMLElement>(null);
  const stage = useRef<StageHandle>(null);
  const play = useRef({ beat: ready[0], to: 0, frame: 0, last: 0, rush: 0, here: false });
  const end = ready.length - 1;

  const run = useCallback(() => {
    const at = play.current;
    if (at.frame) return;
    // Passed by a link or a jump: nobody would see it play.
    if (!at.here) {
      if (at.beat !== ready[at.to]) stage.current?.paint(at.beat = ready[at.to]);
      return;
    }
    at.last = performance.now();
    at.frame = requestAnimationFrame(function tick(time) {
      const goal = ready[at.to];
      const way = Math.sign(goal - at.beat);
      const next = Math.max(1, ready.findIndex((beat) => beat > at.beat + (way > 0 ? 1e-6 : -1e-6)));
      const pace = (ready[next] - ready[next - 1]) / times[next];
      const hurry = way < 0 ? 2.6 : at.to > next ? Math.min(2.6, fast?.[next] ?? 2.6) : 1;
      const move = Math.min(Math.abs(goal - at.beat), Math.max(pace * hurry, at.rush) * Math.min(64, Math.max(0, time - at.last)));
      at.last = time;
      at.beat += way * move;
      stage.current?.paint(at.beat);
      at.frame = at.beat === goal ? 0 : requestAnimationFrame(tick);
    });
  }, [ready, times, fast]);
  useEffect(() => {
    const at = play.current;
    stage.current?.paint(at.beat);
    const section = track.current!;
    const letGo = holdPage(section, {
      busy: () => !still() && at.beat < ready[at.to],
      finish: () => { at.rush ||= (ready[at.to] - at.beat) / FINISH; },
    });
    // Nobody is looking any more: it is where the page is, and does not play on.
    const seen = new IntersectionObserver(([entry]) => {
      at.here = entry.isIntersecting;
      if (at.here || still()) return;
      at.beat = ready[at.to];
      stage.current?.paint(at.beat);
    });
    seen.observe(section);
    return () => { letGo(); seen.disconnect(); cancelAnimationFrame(at.frame); at.frame = 0; };
  }, [ready]);

  const { scrollYProgress } = useScroll({ target: track, offset: ['start start', 'end end'] });
  useMotionValueEvent(scrollYProgress, 'change', (p) => {
    if (still()) return;
    const to = Math.min(end, Math.max(0, Math.round(p * end)));
    if (to !== play.current.to) play.current.rush = 0;
    play.current.to = to;
    run();
  });

  const step = (by: 1 | -1) => {
    const at = play.current;
    triggerHaptic('light');
    if (still()) { at.beat = stepFrom(steps, at.beat, by); stage.current?.paint(at.beat); return; }
    const next = Math.min(end, Math.max(0, at.to + by));
    window.scrollTo({ top: topOf(track.current!, next / end), behavior: 'smooth' });
  };

  return (
    <section ref={track} id={id} aria-labelledby={`${id}-heading`} className={clsx(styles.hand, className)} style={{ '--beats': end } as CSSProperties}>
      {ready.map((beat, index) => <span key={beat} data-stop="" className={styles.anchor} style={{ '--rest': index } as CSSProperties} aria-hidden="true" />)}
      <Stage ref={stage} id={id} onStep={step} />
      <Arrows what={what} onStep={step} />
    </section>
  );
}

/** A story told by one picture that stays while the page moves: `Stage` draws it, this plays it on either kind of screen. */
export function Played(props: PlayedProps) {
  return <Screens wide={<PlayedWide {...props} />} hand={<PlayedHand {...props} />} />;
}
