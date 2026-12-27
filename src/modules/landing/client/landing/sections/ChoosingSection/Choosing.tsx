'use client';

import { useImperativeHandle, useRef, useState } from 'react';
import type { CSSProperties } from 'react';
import { Play } from 'lucide-react';
import type { StageProps } from '../Played';
import { Lesson, Rails, ReadDock, WatchDock } from '../../Hero/FeedPlayer';
import feed from '../../Hero/FeedPreview.module.css';
import { pieceFor } from './pieces';
import { FLICKED, LINES, MINUTES, PAGE, SCENES, choosingAt } from './story';
import styles from './Choosing.module.css';

/** What changes in steps. Everything that glides is a custom property, so React only works when there is something new. */
const stepsOf = (beat: number) => {
  const { line, scene, card, says, left, open } = choosingAt(beat);
  return { line, scene, card, says, left, on: open > 0.6 };
};
const vars = (values: Record<string, string | number>) => values as CSSProperties;
const art = (path: string) => ({ backgroundImage: `url(/images/landing/${path}.webp)` });

export function Choosing({ ref, id }: StageProps) {
  const root = useRef<HTMLDivElement>(null);
  const [now, setNow] = useState(() => stepsOf(0));

  useImperativeHandle(ref, () => ({
    paint(beat) {
      const { reel, choose, rooms, button, press, open, minutes } = choosingAt(beat);
      const values: Record<string, number> = { reel, choose, button, press, open, minutes };
      rooms.forEach((value, index) => { values[`room-${index}`] = value; });
      for (const [name, value] of Object.entries(values)) root.current?.style.setProperty(`--${name}`, value.toFixed(4));
      setNow((old) => {
        const next = stepsOf(beat);
        return (Object.keys(next) as (keyof typeof next)[]).every((key) => next[key] === old[key]) ? old : next;
      });
    },
  }), []);

  const scene = SCENES[now.scene];
  const { title, minutes } = pieceFor(scene.id);
  const read = scene.id === 'dishes';
  return (
    <div ref={root} className={styles.room} data-line={now.line}>
      <div aria-hidden="true">
        {SCENES.map(({ id: place }, index) => (
          <div key={place} className={styles.place} style={vars({ opacity: `var(--room-${index}, ${index ? 0 : 1})` })}>
            <i className={styles.spot} data-place={place} />
          </div>
        ))}
        <i className={`${styles.spot} ${styles.dark}`} data-place={scene.id} />
      </div>

      <div className={styles.copy}>
        {LINES.map(([lead, accent], line) => {
          const Line = line ? 'p' : 'h2';
          return <Line key={lead} id={line ? undefined : `${id}-heading`} data-on={now.line === line || undefined}>{lead} <em>{accent}</em></Line>;
        })}
      </div>

      <div className={`${styles.spot} ${styles.stage}`} data-place={scene.id} aria-hidden="true">
        <div className={styles.reel}>
          {FLICKED.map(({ image, title: name, size }, index) => (
            <div key={image} data-now={now.card === index || undefined} style={{ ...art(image), ...vars({ '--at': index }) }}><p><b>{name}</b><span>{size}</span></p></div>
          ))}
          {now.says && <strong key={now.card}>{FLICKED[now.card].says}</strong>}
        </div>

        <span className={styles.press}><i /><b><Play fill="currentColor" /></b></span>

        <div className={`${feed.preview} ${styles.player}`} data-on={now.on || undefined}>
          <i className={styles.next} style={art('day/clip-leavitt')} /><i className={styles.next} style={art('day/clip-blackhole')} />
          <Rails />
          <Lesson key={scene.id} on={scene.on} title={title} from={scene.from} minutes={minutes} watched={scene.watched} code="Space" source="From your pile" read={read} />
          {read ? (
            <div className={styles.page}>
              <h4>{PAGE.title}</h4>
              {PAGE.text.map((text, index) => <p key={text}><mark style={vars({ '--i': index })}>{text}</mark></p>)}
            </div>
          ) : <div className={styles.film}><i style={art(`after/pick-${scene.id}`)} /><b /></div>}
          {read ? <ReadDock aloud /> : <WatchDock />}
        </div>
      </div>

      <div className={styles.minutes} aria-hidden="true">
        <div>{Array.from({ length: MINUTES }, (_, index) => <i key={index} data-spent={index >= now.left || undefined} />)}</div>
        <p>{now.line === LINES.length - 1 ? `${MINUTES} good minutes` : `${now.left} ${now.left === 1 ? 'minute' : 'minutes'} left`}</p>
      </div>
    </div>
  );
}
