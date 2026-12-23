'use client';

import type { CSSProperties } from 'react';
import clsx from 'clsx';
import { useSeen } from '../useSeen';
import { SharedTimer } from './SharedTimer';
import { WAYS, WINDOWS } from './windows';
import styles from './HandNeighbours.module.css';

const FRIENDS = WINDOWS.flatMap(({ says }, index) => (says ? [index] : []));
const OTHERS = WINDOWS.flatMap(({ goal }, index) => (goal ? [index] : []));
const crop = (index: number, n: number) => ({ '--col': index % 4, '--row': Math.floor(index / 4), '--n': n }) as CSSProperties;
const [same, talk, room] = WAYS;

/** In the hand the house is a walk down three floors. Each floor is one thing friends do for each other: the ledge says which, then you see them at it. */
export function HandNeighbours({ id = 'community', className }: { id?: string; className?: string }) {
  const { ref: windows, seen: sharing } = useSeen<HTMLDivElement>(0.35);
  const { ref: chat, seen: talking } = useSeen<HTMLUListElement>(0.3);
  const { ref: study, seen: studying } = useSeen<HTMLDivElement>(0.2);
  return (
    <section id={id} aria-labelledby={`${id}-heading`} className={clsx(styles.section, className)}>
      <div data-stop="" className={styles.roof}>
        <p>Nobody skips the gym when a friend is waiting.</p>
        <h2 id={`${id}-heading`}>Some things stick <em>better with friends.</em></h2>
      </div>

      <div className={styles.floor}><h3>{same.name}</h3><p>{same.line}</p></div>
      <div ref={windows} className={styles.windows} data-lit={sharing || undefined} aria-hidden="true">
        {FRIENDS.map((index, n) => <span key={index} style={crop(index, n)}><i /><b>Space</b></span>)}
        <svg viewBox="0 0 100 100" preserveAspectRatio="none"><path pathLength={1} d="M25 25H75V75H25Z" /></svg>
      </div>

      <div data-stop="" className={styles.floor}><h3>{talk.name}</h3><p>{talk.line}</p></div>
      <ul ref={chat} className={styles.chat} data-lit={talking || undefined}>
        {FRIENDS.map((index, n) => <li key={index} style={crop(index, n)}><i aria-hidden="true" /><p>{WINDOWS[index].says}</p></li>)}
      </ul>

      <div data-stop="" className={styles.floor}><h3>{room.name}</h3><p>{room.line}</p></div>
      <div ref={study} data-stop="" className={clsx(styles.windows, styles.room)} data-lit={studying || undefined} aria-hidden="true">
        {OTHERS.map((index, n) => <span key={index} style={crop(index, n)}><i /><b>{WINDOWS[index].goal}</b></span>)}
        <div className={styles.clock}><SharedTimer /></div>
      </div>
    </section>
  );
}
