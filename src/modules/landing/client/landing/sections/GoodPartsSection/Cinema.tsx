'use client';

import { useImperativeHandle, useRef, useState } from 'react';
import type { CSSProperties, Ref } from 'react';
import { ArrowLeft, ArrowRight, Bookmark, ChevronLeft, Circle } from 'lucide-react';
import { BITS, LEAVING, LECTURE, LINES, PARTS, REEL, ROWS, clockAt, hallAt, partOf } from './hall';
import styles from './Cinema.module.css';

/** What changes in steps. Everything that glides is a custom property, so React only works when there is something new. */
const stepsOf = (beat: number) => {
  const hall = hallAt(beat);
  const ranks = ROWS.flat().map(({ rank }) => rank);
  return {
    line: hall.line,
    scene: hall.begun ? REEL.findIndex(({ until }) => hall.lecture < until) : -1,
    empty: ranks.map((rank) => (rank < hall.gone && rank >= hall.back ? 1 : 0)).join(''),
    leaving: LEAVING.map(({ from, to }) => (beat > from && beat < to ? 1 : 0)).join(''),
    second: hall.curtain > 0.5,
    bit: hall.bit,
    whole: Math.round(hall.whole * PARTS),
    asking: hall.asked.findIndex((asked) => asked > 0.5 && asked < 1.5),
  };
};

export interface CinemaHandle { paint: (beat: number) => void }

/** The hall itself. Whoever holds it decides how the beat moves: the wheel on a computer, whole swipes in the hand. */
export function Cinema({ ref, id, onStep }: { ref: Ref<CinemaHandle>; id: string; onStep: (by: 1 | -1) => void }) {
  const root = useRef<HTMLDivElement>(null);
  const clock = useRef<HTMLSpanElement>(null);
  const [now, setNow] = useState(() => stepsOf(0));

  useImperativeHandle(ref, () => ({
    paint(beat) {
      const hall = hallAt(beat);
      const { asked, lecture, curtain, cut, rise, reel, bit } = hall;
      const place = hall.curtain > 0.5 ? BITS[bit].second / LECTURE.seconds : lecture;
      const vars: Record<string, number> = { t: lecture, curtain, cut, rise, reel, tag: place };
      asked.forEach((value, index) => { vars[`q${index}`] = value; });
      for (const [name, value] of Object.entries(vars)) root.current?.style.setProperty(`--${name}`, value.toFixed(4));
      if (clock.current) clock.current.textContent = clockAt(place);
      setNow((old) => {
        const next = stepsOf(beat);
        return (Object.keys(next) as (keyof typeof next)[]).every((key) => next[key] === old[key]) ? old : next;
      });
    },
  }), []);

  const shown = REEL[Math.max(0, now.scene)];
  return (
    <div ref={root} className={styles.hall} data-beat={now.line} data-second={now.second || undefined}>
      <div className={styles.screen} aria-hidden="true">
        <i style={{ backgroundImage: `url(/images/landing/${shown.image}.webp)` }} />
        <i style={{ backgroundImage: 'url(/images/landing/day/clip-blackhole.webp)', opacity: now.scene === REEL.length - 1 ? 1 : 0 }} />
        <p data-title={now.scene < 0 || undefined}>{now.scene < 0 ? <>{LECTURE.title}<small>2 hours 4 minutes</small></> : shown.says}</p>
      </div>
      <i className={styles.curtain} /><i className={styles.curtain} />
      <i className={styles.light} />

      <div className={styles.copy}>
        {LINES.map(([lead, accent], line) => {
          const Line = line ? 'p' : 'h2';
          return <Line key={lead} id={line ? undefined : `${id}-heading`} data-on={now.line === line || undefined}>{lead} <em>{accent}</em></Line>;
        })}
      </div>

      <div className={styles.bar} aria-hidden="true">
        <small>{now.whole === PARTS ? 'all of it, a few minutes at a time' : 'the same lecture, in short parts'}</small>
        <div>{Array.from({ length: PARTS }, (_, part) => {
          const from = BITS.findIndex(({ second }) => partOf(second) === part);
          return <i key={part} data-seen={now.second && ((from >= 0 && from <= now.bit) || part < now.whole) ? '' : undefined} data-now={(now.second && from === now.bit) || undefined} />;
        })}</div>
        <span ref={clock} className={styles.tag}>0:00:00</span>
        <span className={styles.end}>{clockAt(1)}</span>
      </div>

      <div className={styles.phone} role="group" aria-label="The same lecture on Undone" aria-hidden={!now.second}>
        <div className={styles.reel}>
          {BITS.map(({ title, minutes, image, says }, index) => (
            <article key={title} style={{ backgroundImage: `url(/images/landing/${image}.webp)` }} aria-hidden={now.bit !== index}>
              <p className={styles.says}>{says}</p>
              <p className={styles.title}>{title}<span>{minutes} min</span></p>
              <i data-run={(now.second && now.bit === index) || undefined} />
            </article>
          ))}
        </div>
        <div className={styles.head} aria-hidden="true"><ChevronLeft /><b><Circle />Undone</b><Bookmark /></div>
      </div>

      <div className={styles.seats} aria-hidden="true">
        {ROWS.map((row, line) => (
          <div key={line} style={{ '--line': line } as CSSProperties}>
            {row.map(({ who, at, side, rank }) => (
              <span key={at} data-gone={now.empty[at] === '1' || undefined} style={{ '--who': who, '--side': side, '--late': `${(rank * 0.5).toFixed(2)}s` } as CSSProperties}><i /><b /></span>
            ))}
          </div>
        ))}
      </div>

      {LEAVING.map(({ says, side }, index) => <p key={says} className={styles.leaving} data-side={side < 0 ? 'left' : 'right'} data-on={now.leaving[index] === '1' || undefined} aria-hidden="true">{says}</p>)}
      {BITS.map(({ asks }, index) => {
        const bubble = { className: styles.asks, 'data-side': index % 2 ? 'right' : 'left', style: { '--q': `var(--q${index}, 0)` } as CSSProperties };
        return index === BITS.length - 1
          ? <div key={asks} {...bubble} data-last="" aria-hidden={now.asking !== index}>{asks}</div>
          : <button key={asks} type="button" {...bubble} tabIndex={now.asking === index ? 0 : -1} data-on={now.asking === index || undefined} onClick={() => onStep(1)}>{asks}</button>;
      })}

      <div className={styles.steps}>
        <button type="button" aria-label="Back in the lecture" onClick={() => onStep(-1)}><ArrowLeft aria-hidden="true" /></button>
        <button type="button" aria-label="On in the lecture" onClick={() => onStep(1)}><ArrowRight aria-hidden="true" /></button>
      </div>
    </div>
  );
}
