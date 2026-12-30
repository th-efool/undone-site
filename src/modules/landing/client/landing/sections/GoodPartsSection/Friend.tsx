'use client';

import { useImperativeHandle, useRef, useState } from 'react';
import type { CSSProperties } from 'react';
import { squash, wobble } from '@/src/client/feel/bursts';
import { buzz } from '@/src/client/feel/still';
import type { StageProps } from '../Played';
import { glide } from '../glide';
import { Lesson, Rails, WatchDock } from '../../Hero/FeedPlayer';
import feed from '../../Hero/FeedPreview.module.css';
import { BITS, FILLED, LINES, TALK, TIMES_TOGETHER, VIDEO_MINUTES, friendAt } from './story';
import styles from './Friend.module.css';

/** What changes in steps. Everything that glides is a custom property, so React only works when there is something new. */
const stepsOf = (beat: number) => {
  const { line, talk, bit, open, finished } = friendAt(beat);
  return { line, talk, bit, feed: open > 0.5 && finished < 0.5, waiting: beat < 4.1 || finished === 1 };
};
const art = (image: string, focus = 50) => ({ backgroundImage: `url(/images/landing/friend/${image}.webp)`, '--focus': `${focus}%` }) as CSSProperties;
const vars = (values: Record<string, string | number>) => values as CSSProperties;

export function Friend({ ref, id, onStep }: StageProps) {
  const root = useRef<HTMLDivElement>(null);
  const [now, setNow] = useState(() => stepsOf(0));

  useImperativeHandle(ref, () => ({
    paint(beat) {
      const { line: _line, talk: _talk, bit: _bit, photos, bits, ...glides } = friendAt(beat);
      const values: Record<string, number> = { ...glides };
      photos.forEach((value, index) => { values[`photo-${index}`] = value; });
      bits.forEach((value, index) => { values[`bit-${index}`] = value; });
      glide(root.current, values);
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
      <div className={styles.copy} data-glides="low">
        {LINES.map(([lead, accent], line) => {
          const Line = line ? 'p' : 'h2';
          return <Line key={lead} id={line ? undefined : `${id}-heading`} data-on={now.line === line || undefined}>{lead} <em>{accent}</em></Line>;
        })}
      </div>

      <div className={styles.scene} data-glides="low" aria-hidden="true">
        <div className={`${feed.preview} ${styles.player}`} data-glides="frame">
          <div className={styles.feed} data-glides="open" data-waiting={now.waiting || undefined}>
            <div className={styles.bits} data-glides="bitReel bit-0 bit-1 bit-2 bit-3">
              {BITS.map(({ image }, index) => <div key={image} data-now={(now.feed && now.bit === index) || undefined} style={vars({ '--at': index, '--left': `var(--bit-${index}, 0)` })}><i style={art(image)} /><b /></div>)}
            </div>
            <Rails />
            <div key={now.bit} className={styles.lesson}>
              <Lesson on={now.bit} title={bit.title} from="Video" minutes={bit.minutes} watched={(watched / VIDEO_MINUTES) * 100} code="3-hour video" />
            </div>
            <WatchDock />
          </div>
          <div className={styles.pictures} data-glides="open birth asleep look wheat photo-0 photo-1 photo-2 photo-3">
            {TIMES_TOGETHER.map(({ image, focus }, index) => <i key={image} className={styles.time} style={{ ...art(image, focus), ...vars({ '--left': `var(--photo-${index}, 0)` }), zIndex: TIMES_TOGETHER.length - index }} />)}
            <i className={styles.birth} style={art('birth', 100)} />
            <i className={styles.asleep} style={art('asleep', 100)} />
            <i className={styles.wheat} style={art('wheat', 100)} />
          </div>
          <i className={styles.finished} data-glides="finished" style={art('finished', 55)} />
        </div>

        {TIMES_TOGETHER.map(({ image, focus }, index) => <div key={image} className={styles.photo} data-slot={index} data-glides={`gather gone photo-${index}`} style={{ ...vars({ '--s': `var(--photo-${index}, 0)` }), cursor: 'pointer' }} onClick={(e) => { e.stopPropagation(); wobble(e.currentTarget); buzz(8); }}><i style={art(image, focus)} /></div>)}
        {BITS.map(({ image }, index) => <div key={image} className={styles.photo} data-slot={index} data-bit="" data-glides={`bar bit-${index}`} style={{ ...vars({ '--s': `var(--bit-${index}, 0)` }), cursor: 'pointer' }} onClick={(e) => { e.stopPropagation(); wobble(e.currentTarget); buzz(8); if (now.waiting) onStep?.(1); }}><i style={art(image)} /></div>)}

        {said && <div key={now.talk} className={styles.says} style={vars({ '--x': `${said.x}%`, '--hand-x': `${said.handX}%`, '--right': `${Math.max(1, 82 - said.x)}%` })}><span>{said.text}</span></div>}

        <div className={styles.bar} data-glides="bar cut fill">
          <div>{FILLED.map((turn) => <i key={turn} style={{ ...vars({ '--turn': turn }), cursor: 'pointer' }} onClick={(e) => { e.stopPropagation(); squash(e.currentTarget); buzz(8); }} />)}</div>
          <b />
          <span>0:04:00</span><span>3:00:00</span>
        </div>
      </div>
    </div>
  );
}
