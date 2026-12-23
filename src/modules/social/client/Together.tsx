import type { BodyDoubling, PledgeCard, PledgeSide } from '@/src/modules/social/shared/contracts';
import { Face } from '@/src/modules/social/shared/face/Face';
import type { PersonView } from './sheets/PersonSheet';
import type { Act } from './useSocial';
import styles from './BodyDoubling.module.css';

/** More parts than this are drawn as one bar. */
const PARTS = 7;

/** Goals shared with one friend, my half and theirs next to each other. */
export function Together({ data, act, busy, onOpen }: { data: BodyDoubling; act: Act; busy: boolean; onOpen: (id: string, view?: PersonView) => void }) {
  const { pledges, friends } = data;
  // Somebody to ask who is not in one already.
  const free = friends.find(({ id }) => !pledges.some((card) => card.friend.person.id === id));
  return (
    <section className={styles.card} aria-labelledby="together">
      <h2 id="together">Together</h2>
      {pledges.map((card) => <Goal key={card.id} card={card} act={act} busy={busy} />)}
      {pledges.length === 0 && <p className={styles.hint}>Pick a goal with a friend. You each do your half, and we remind you both.</p>}
      {free && <button type="button" className={styles.soft} onClick={() => onOpen(free.id, 'pledge')}>Set a goal with {free.name}</button>}
    </section>
  );
}

function Goal({ card, act, busy }: { card: PledgeCard; act: Act; busy: boolean }) {
  const { me, friend } = card;
  const answer = (accept: boolean) => act({ action: 'answer-pledge', pledgeId: card.id, accept });
  if (card.status === 'PROPOSED') {
    return (
      <article className={styles.goal}>
        <h3>{card.title}</h3>
        <p className={styles.asking}><Face person={friend.person} />{card.mine ? `Waiting for ${friend.person.name}` : `${friend.person.name} wants to do this with you`}</p>
        <div className={styles.answers}>
          {!card.mine && <button type="button" className={styles.act} data-strong disabled={busy} onClick={() => answer(true)}>Count me in</button>}
          <button type="button" className={styles.act} disabled={busy} onClick={() => answer(false)}>{card.mine ? 'Take it back' : 'Not now'}</button>
        </div>
      </article>
    );
  }
  return (
    <article className={styles.goal}>
      <h3>{card.title}<small>{card.daysLeft === 1 ? 'last day' : `${card.daysLeft} days left`}</small></h3>
      <Half side={me} name="You" />
      <Half side={friend} name={friend.person.name} />
    </article>
  );
}

const Half = ({ side, name }: { side: PledgeSide; name: string }) => (
  <div className={styles.half}>
    <Face person={side.person} />
    <span className={styles.parts} role="img" aria-label={`${name}: ${side.done} of ${side.target}`}>
      {side.target <= PARTS
        ? Array.from({ length: side.target }, (_, index) => <i key={index} data-full={index < side.done || undefined} />)
        : <i style={{ '--fill': side.done / side.target } as React.CSSProperties} />}
    </span>
    <b>{side.done >= side.target ? 'Done' : `${side.done} of ${side.target}`}</b>
  </div>
);
