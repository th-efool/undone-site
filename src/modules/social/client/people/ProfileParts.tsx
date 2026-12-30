'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { ArrowRight } from 'lucide-react';
import { carryFrom } from '@/src/client/feel/carry';
import { LIMITS } from '@/src/modules/social/shared/people';
import { BADGES, badgeOf } from '@/src/modules/social/shared/badges';
import { Bracelet } from '@/src/modules/social/shared/bracelet/Bracelet';
import { Creature } from '@/src/modules/social/shared/creature/Creature';
import { readLook } from '@/src/modules/social/shared/look';
import type { PersonProfile } from '@/src/modules/social/shared/people';
import { BadgePicture } from '@/src/modules/social/shared/people-ui/BadgePicture';
import { cardQuery, writeTo } from '@/src/modules/social/shared/people-ui/api';
import { BraceletSheet } from '@/src/modules/social/shared/today/BraceletSheet';
import styles from './Profile.module.css';

const SHOWN = 5;
const dateOf = (day: string, options: Intl.DateTimeFormatOptions) => new Date(`${day.slice(0, 10)}T12:00:00Z`).toLocaleDateString('en-GB', { ...options, timeZone: 'UTC' });

/** What a badge says underneath: how many it was for. */
export const wonFor = (key: string, tier: number) => {
  const badge = badgeOf(key);
  const needed = badge?.tiers[tier - 1]?.[0];
  return badge && needed ? `${needed} ${badge.unit[needed === 1 ? 0 : 1]}` : '';
};

/** Five of them: pinned first, then the newest. Fewer than five, and the next ones stand there in pencil. With `onPin` they can be pulled into another order. */
export function Badges({ badges, onOpen, onPin }: { badges: NonNullable<PersonProfile['badges']>; onOpen: (key?: string) => void; onPin?: (keys: string[]) => void }) {
  const got = badges.got.slice(0, SHOWN);
  const next = BADGES.filter(({ key }) => !badges.got.some((one) => one.key === key)).slice(0, SHOWN - got.length);
  return (
    <section className={styles.block} aria-labelledby="badges">
      <header><h2 id="badges">Badges</h2><button type="button" className={styles.more} onClick={() => onOpen()}>{badges.got.length ? `All ${badges.got.length}` : 'See them all'}</button></header>
      <ul className={styles.badges}>
        {got.map(({ key, tier }) => <li key={key}><button type="button" data-badge={key} onDragStart={(event) => event.preventDefault()} onPointerDown={onPin && ((event) => { const el = event.currentTarget; carryFrom(event, () => ({ el, goal: (under) => { const other = under.closest<HTMLElement>('[data-badge]'); const next = other && frontOrder(got.map((one) => one.key), badges.pinned, key, other.dataset.badge!); return next ? { el: other, says: 'Stand here', run: () => onPin(next) } : null; } }), { touch: true }); })} onClick={() => onOpen(key)}><BadgePicture badge={key} got /><b>{badgeOf(key)?.name}</b><small>{wonFor(key, tier)}</small></button></li>)}
        {next.map(({ key, name, ...badge }) => (
          <li key={key}><button type="button" onClick={() => onOpen(key)}><BadgePicture badge={key} got={false} /><b>{'surprise' in badge ? 'A surprise' : name}</b><small>{'surprise' in badge ? 'Nobody will tell you' : 'Not yet'}</small></button></li>
        ))}
      </ul>
    </section>
  );
}

/**
 * Who stands at the front after `key` was dropped on `other`. Only the first few can be kept in order, so a drop further back takes it off the front.
 * Null when that changes nothing.
 */
export function frontOrder(shown: string[], pinned: string[], key: string, other: string): string[] | null {
  const to = shown.indexOf(other);
  if (key === other || to < 0) return null;
  const rest = shown.filter((one) => one !== key);
  rest.splice(to, 0, key);
  // Everybody up to where it stands now has to be kept there too, or it would not stay.
  const front = to < LIMITS.pinned ? rest.slice(0, Math.max(to + 1, Math.min(pinned.length, LIMITS.pinned))) : pinned.filter((one) => one !== key);
  return front.join() === pinned.join() ? null : front;
}

const MARKS = { in: 'done', kept: 'a day off, saved', out: 'not done', ahead: 'still to come' } as const;

/** Four weeks of them: awake on the days they did, asleep on the others. */
export function Weeks({ days: { marks, streak, longest }, look }: { days: NonNullable<PersonProfile['days']>; look: PersonProfile['look'] }) {
  return (
    <section className={styles.block} aria-labelledby="weeks">
      <header>
        <h2 id="weeks">The last four weeks</h2>
        {streak > 1 ? <p><b>{streak}</b> days in a row</p> : longest > 1 && <p>Best so far: <b>{longest}</b> days</p>}
      </header>
      <ol className={styles.weeks}>
        {marks.map(({ day, mark }) => (
          <li key={day} data-mark={mark} role="img" aria-label={`${dateOf(day, { weekday: 'long', day: 'numeric', month: 'long' })}: ${MARKS[mark]}`} title={dateOf(day, { weekday: 'short', day: 'numeric', month: 'short' })}>
            {mark !== 'ahead' && <Creature look={look} mood={mark === 'in' ? 'awake' : 'sleep'} />}
          </li>
        ))}
      </ol>
    </section>
  );
}

/** Three things they like talking about. Tapping one opens a chat with it written. */
export function AskMe({ things, to: id, onEdit }: { things: string[]; to: string | null; onEdit?: () => void }) {
  return (
    <section className={styles.ask} aria-labelledby="ask">
      <header><h2 id="ask">Ask me about</h2>{onEdit && things.length > 0 && <button type="button" className={styles.more} onClick={onEdit}>Change</button>}</header>
      <ul>
        {things.map((thing) => <li key={thing}>{id ? <Link href={writeTo(id, `Tell me about ${thing}`)}>{thing}<ArrowRight aria-hidden="true" /></Link> : <span>{thing}</span>}</li>)}
        {onEdit && !things.length && <li><button type="button" onClick={onEdit}>Nothing yet. Pick three things.</button></li>}
      </ul>
    </section>
  );
}

/** What the two of us have done, with our bracelet in the middle of it. What we never did is not mentioned. */
export function Us({ us, person, me, look }: { us: NonNullable<PersonProfile['us']>; person: PersonProfile['person']; me: string; look: PersonProfile['look'] }) {
  const [open, setOpen] = useState(false);
  const { data } = useQuery(cardQuery(me));
  const { bracelet } = us;
  const mine = data?.look ?? readLook(null, me);
  const lines = ([[us.days, 'day', 'days', 'you both did'], [us.evenings, 'evening', 'evenings', 'side by side'], [us.promises, 'promise', 'promises', 'kept']] as const).filter(([count]) => count > 0);
  return (
    <section className={`${styles.block} ${styles.us}`} aria-labelledby="us">
      <h2 id="us">You and {person.name}</h2>
      {bracelet && bracelet.beads.length > 0 && <button type="button" className={styles.bracelet} onClick={() => setOpen(true)} aria-label="Look at your bracelet"><Bracelet beads={bracelet.beads} word={bracelet.word} mine={mine.color} theirs={look.color} size={210} /><span><Creature look={mine} /><Creature look={look} /></span></button>}
      {lines.map(([count, one, more, what]) => <p key={what}><b>{count}</b> {count === 1 ? one : more} {what}</p>)}
      <small>Friends since {dateOf(us.since, { day: 'numeric', month: 'long', year: 'numeric' })}{us.partner === 'partner' && ', and partners'}.{!lines.length && ' The rest is up to you two.'}</small>
      {open && bracelet && <BraceletSheet friend={person} me={{ name: 'You', look: mine, in: true }} them={{ name: person.name, look, in: true }} bracelet={bracelet} onClose={() => setOpen(false)} />}
    </section>
  );
}
