'use client';

import { useEffect, useImperativeHandle, useRef, useState } from 'react';
import type { CSSProperties } from 'react';
import { BookOpen, FileText, Link2, Play } from 'lucide-react';
import type { StageProps } from '../Played';
import { FRIENDS, LINES, NEIGHBOURS, PIECES, SAID, houseAt, rankOf } from './week';
import styles from './House.module.css';

/** What changes in steps. Everything that glides is a custom property. */
const stepsOf = (beat: number) => {
  const { line, day, asleep, link, friends, pieces, chat, said, wave, goals, dial } = houseAt(beat);
  const bits = (list: boolean[]) => list.map(Number).join('');
  return { line, day, asleep, link, friends, goals, chat, pieces: bits(pieces), said: bits(said), lit: bits(NEIGHBOURS.map((_, index) => rankOf(index) < wave)), dial: dial > 0 };
};
const ICON = { article: FileText, video: Play, book: BookOpen };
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

export function House({ ref, id, onStep }: StageProps) {
  const root = useRef<HTMLDivElement>(null);
  const [now, setNow] = useState(() => stepsOf(0));

  useImperativeHandle(ref, () => ({
    paint(beat) {
      const { zoom, lamp, thread, dial, rise } = houseAt(beat);
      for (const [name, value] of Object.entries({ zoom, lamp, thread, dial, rise })) root.current?.style.setProperty(`--${name}`, value.toFixed(4));
      setNow((old) => {
        const next = stepsOf(beat);
        return (Object.keys(next) as (keyof typeof next)[]).every((key) => next[key] === old[key]) ? old : next;
      });
    },
  }), []);

  return (
    <div ref={root} className={styles.street} data-goals={now.goals || undefined}>
      <i className={styles.moon} />
      <div className={styles.house} aria-hidden="true">
        <i className={styles.roof} /><i className={styles.base} />
        {FRIENDS.map((who, index) => (
          <span key={who} className={styles.window} data-who={who} data-lit={who === 'her' || now.friends || undefined} style={place([index + 1, 1], [1, index]) as CSSProperties}>
            <i style={{ backgroundImage: `url(/images/landing/after/house-${who}.webp)` }} />
            {who === 'her' && <i data-asleep={now.asleep || undefined} style={{ backgroundImage: 'url(/images/landing/after/house-asleep.webp)' }} />}
            <u /><b>Space</b>
          </span>
        ))}
        {NEIGHBOURS.map(({ cell, goal, wide, hand }, index) => (
          <span key={cell} className={styles.window} data-lit={now.lit[index] === '1' || undefined} style={{ ...place(wide, hand), '--x': cell % 4, '--y': Math.floor(cell / 4) } as CSSProperties}><u /><b>{goal}</b></span>
        ))}
      </div>
      <i className={styles.shade} />

      <div className={styles.copy}>
        <p key={now.day + now.line} className={styles.day}>{now.day}</p>
        {LINES.map(([lead, accent], line) => {
          const Line = line ? 'p' : 'h2';
          return <Line key={lead} id={line ? undefined : `${id}-heading`} data-on={now.line === line || undefined}>{lead} <em>{accent}</em></Line>;
        })}
      </div>

      <i className={styles.thread} /><i className={styles.thread} />

      <button type="button" className={styles.link} data-who="her" data-on={now.link || undefined} tabIndex={now.link ? 0 : -1} aria-hidden={!now.link} onClick={() => onStep(1)}>
        Come down this one with me?
        <span><i /><b>Everything about space<small><Link2 aria-hidden="true" />Join on Undone</small></b></span>
      </button>

      {FRIENDS.map((who, index) => {
        const { kind, title, text, when } = PIECES[who];
        const Icon = ICON[kind];
        const on = now.pieces[index] === '1';
        return (
          <div key={who} className={styles.piece} data-who={who} data-kind={kind} data-on={on || undefined} aria-hidden={!on}>
            <article><i /><small><Icon aria-hidden="true" />{kind}</small><b>{title}</b><p>{text}</p></article>
            <p className={styles.when}>{when}</p>
          </div>
        );
      })}

      {SAID.map(({ who, text, next, wide }, index) => {
        const on = now.said[index] === '1';
        const bubble = { className: styles.says, 'data-who': who, 'data-far': index < 2 || undefined, 'data-wide': wide, 'data-on': on || undefined, 'aria-hidden': !on };
        return next
          ? <button key={text} type="button" {...bubble} tabIndex={on ? 0 : -1} onClick={() => onStep(1)}>{text}</button>
          : <p key={text} {...bubble}>{text}</p>;
      })}

      <div className={styles.dial} aria-hidden={!now.dial}><small>Study room</small><b><Clock on={now.dial} /></b></div>
      <p className={styles.chat} data-on={now.chat || undefined}>One group chat, all of you in it.</p>
      <p className={styles.room}>One timer, and everyone’s on it.</p>
    </div>
  );
}
