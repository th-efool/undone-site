'use client';

import { useMemo, useState } from 'react';
import { Pause, Play } from 'lucide-react';
import { useTell } from '../useTell';
import { minutes } from '../words';
import { player, usePlaying } from './player';
import styles from './Voice.module.css';

const BARS = 40;
/** The drawn wave always has the same number of bars, whatever was recorded. */
export function barsOf(wave: number[], count = BARS): number[] {
  if (!wave.length) return Array.from({ length: count }, () => 0.15);
  const loud = Math.max(...wave, 1);
  return Array.from({ length: count }, (_, index) => {
    const part = wave.slice(Math.floor((index * wave.length) / count), Math.max(Math.floor((index * wave.length) / count) + 1, Math.floor(((index + 1) * wave.length) / count)));
    return Math.max(0.12, Math.max(...part, 0) / loud);
  });
}

/** Play, the wave to look through, how long, and how fast. */
export function Voice({ url: given, seconds, wave }: { url: string; seconds: number; wave: number[] }) {
  // My own recording keeps playing from here when the server gives it another address.
  const [url] = useState(given);
  const { on, at, speed, url: current } = usePlaying(url);
  const bars = useMemo(() => barsOf(wave), [wave]);
  const tell = useTell();
  const total = Math.max(1, seconds);
  const share = Math.min(1, at / total);
  const seek = (event: React.PointerEvent<HTMLElement>) => {
    const box = event.currentTarget.getBoundingClientRect();
    player.seek(url, Math.min(0.99, Math.max(0, (event.clientX - box.left) / box.width)) * total);
  };
  return (
    <div className={styles.voice}>
      <button type="button" className={styles.play} aria-label={on ? 'Pause' : 'Play voice message'} onClick={() => void tell(player.toggle(url).catch(() => { throw new Error('This voice message doesn’t play here.'); }))}>{on ? <Pause aria-hidden="true" /> : <Play aria-hidden="true" />}</button>
      <div
        className={styles.wave} role="slider" tabIndex={0} aria-label="Where in the voice message" aria-valuemin={0} aria-valuemax={Math.round(total)} aria-valuenow={Math.round(at)} aria-valuetext={`${minutes(at)} of ${minutes(total)}`}
        onPointerDown={(event) => { event.stopPropagation(); event.currentTarget.setPointerCapture(event.pointerId); seek(event); }}
        onPointerMove={(event) => { if (event.currentTarget.hasPointerCapture(event.pointerId)) seek(event); }}
        onKeyDown={(event) => { const step = event.key === 'ArrowRight' ? 2 : event.key === 'ArrowLeft' ? -2 : 0; if (step) { event.preventDefault(); event.stopPropagation(); player.seek(url, Math.min(total - 0.1, Math.max(0, at + step))); } }}
      >
        {bars.map((height, index) => <i key={index} style={{ height: `${height * 100}%` }} data-heard={share > index / BARS || undefined} />)}
      </div>
      {current ? <button type="button" className={styles.speed} aria-label={`Speed ${speed} times. Change it`} onClick={player.faster}>{speed}×</button> : null}
      <small>{minutes(current ? at : total)}</small>
    </div>
  );
}
