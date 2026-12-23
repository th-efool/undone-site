import Link from 'next/link';
import { Flame } from 'lucide-react';
import type { Friend, Me } from '@/src/modules/social/shared/contracts';
import { Face } from '@/src/modules/social/shared/face/Face';
import { PushOffer } from './PushOffer';
import type { PersonView } from './sheets/PersonSheet';
import type { Act } from './useSocial';
import styles from './BodyDoubling.module.css';

const Days = ({ days }: { days: number }) => (days > 1 ? <span className={styles.days} aria-label={`${days} days in a row`}><Flame aria-hidden="true" />{days}</span> : null);

/** One line for everybody: what they did, and the one thing to do about it. */
export function Today({ me, friends, act, busy, onOpen, onMe }: { me: Me; friends: Friend[]; act: Act; busy: boolean; onOpen: (id: string, view?: PersonView) => void; onMe: () => void }) {
  const left = Math.max(1, me.goal - me.pieces);
  const mine = me.lost ? `${me.lost.streak} days, waiting for you`
    : me.done ? 'Done for today' : me.pieces > 0 ? `${left} more to go` : 'Nothing yet today';
  return (
    <section className={styles.card} aria-labelledby="today">
      <h2 id="today">Today</h2>
      <ul className={styles.rows}>
        <li>
          <button type="button" className={styles.person} onClick={onMe}><Face person={me} /><span><b>You<Days days={me.streak} /></b><small>{mine}</small></span></button>
          {me.lost ? <button type="button" className={styles.act} data-strong onClick={onMe}>Get it back</button> : <Link href="/play" className={styles.act} data-strong={!me.done || undefined}>{me.done ? 'One more' : 'Start'}</Link>}
        </li>
        {friends.map((friend) => (
          <li key={friend.id}>
            <button type="button" className={styles.person} onClick={() => onOpen(friend.id)}><Face person={friend} /><span><b>{friend.name}<Days days={friend.streak} /></b><small>{friend.today}</small></span></button>
            {(friend.done ? friend.cheered : friend.nudged) ? <small className={styles.sent}>{friend.done ? 'Cheered' : 'Nudged'}</small>
              : friend.done ? <button type="button" className={styles.act} disabled={busy} onClick={() => act({ action: 'cheer', userId: friend.id })} aria-label={`Cheer for ${friend.name}`}>Cheer</button>
                : friend.now ? <small className={styles.sent}>Here now</small>
                  : <button type="button" className={styles.act} onClick={() => onOpen(friend.id, 'nudge')} aria-label={`Nudge ${friend.name}`}>Nudge</button>}
          </li>
        ))}
      </ul>
      {!me.guest && <PushOffer />}
    </section>
  );
}
