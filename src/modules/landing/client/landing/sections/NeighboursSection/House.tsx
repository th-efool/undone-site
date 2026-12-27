'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import type { CSSProperties } from 'react';
import clsx from 'clsx';
import { Hand, NotebookPen, Target, Users } from 'lucide-react';
import { triggerHaptic } from '@/src/client/utils/haptics';
import { DONE, FRIENDS, GOAL, NEIGHBOURS, NOTE, NUDGES, SAID, STAY, STEPS } from './night';
import type { How } from './night';
import styles from './House.module.css';

const HOW: { how: How; name: string; Icon: typeof Hand }[] = [
  { how: 'nudge', name: 'Nudge a friend', Icon: Hand },
  { how: 'goal', name: 'Set a goal together', Icon: Target },
  { how: 'people', name: 'Find your people', Icon: Users },
  { how: 'notes', name: 'Read their notes', Icon: NotebookPen },
];
const place = ([c, r]: number[], [hc, hr]: number[]) => ({ '--c': c, '--r': r, '--hc': hc, '--hr': hr });
const paint = (who: string) => ({ backgroundImage: `url(/images/landing/after/house-${who}.webp)` });

export function House({ id, className }: { id: string; className?: string }) {
  const root = useRef<HTMLElement>(null);
  /** `turn` is the nudge that is on. Nothing is open to begin with, so it is whole without script and without motion. */
  const [{ open, turn, step }, setNow] = useState<{ open: How | null; turn: number; step: number }>({ open: null, turn: 0, step: DONE });
  const timers = useRef<number[]>([]);
  const met = useRef(false);

  const play = useCallback((how: How | null, nudge = 0) => {
    timers.current.forEach((timer) => window.clearTimeout(timer));
    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    setNow({ open: how, turn: nudge, step: still || how === null ? DONE : 0 });
    timers.current = still || how === null ? [] : STEPS.map((time, index) => window.setTimeout(() => setNow((old) => ({ ...old, step: index + 1 })), time));
  }, []);

  // Her window is dark when you come, and a friend says something about it. Once, and only to somebody who is there.
  useEffect(() => {
    met.current = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const seen = new IntersectionObserver(([entry]) => {
      if (met.current) { if (!entry.isIntersecting) play(null); return; }
      if (!entry.isIntersecting) { setNow({ open: 'nudge', turn: 0, step: 0 }); return; }
      met.current = true;
      play('nudge');
      timers.current.push(window.setTimeout(() => play(null), STEPS[1] + STAY));
    }, { threshold: 0.4 });
    seen.observe(root.current!);
    return () => { timers.current.forEach((timer) => window.clearTimeout(timer)); seen.disconnect(); };
  }, [play]);

  const press = (how: How) => {
    triggerHaptic('light');
    // There is always another way to say it.
    if (how === 'nudge') play(how, met.current && open === null ? 1 : (turn + 1) % NUDGES.length);
    else play(open === how ? null : how);
    met.current = true;
  };

  const nudging = open === 'nudge';
  const kept = step === DONE;
  return (
    <section ref={root} id={id} aria-labelledby={`${id}-heading`} className={clsx(styles.street, className)} data-open={open ?? undefined}>
      <span data-stop="" className={styles.stop} aria-hidden="true" />
      <i className={styles.moon} />
      <div className={styles.house} aria-hidden="true">
        <i className={styles.roof} /><i className={styles.base} />
        {NEIGHBOURS.map(({ cell, goal, space, wide, hand }) => (
          <span key={cell} className={styles.window} data-space={space} data-lit="" style={{ ...place(wide, hand), '--x': cell % 4, '--y': Math.floor(cell / 4) } as CSSProperties}><u /><b>{goal}</b></span>
        ))}
        {FRIENDS.map(({ who, into }, index) => (
          <span key={who} className={styles.window} data-who={who} data-space="" data-lit={!nudging || kept || NUDGES[turn].to !== who || undefined} style={place([index + 1, 1], [1, index]) as CSSProperties}>
            <i style={paint(who)} /><u /><b>{into}</b>
          </span>
        ))}
      </div>
      <i className={styles.shade} />

      <h2 id={`${id}-heading`} className={styles.line}>Everyone gets their own feed. <em>Nobody has to do it alone.</em></h2>

      {NUDGES.map(({ from, to, text, back }, index) => {
        const [said, came] = [SAID, DONE].map((from) => nudging && turn === index && step >= from);
        return [
          <p key={text} className={styles.says} data-who={from} data-from="" data-on={said || undefined} aria-hidden={!said}>{text}</p>,
          <p key={back} className={styles.says} data-who={to} data-on={came || undefined} aria-hidden={!came}>{back}</p>,
        ];
      })}

      <div className={styles.goal} data-on={open === 'goal' || undefined} data-kept={(open === 'goal' && kept) || undefined} aria-hidden={open !== 'goal'}>
        <small>{kept ? 'They both kept it' : 'One day to go'}</small>
        <b>{GOAL.title}</b>
        {(['cook', 'her'] as const).map((who) => (
          <span key={who}><i style={paint(who)} />{Array.from({ length: GOAL.days }, (_, day) => <u key={day} data-full={who === 'cook' || day < GOAL.days - 1 || kept || undefined} />)}</span>
        ))}
      </div>

      <p className={styles.same} data-on={open === 'people' || undefined} aria-hidden={open !== 'people'}>All into space. No two feeds the same.</p>

      <div className={styles.note} data-on={open === 'notes' || undefined} aria-hidden={open !== 'notes'}>
        <small>{NOTE.by}</small>
        <b>{NOTE.title}</b>
        {NOTE.lines.map((line) => <p key={line}>{line}</p>)}
      </div>

      <div className={styles.how} role="group" aria-label="What you can do together">
        {HOW.map(({ how, name, Icon }) => (
          <button key={how} type="button" aria-expanded={open === how} onClick={() => press(how)}><Icon aria-hidden="true" />{name}</button>
        ))}
      </div>
    </section>
  );
}
