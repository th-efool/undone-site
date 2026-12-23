'use client';

import Link from 'next/link';
import { Flame } from 'lucide-react';
import type { BodyDoubling, Friend, Me } from '@/src/modules/social/shared/contracts';
import { lineUp } from '@/src/modules/social/shared/photo';
import type { Act } from '../useSocial';
import type { PersonView } from '../stage/PersonStage';
import { Picture, framesFor, poseOf } from './Picture';
import { useArrivals } from './useArrivals';
import page from '../BodyDoubling.module.css';
import styles from './Photo.module.css';

const DAY_MS = 86_400_000;
const SIGNS = 2;
const minutesIn = (at: string) => Math.max(1, Math.floor((Date.now() - Date.parse(at)) / 60_000));
const isFresh = (at: string) => Date.now() - Date.parse(at) < DAY_MS;
const clock = (at: string) => new Date(at).toLocaleTimeString('en', { hour: 'numeric', minute: '2-digit' }).toLowerCase();

type Open = (id: string, view?: PersonView) => void;

/** The goal I share with a friend who is in the photo; the two of us hold its ribbon. */
export const partnerOf = ({ pledges, friends }: BodyDoubling) => pledges.find((card) => card.status === 'ACTIVE' && friends.some((friend) => friend.inFrame && friend.id === card.friend.person.id));

/** Today's photo: whoever has done their day is in it in colour, everybody else is a pencil sketch with a place kept for them. */
export function Photo({ data, act, busy, onOpen, onDress, children }: { data: BodyDoubling; act: Act; busy: boolean; onOpen: Open; onDress: () => void; children?: React.ReactNode }) {
  const { me, friends, feats } = data;
  const promise = partnerOf(data);
  const partner = promise?.friend.person.id ?? null;
  const crowd = lineUp(me, friends, partner);
  const arrived = useArrivals(crowd.filter(({ done }) => done).map(({ id }) => id));
  const mine = crowd.indexOf(me);
  const { wide, tall } = framesFor(crowd.length, mine);
  const signs = feats.filter(({ person, at }) => crowd.some(({ id, done }) => done && id === person.id) && isFresh(at)).slice(0, SIGNS);
  const between = (frame: typeof wide) => `${(frame.poses[mine].x + (frame.poses[mine + 1]?.x ?? 0)) / 2}%`;

  return (
    <section className={styles.print} aria-label="Today’s photo">
      <div className={styles.window}>
        <Picture
          place={me.look.place} me={mine} onPick={(id) => (id === me.id ? onDress() : onOpen(id))}
          people={crowd.map((one) => ({ id: one.id, name: one === me ? 'You' : one.name, look: one.look, pencil: !one.done, arriving: arrived.has(one.id), flowers: one.flowers }))}
        >
          {crowd.map((one, index) => one.now && <span key={one.id} className={styles.tag} style={poseOf(wide, tall, index)} suppressHydrationWarning><i />{one === me ? 'You' : one.name}, here now</span>)}
          {signs.map((feat) => (
            <span key={feat.id} className={styles.sign} style={poseOf(wide, tall, crowd.findIndex(({ id }) => id === feat.person.id))}>{feat.number !== null && <b>{feat.number}</b>}{feat.text}</span>
          ))}
          {promise && <span className={styles.ribbon} style={{ '--x': between(wide), '--px': between(tall) } as React.CSSProperties}><span>Day {promise.days - promise.daysLeft + 1} of {promise.days}</span></span>}
          {children}
        </Picture>
      </div>
      <ul className={styles.names} data-rows={wide.step === null || undefined} style={{ '--count': wide.step === null ? Math.ceil(crowd.length / 2) : crowd.length, '--wide': wide.step === null ? '100%' : `${wide.step * crowd.length}%` } as React.CSSProperties}>
        {crowd.map((one) => (
          <li key={one.id}>
            <span><b>{one === me ? 'You' : one.name}{one.streak > 1 && <i aria-label={`${one.streak} days in a row`}><Flame aria-hidden="true" />{one.streak}</i>}</b><small suppressHydrationWarning>{one === me ? myStatus(me) : statusOf(one as Friend)}</small></span>
            {one === me ? <Mine me={me} onDress={onDress} /> : <Theirs friend={one as Friend} act={act} busy={busy} onOpen={onOpen} />}
          </li>
        ))}
      </ul>
    </section>
  );
}

function myStatus(me: Me): string {
  if (me.done) return me.doneAt ? `in at ${clock(me.doneAt)}` : 'in';
  if (me.pieces > 0) { const left = Math.max(1, me.goal - me.pieces); return `${left} more and you’re in`; }
  return 'not yet';
}
/** What today looks like for a friend, in a few words. */
export function statusOf(friend: Friend): string {
  if (friend.now) return `here now, ${minutesIn(friend.now.since)} min`;
  if (friend.studyRoom) return 'in a study room';
  if (friend.done) return friend.doneAt ? `in at ${clock(friend.doneAt)}` : 'in';
  if (friend.excuse) return `“${friend.excuse}”`;
  return friend.inFrame ? 'not yet' : friend.today;
}

const Mine = ({ me, onDress }: { me: Me; onDress: () => void }) => (me.done
  ? <button type="button" className={page.act} onClick={onDress}>{me.dressed ? 'Change outfit' : 'Make it you'}</button>
  : <Link href="/play" className={page.act} data-strong data-mine>Get in</Link>);

/** The one thing worth doing about a friend right now. */
export function Theirs({ friend, act, busy, onOpen }: { friend: Friend; act: Act; busy: boolean; onOpen: Open }) {
  const { id, name } = friend;
  if (friend.now) return <Link href={`/play?with=${encodeURIComponent(id)}`} className={page.act} data-strong>Join {name}</Link>;
  if (friend.studyRoom) return <Link href={`/studyroom/${friend.studyRoom.id}`} className={page.act} data-strong>Join {name}</Link>;
  if (friend.done) {
    return friend.cheered ? <small className={page.sent}>Flowers sent</small>
      : <button type="button" className={page.act} disabled={busy} onClick={() => act({ action: 'cheer', userId: id })} aria-label={`Cheer for ${name}`}>Cheer</button>;
  }
  return friend.nudged ? <small className={page.sent}>{friend.excuse ? 'Excused' : 'Nudged'}</small>
    : <button type="button" className={page.act} data-yellow onClick={() => onOpen(id, 'nudge')} aria-label={`Nudge ${name}`}>Nudge</button>;
}
