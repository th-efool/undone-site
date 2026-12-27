'use client';

import { useImperativeHandle, useRef, useState } from 'react';
import type { CSSProperties } from 'react';
import type { StageProps } from '../Played';
import { Lesson, Rails, WatchDock } from '../../Hero/FeedPlayer';
import feed from '../../Hero/FeedPreview.module.css';
import { BITS, FILLED, LINES, TALK, TIMES_TOGETHER, VIDEO_MINUTES, friendAt } from './story';
import styles from './Friend.module.css';

/** What changes in steps. Everything that glides is a custom property, so React only works when there is something new. */
const stepsOf = (beat: number) => {
  const { line, talk, bit, open, finished } = friendAt(beat);
  return { line, talk, bit, feed: open > 0.5 && finished < 0.5 };
};
const art = (image: string, focus = 50) => ({ backgroundImage: `url(/images/landing/friend/${image}.webp)`, '--focus': `${focus}%` }) as CSSProperties;
const vars = (values: Record<string, string | number>) => values as CSSProperties;

export function Friend({ ref, id }: StageProps) {
  const root = useRef<HTMLDivElement>(null);
  const [now, setNow] = useState(() => stepsOf(0));

  useImperativeHandle(ref, () => ({
    paint(beat) {
      const { line: _line, talk: _talk, bit: _bit, photos, bits, ...glides } = friendAt(beat);
      const values: Record<string, number> = { ...glides };
      photos.forEach((value, index) => { values[`photo-${index}`] = value; });
      bits.forEach((value, index) => { values[`bit-${index}`] = value; });
      for (const [name, value] of Object.entries(values)) root.current?.style.setProperty(`--${name}`, value.toFixed(4));
      setNow((old) => {
        const next = stepsOf(beat);
        return (Object.keys(next) as (keyof typeof next)[]).every((key) => next[key] === old[key]) ? old : next;
      });
    },
  }), []);

  const bit = BITS[now.bit];
  const watched = BITS.slice(0, now.bit + 1).reduce((total, { minutes }) => total + minutes, 0);
  const said = TALK[now.talk];
  return (
    <div ref={root} className={styles.room} data-beat={now.line}>
      <div className={styles.copy}>
        {LINES.map(([lead, accent], line) => {
          const Line = line ? 'p' : 'h2';
          return <Line key={lead} id={line ? undefined : `${id}-heading`} data-on={now.line === line || undefined}>{lead} <em>{accent}</em></Line>;
        })}
      </div>

      <div className={styles.scene} aria-hidden="true">
        <div className={`${feed.preview} ${styles.player}`}>
          <div className={styles.feed}>
            <div className={styles.bits}>
              {BITS.map(({ image }, index) => <div key={image} data-now={(now.feed && now.bit === index) || undefined} style={vars({ '--at': index, '--left': `var(--bit-${index}, 0)` })}><i style={art(image)} /><b /></div>)}
            </div>
            <Rails />
            <div key={now.bit} className={styles.lesson}>
              <Lesson on={now.bit} title={bit.title} from="Video" minutes={bit.minutes} watched={(watched / VIDEO_MINUTES) * 100} code="3-hour video" />
            </div>
            <WatchDock />
          </div>
          <div className={styles.pictures}>
            {TIMES_TOGETHER.map(({ image, focus }, index) => <i key={image} className={styles.time} style={{ ...art(image, focus), ...vars({ '--left': `var(--photo-${index}, 0)` }), zIndex: TIMES_TOGETHER.length - index }} />)}
            <i className={styles.birth} style={art('birth', 100)} />
            <i className={styles.asleep} style={art('asleep', 100)} />
            <i className={styles.wheat} style={art('wheat', 100)} />
          </div>
          <i className={styles.finished} style={art('finished', 55)} />
        </div>

        {TIMES_TOGETHER.map(({ image, focus }, index) => <div key={image} className={styles.photo} data-slot={index} style={vars({ '--s': `var(--photo-${index}, 0)` })}><i style={art(image, focus)} /></div>)}
        {BITS.map(({ image }, index) => <div key={image} className={styles.photo} data-slot={index} data-bit="" style={vars({ '--s': `var(--bit-${index}, 0)` })}><i style={art(image)} /></div>)}

        {said && <div key={now.talk} className={styles.says} style={vars({ '--x': `${said.x}%`, '--hand-x': `${said.handX}%`, '--right': `${Math.max(1, 82 - said.x)}%` })}><span>{said.text}</span></div>}

        <div className={styles.bar}>
          <div>{FILLED.map((turn) => <i key={turn} style={vars({ '--turn': turn })} />)}</div>
          <b />
          <span>0:04:00</span><span>3:00:00</span>
        </div>
      </div>
    </div>
  );
}
