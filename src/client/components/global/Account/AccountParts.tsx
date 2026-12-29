'use client';

import { useState } from 'react';
import clsx from 'clsx';
import { Flame } from 'lucide-react';
import type { MyCard } from '@/src/modules/social/shared/people';
import { placeOf, readLook } from '@/src/modules/social/shared/look';
import { Figure } from '@/src/modules/social/shared/picture/Picture';
import type { Account } from './useAccount';
import styles from './AccountParts.module.css';

/** Their picture, or the first letter of their name. The size is the caller's. */
export function AccountFace({ account: { image, name, mine, loading }, className }: { account: Pick<Account, 'image' | 'name' | 'mine' | 'loading'>; className?: string }) {
  const [broken, setBroken] = useState<string | null>(null);
  return image && broken !== image
    // eslint-disable-next-line @next/next/no-img-element -- photo hosts are whatever people signed in with
    ? <img className={clsx(styles.face, className)} src={image} alt="" referrerPolicy="no-referrer" draggable={false} onError={() => setBroken(image)} />
    : <span className={clsx(styles.face, className)} aria-hidden="true">{loading ? '' : mine ? [...name][0].toUpperCase() : 'G'}</span>;
}

/** Me in my place. A guest is only a pencil drawing so far. */
export function AccountScene({ account: { card, mine }, className }: { account: Pick<Account, 'card' | 'mine'>; className?: string }) {
  const look = mine ? card?.look : readLook(null, 'guest');
  const [ready, setReady] = useState(false);
  return (
    <div className={clsx(styles.scene, className)} aria-hidden="true">
      {look && (
        <div className={styles.place} data-ready={ready || undefined}>
          {/* eslint-disable-next-line @next/next/no-img-element -- a small fixed picture of the site's own */}
          <img className={styles.ground} data-place={look.place} src={placeOf(look.place)} alt="" draggable={false} onLoad={() => setReady(true)} />
          <span className={styles.figure} data-with={look.company ? true : undefined}><Figure look={look} pencil={!mine} eager /></span>
        </div>
      )}
    </div>
  );
}

const days = (count: number) => `${count} day${count === 1 ? '' : 's'}`;
const SAYS = { done: 'done', kept: 'covered', off: 'not done' };
const weekday = (day: string, weekday: 'long' | 'narrow') => new Date(`${day}T12:00:00Z`).toLocaleDateString('en', { weekday, timeZone: 'UTC' });
export const todayLine = ({ done, left, pieces }: MyCard['today']) =>
  done ? 'Today counts' : `${left}${pieces ? ' more' : ''} ${left === 1 ? 'piece' : 'pieces'} and today counts`;

/** The streak, the last seven days, and what today still needs. */
export function AccountToday({ card, className }: { card: MyCard | undefined; className?: string }) {
  if (!card) return <div className={clsx(styles.today, className)} data-waiting="" aria-hidden="true" />;
  const { streak, today, week } = card;
  return (
    <section className={clsx(styles.today, className)} aria-label="Your days">
      <p className={styles.streak} data-off={!streak || undefined}><Flame aria-hidden="true" />{streak ? `${days(streak)} in a row` : 'A new streak starts today'}</p>
      <ol className={styles.week}>
        {week.map(({ day, state }, index) => (
          <li key={day} data-state={state} data-today={index === week.length - 1 || undefined} aria-label={`${index === week.length - 1 ? 'Today' : weekday(day, 'long')}: ${SAYS[state]}`}>
            <i aria-hidden="true" /><span aria-hidden="true">{weekday(day, 'narrow')}</span>
          </li>
        ))}
      </ol>
      <p className={styles.line}><span>{todayLine(today)}</span>{today.minutes > 0 && <span>{today.minutes} min</span>}</p>
    </section>
  );
}
