'use client';

import { useCallback, useEffect, useImperativeHandle, useRef, useState } from 'react';
import type { CSSProperties } from 'react';
import { hop } from '@/src/client/feel/bursts';
import { buzz } from '@/src/client/feel/still';
import { sparks } from '@undone/notes-board/feel';
import type { StageProps } from '../Played';
import { glide } from '../glide';
import { COMING, FLIGHT, MINUTES, THINGS, skyAt, turnOf } from './pile';
import styles from './NightSky.module.css';

/** The quiet stars behind it all. Fixed positions, so server and browser agree. */
/** One shape, not 130: whatever moves here is worked out again for every element, on every frame. */
const FIELD = Array.from({ length: 130 }, (_, index) => ({
  x: Math.round(((index * 0.7548777) % 1) * 1440),
  y: Math.round(((index * 0.5698403) % 1) ** 1.35 * 620),
  r: 0.6 + ((index * 31) % 10) / 9,
})).map(({ x, y, r }) => `M${(x - r).toFixed(2)} ${y}a${r.toFixed(2)} ${r.toFixed(2)} 0 1 0 ${(2 * r).toFixed(2)} 0a${r.toFixed(2)} ${r.toFixed(2)} 0 1 0 ${(-2 * r).toFixed(2)} 0`).join('');
const TWINKLE = 'M0-7.5 L1.6-1.6 7.5 0 1.6 1.6 0 7.5-1.6 1.6-7.5 0-1.6-1.6Z';

/** What changes in steps. Everything that glides is a custom property. */
const stepsOf = (beat: number) => {
  const { line, never, told, named, left, lit, done, minutes, home } = skyAt(beat);
  return { line, never, told, named, left, minutes, home, lit: lit.join(), done: done.map(Number).join('') };
};

/** Her night on the roof: the things she left unfinished come to the middle of the sky, the talk first and then the other three. */
export function NightSky({ ref, id, onStep }: StageProps) {
  const root = useRef<HTMLDivElement>(null);
  const middle = useRef<SVGSVGElement>(null);
  const her = useRef<HTMLElement>(null);
  const things = useRef<(HTMLLIElement | null)[]>([]);
  const sparkNodes = useRef<(SVGCircleElement | null)[]>([]);
  /** Where her sparks leave from and how wide they swing around the words, in the units of the drawing in the middle. */
  const seat = useRef({ x: 100, y: 300, swing: 0 });
  /** Where each thing stands while it is told, in the same units. */
  const places = useRef(THINGS.map(() => ({ x: 0, y: 0, scale: 1 })));
  const beat = useRef(0);
  const [now, setNow] = useState(() => stepsOf(0));

  const paint = useCallback((at: number) => {
    beat.current = at;
    const { near, together, gloom, spark } = skyAt(at);
    glide(root.current, { together, gloom, spark, ...Object.fromEntries(near.map((value, index) => [`near-${index}`, value])) });
    COMING.forEach(({ thing, star, at: lands }, index) => {
      const node = sparkNodes.current[index];
      if (!node) return;
      const x = (at - lands + FLIGHT) / FLIGHT;
      const flying = x > 0 && x < 1;
      node.style.opacity = flying ? '1' : '0';
      if (!flying) return;
      const [starX, starY] = THINGS[thing].stars[star];
      const place = places.current[thing];
      const toX = 100 + place.x + (starX - 100) * place.scale;
      const toY = 80 + place.y + (starY - 80) * place.scale;
      const from = seat.current;
      const side = toX < 100 ? -1 : 1;
      const eased = 1 - (1 - x) ** 2;
      const bend = 2 * (1 - eased) * eased;
      node.setAttribute('cx', String((1 - eased) ** 2 * from.x + bend * (100 + side * from.swing) + eased ** 2 * toX));
      node.setAttribute('cy', String((1 - eased) ** 2 * from.y + bend * (from.y + toY) / 2 + eased ** 2 * toY));
    });
    setNow((old) => {
      const next = stepsOf(at);
      return (Object.keys(next) as (keyof typeof next)[]).every((key) => next[key] === old[key]) ? old : next;
    });
  }, []);
  useImperativeHandle(ref, () => ({ paint }), [paint]);

  useEffect(() => {
    const measure = () => {
      const box = middle.current!.getBoundingClientRect();
      if (!box.width) return;
      const from = her.current!.getBoundingClientRect();
      const unit = 200 / box.width;
      seat.current = { x: (from.left - box.left) * unit, y: (from.top - box.top) * unit, swing: Math.min(300, root.current!.offsetWidth * 0.42 * unit) };
      places.current = things.current.map((node) => {
        const style = getComputedStyle(node!);
        const read = (name: string) => Number(style.getPropertyValue(name));
        const size = 200 / read('--wide');
        return { x: read('--mx') * size, y: (read('--my') - read('--mid-y')) * size, scale: read('--ms') };
      });
      paint(beat.current);
    };
    measure();
    window.addEventListener('resize', measure);
    return () => window.removeEventListener('resize', measure);
  }, [paint]);

  const lit = now.lit.split(',').map(Number);
  const show = (on: boolean) => on || undefined;

  return (
    <div ref={root} className={styles.sky} data-home={show(now.home)}>
      <svg className={styles.field} data-glides="gloom" viewBox="0 0 1440 640" preserveAspectRatio="xMidYMin slice" aria-hidden="true">
        <path d={FIELD} />
      </svg>
      <i className={styles.shooting} /><i className={styles.shooting} />
      <i className={styles.roof} />
      <i className={styles.gloom} data-glides="gloom" />
      <i ref={her} className={styles.her} data-glides="spark" />

      <ul className={styles.things}>
        {THINGS.map(({ id: name, stars, lines, ...thing }, index) => {
          const told = now.told === turnOf(index);
          const done = now.done[index] === '1';
          const path = lines.map(([a, b]) => `M${stars[a]}L${stars[b]}`).join('');
          return (
            <li
              key={name}
              ref={(node) => { things.current[index] = node; }}
              data-thing={name}
              data-glides={`near-${index}`}
              style={{ '--near': `var(--near-${index}, 0)`, cursor: 'pointer' } as CSSProperties}
              data-done={show(done)}
              onClick={(event) => {
                hop(event.currentTarget);
                buzz(8);
                const rect = event.currentTarget.getBoundingClientRect();
                sparks(rect.left + rect.width / 2, rect.top + rect.height / 2, ['#fff3cf']);
                if (!now.home) onStep?.(1);
              }}
            >
              <svg viewBox="0 0 200 160" data-glides="together gloom" aria-hidden="true">
                <path className={styles.whole} d={path} />
                <path className={styles.glow} d={path} /><path className={styles.glow} d={path} />
                {lines.map(([a, b]) => <line key={`${a}-${b}`} x1={stars[a][0]} y1={stars[a][1]} x2={stars[b][0]} y2={stars[b][1]} pathLength={1} data-on={show(lit[index] > a && lit[index] > b)} />)}
                {stars.map(([x, y], star) => (
                  <g key={star} transform={`translate(${x} ${y})`} data-on={show(lit[index] > star)} style={{ '--late': `${(star % 5) * 0.5}s` } as CSSProperties}><circle r="1.7" /><path d={TWINKLE} /></g>
                ))}
              </svg>
              <p>
                <b data-on={show(told && now.named)}>{thing.name}</b>
                <span data-on={show(told && now.left)}><s>{thing.left}</s></span>
                <em data-on={show(told && done)}>{thing.done}</em>
              </p>
            </li>
          );
        })}
      </ul>

      <svg ref={middle} className={styles.middle} viewBox="0 0 200 160" aria-hidden="true">
        {COMING.map((_, index) => <circle key={index} ref={(node) => { sparkNodes.current[index] = node; }} r="3" />)}
      </svg>
      <div className={styles.minutes}>{MINUTES.map(({ when }) => <p key={when} data-on={show(now.minutes === when)}>{when}</p>)}</div>

      <div className={styles.words}>
        <h2 id={`${id}-heading`} data-on={show(now.line === 'pile')}>Everyone has a pile of things <em>they meant to finish.</em></h2>
        <p data-on={show(now.line === 'waiting')}><small>Good things, too.</small><span data-on={show(now.never)}>They’re waiting for a free afternoon <em>that never comes.</em></span></p>
        <p data-on={show(now.line === 'but')}>But a few spare minutes <em>come every day.</em></p>
        <p data-on={show(now.line === 'end')}>Until one night, <em>nothing’s left undone.</em></p>
      </div>
    </div>
  );
}
