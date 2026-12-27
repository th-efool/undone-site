'use client';

import { useEffect, useRef, useState } from 'react';
import type { CSSProperties } from 'react';
import clsx from 'clsx';
import { Link2, MessageCircle, Timer } from 'lucide-react';
import { triggerHaptic } from '@/src/client/utils/haptics';
import { ALL_IN, FRIENDS, FRIENDS_IN, NEIGHBOURS, REST, SAID, STEPS, rankOf, says } from './night';
import type { How } from './night';
import styles from './House.module.css';

const HOW: { how: How; name: string; Icon: typeof Link2 }[] = [
  { how: 'link', name: 'Send the link', Icon: Link2 },
  { how: 'chat', name: 'Ask the group chat', Icon: MessageCircle },
  { how: 'room', name: 'Sit down together', Icon: Timer },
];
const place = ([c, r]: number[], [hc, hr]: number[]) => ({ '--c': c, '--r': r, '--hc': hc, '--hr': hr });

function Clock({ on }: { on: boolean }) {
  const [left, setLeft] = useState(25 * 60);
  useEffect(() => {
    if (!on) return;
    const tick = window.setInterval(() => setLeft((old) => (old > 0 ? old - 1 : 25 * 60)), 1000);
    return () => window.clearInterval(tick);
  }, [on]);
  return <>{Math.floor(left / 60)}:{String(left % 60).padStart(2, '0')}</>;
}

export function House({ id, className }: { id: string; className?: string }) {
  const root = useRef<HTMLElement>(null);
  /** At rest unless there is somebody to watch it begin, so it is whole without script and without motion. */
  const [step, setStep] = useState(REST);
  const [open, setOpen] = useState<How | null>(null);
  const [here, setHere] = useState(false);

  useEffect(() => {
    let timers: number[] = [];
    let waiting = false;
    let done = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const stop = () => { timers.forEach((timer) => window.clearTimeout(timer)); timers = []; };
    const seen = new IntersectionObserver(([entry]) => {
      setHere(entry.isIntersecting);
      if (done) return;
      if (!entry.isIntersecting) {
        if (!waiting) { waiting = true; setStep(0); return; }
        // Whoever has gone on is not played to.
        if (timers.length) { stop(); done = true; setStep(REST); }
      } else if (waiting) {
        timers = STEPS.map((time, index) => window.setTimeout(() => { setStep(index + 1); done = index + 1 === REST; }, time));
      } else done = true;
    }, { threshold: 0.4 });
    seen.observe(root.current!);
    return () => { stop(); seen.disconnect(); };
  }, []);

  const press = (how: How) => {
    triggerHaptic('light');
    setOpen((old) => (old === how ? null : how));
  };

  return (
    <section ref={root} id={id} aria-labelledby={`${id}-heading`} className={clsx(styles.street, className)} data-all={step >= ALL_IN || undefined} data-open={open ?? undefined}>
      <span data-stop="" className={styles.stop} aria-hidden="true" />
      <i className={styles.moon} />
      <div className={styles.house} aria-hidden="true">
        <i className={styles.roof} /><i className={styles.base} />
        {NEIGHBOURS.map(({ cell, goal, wide, hand }, index) => (
          <span key={cell} className={styles.window} data-lit={step >= ALL_IN || undefined} style={{ ...place(wide, hand), '--x': cell % 4, '--y': Math.floor(cell / 4), '--rank': rankOf(index) } as CSSProperties}><u /><b>{goal}</b></span>
        ))}
        {FRIENDS.map((who, index) => (
          <span key={who} className={styles.window} data-who={who} data-lit={who === 'her' || step >= FRIENDS_IN || undefined} style={place([index + 1, 1], [1, index]) as CSSProperties}>
            <i style={{ backgroundImage: `url(/images/landing/after/house-${who}.webp)` }} /><u />
          </span>
        ))}
      </div>
      <i className={styles.shade} />

      <h2 id={`${id}-heading`} className={styles.line}>It’s easy to stop on your own. <em>So bring your friends.</em></h2>

      <div className={styles.dial}><small>Study room</small><b><Clock on={here && step >= ALL_IN} /></b></div>
      <p id={`${id}-room`} className={styles.room} data-on={open === 'room' || undefined} aria-hidden={open !== 'room'}>One timer, and everyone’s on it.</p>

      {SAID.map(({ who, text, on }) => {
        const said = says(on, step, open);
        return <p key={text} className={styles.says} data-who={who} data-on={said || undefined} aria-hidden={!said}>{text}</p>;
      })}
      <div className={styles.link} data-who="her" data-on={open === 'link' || undefined} aria-hidden={open !== 'link'}>
        <i /><b>Everything about space<small><Link2 aria-hidden="true" />Join on Undone</small></b>
      </div>

      <div className={styles.how} role="group" aria-label="How it works with friends">
        {HOW.map(({ how, name, Icon }) => (
          <button key={how} type="button" aria-expanded={open === how} onClick={() => press(how)}><Icon aria-hidden="true" />{name}</button>
        ))}
      </div>
    </section>
  );
}
