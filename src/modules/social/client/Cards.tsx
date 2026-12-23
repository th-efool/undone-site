import Link from 'next/link';
import { X } from 'lucide-react';
import type { BodyDoubling, Claim, Friend, Left, Note, PledgeCard, PledgeSide } from '@/src/modules/social/shared/contracts';
import { Face } from '@/src/modules/social/shared/face/Face';
import { Figure } from './photo/Picture';
import type { PersonView } from './stage/PersonStage';
import type { Act } from './useSocial';
import styles from './Cards.module.css';

/** What the page can put on the stage. */
export type Show =
  | { kind: 'friend'; id: string; view?: PersonView }
  | { kind: 'treat'; id: string; pledgeId: string }
  | { kind: 'nudged'; id: string; line: string }
  | { kind: 'opened'; id: string; leftId: string };

const ENOUGH = 3;
const DOTS = 7;

/** Everything between me and my friends today, one card each. When little is going on it suggests something to start. */
export function Cards({ data, act, busy, onShow, onMe }: { data: BodyDoubling; act: Act; busy: boolean; onShow: (show: Show) => void; onMe: () => void }) {
  const { me, friends } = data;
  const friendOf = (id?: string) => friends.find((friend) => friend.id === id);
  const nudges = me.done ? [] : data.notes.filter((note) => note.type === 'nudge' && friendOf(note.person?.id));
  const notes = data.notes.filter((note) => !nudges.includes(note));
  const asking = data.requests.filter(({ incoming }) => incoming);
  const props = { act, busy, onShow };

  const cards = [
    ...(me.lost ? [
      <article key="lost" className={styles.card} data-tone="yellow">
        <p>You missed a day</p>
        <h2>Your {me.lost.streak} days are waiting</h2>
        <footer><button type="button" className={styles.go} onClick={onMe}>Get them back</button></footer>
      </article>] : []),
    ...data.treats.flatMap(({ pledgeId, person }) => {
      const friend = friendOf(person.id);
      return friend ? [
        <article key={pledgeId} className={styles.card} data-tone="yellow">
          <p>You both kept it</p>
          <h2>Pick what {friend.name} wears</h2>
          <footer><button type="button" className={styles.go} onClick={() => onShow({ kind: 'treat', id: friend.id, pledgeId })}>Dress {friend.name}</button></footer>
          <Peek friend={friend} />
        </article>] : [];
    }),
    ...nudges.map((note) => {
      const friend = friendOf(note.person!.id)!;
      return (
        <article key={note.id} className={styles.card} data-tone="pink">
          <p>{note.title}</p>
          <h2 data-long={note.body.length > 48 || undefined}>“{note.body}”</h2>
          <footer><button type="button" className={styles.go} onClick={() => onShow({ kind: 'nudged', id: friend.id, line: note.body })}>Answer {friend.name}</button></footer>
          <Peek friend={friend} />
        </article>
      );
    }),
    ...data.left.map((left) => <LeftCard key={left.id} left={left} friend={friendOf(left.person.id)!} {...props} />),
    ...data.claims.map((claim) => <ClaimCard key={claim.id} claim={claim} friend={friendOf(claim.person.id)!} {...props} />),
    ...data.pledges.map((card) => <PromiseCard key={card.id} card={card} act={act} busy={busy} />),
    ...(asking.length || notes.length ? [<News key="news" asking={asking} notes={notes} act={act} busy={busy} />] : []),
  ];
  return (
    <section className={styles.cards} aria-label="Between you and your friends">
      {cards}
      {ideas(data, onShow).slice(0, Math.max(0, ENOUGH - cards.length))}
    </section>
  );
}

/** Things to start, for days when nobody else has. */
function ideas({ me, friends, pledges }: BodyDoubling, onShow: (show: Show) => void) {
  const inside = friends.filter((friend) => friend.inFrame);
  const leave = me.done ? inside.find((friend) => !friend.left && !friend.done) ?? inside.find((friend) => !friend.left) : undefined;
  const teasable = inside.filter((friend) => !friend.teased);
  const tease = teasable.find((friend) => friend !== leave) ?? teasable[0];
  const free = inside.filter((friend) => !pledges.some((card) => card.friend.person.id === friend.id));
  const promise = free.find((friend) => friend !== leave && friend !== tease) ?? free[0];
  const card = (friend: Friend | undefined, view: PersonView, tone: string, kicker: string, title: string, button: string) => (friend ? [
    <article key={view} className={styles.card} data-tone={tone}>
      <p>{kicker}</p>
      <h2>{title}</h2>
      <footer><button type="button" className={styles.go} onClick={() => onShow({ kind: 'friend', id: friend.id, view })}>{button}</button></footer>
      <Peek friend={friend} />
    </article>] : []);
  return [
    ...card(leave, 'leave', 'yellow', 'It opens when they’re in', `Leave something for ${leave?.name}`, 'Pick something'),
    ...card(tease, 'tease', 'blue', 'True or nonsense?', `See if ${tease?.name} falls for it`, 'Pick one'),
    ...card(promise, 'pledge', 'white', 'Keep it, and you dress each other', `Promise ${promise?.name} something`, 'Make a promise'),
  ];
}

/** The friend a card is about, looking in from the side. */
const Peek = ({ friend }: { friend: Friend }) => <span className={styles.peek} aria-hidden="true"><Figure look={{ ...friend.look, company: null }} pencil={!friend.done} /></span>;

type Props = { friend: Friend; act: Act; busy: boolean; onShow: (show: Show) => void };

function LeftCard({ left, friend, act, busy, onShow }: Props & { left: Left }) {
  const show = () => onShow({ kind: 'opened', id: friend.id, leftId: left.id });
  return (
    <article className={styles.card} data-tone="yellow">
      <p>{left.opened ? 'You opened it' : left.ready ? 'You’re in, so this opens' : 'It opens when you’re in'}</p>
      <h2>{friend.name} left you something</h2>
      <footer>
        {left.opened ? <button type="button" className={styles.go} onClick={show}>Look again</button>
          : left.ready ? <button type="button" className={styles.go} disabled={busy} onClick={async () => { if (await act({ action: 'open', parcelId: left.id })) show(); }}>Open it</button>
            : <Link href="/play" className={styles.go}>Get in the photo</Link>}
      </footer>
      <Peek friend={friend} />
    </article>
  );
}

function ClaimCard({ claim, friend, act, busy }: Props & { claim: Claim }) {
  const { result } = claim;
  const guess = (truth: boolean) => act({ action: 'guess', parcelId: claim.id, truth });
  return (
    <article className={styles.card} data-tone="blue">
      <p>{friend.name} says</p>
      <h2 data-long={claim.text.length > 48 || undefined}>{claim.text}</h2>
      {result ? <div className={styles.result} role="status"><b>{result.right ? 'You got it.' : `${friend.name} got you.`} It’s {result.truth ? 'true' : 'nonsense'}.</b> {result.why}</div>
        : <footer><button type="button" className={styles.go} disabled={busy} onClick={() => guess(true)}>True</button><button type="button" className={styles.go} disabled={busy} onClick={() => guess(false)}>Nonsense</button></footer>}
      <Peek friend={friend} />
    </article>
  );
}

function PromiseCard({ card, act, busy }: { card: PledgeCard; act: Act; busy: boolean }) {
  const { me, friend } = card;
  const answer = (accept: boolean) => act({ action: 'answer-pledge', pledgeId: card.id, accept });
  if (card.status === 'PROPOSED') {
    return (
      <article className={styles.card} data-tone="white">
        <p>{card.mine ? `Waiting for ${friend.person.name}` : `${friend.person.name} wants to promise you`}</p>
        <h2 data-long={card.title.length > 48 || undefined}>{card.title}</h2>
        <footer>
          {!card.mine && <button type="button" className={styles.go} disabled={busy} onClick={() => answer(true)}>Count me in</button>}
          <button type="button" className={styles.soft} disabled={busy} onClick={() => answer(false)}>{card.mine ? 'Take it back' : 'Not now'}</button>
        </footer>
      </article>
    );
  }
  return (
    <article className={styles.card} data-tone="white">
      <p>You and {friend.person.name}, {card.daysLeft === 1 ? 'last day' : `${card.daysLeft} days left`}</p>
      <h2 data-long={card.title.length > 48 || undefined}>{card.title}</h2>
      <footer className={styles.halves}><Half side={me} name="You" /><Half side={friend} name={friend.person.name} /></footer>
    </article>
  );
}
const Half = ({ side, name }: { side: PledgeSide; name: string }) => (
  <div>
    <b>{name}</b>
    <span role="img" aria-label={`${side.done} of ${side.target}`}>
      {side.target <= DOTS ? Array.from({ length: side.target }, (_, index) => <i key={index} data-full={index < side.done || undefined} />)
        : <i data-bar style={{ '--fill': side.done / side.target } as React.CSSProperties} />}
    </span>
  </div>
);

/** What waits for an answer, and what friends did about me. */
function News({ asking, notes, act, busy }: { asking: BodyDoubling['requests']; notes: Note[]; act: Act; busy: boolean }) {
  return (
    <article className={styles.card} data-tone="white" data-news>
      {asking.map(({ id, person, guest }) => (
        <div key={id}>
          <Face person={person} />
          <p><b>{person.name} wants to be friends</b>{guest && 'Many people share the guest account. All of them would see your days.'}</p>
          <button type="button" className={styles.go} disabled={busy} onClick={() => act({ action: 'answer', friendshipId: id, accept: true })}>Yes</button>
          <button type="button" className={styles.soft} disabled={busy} onClick={() => act({ action: 'answer', friendshipId: id, accept: false })}>Not now</button>
        </div>
      ))}
      {notes.map((note) => (
        <div key={note.id}>
          {note.person && <Face person={note.person} />}
          <p><b>{note.title}</b>{note.body}</p>
          {note.href && <Link className={styles.go} href={note.href}>Have a look</Link>}
        </div>
      ))}
      {notes.length > 0 && <button type="button" className={styles.clear} disabled={busy} onClick={() => act({ action: 'read' })}><X aria-hidden="true" />Clear</button>}
    </article>
  );
}
