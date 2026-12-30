'use client';

import Link from 'next/link';
import { UserPlus } from 'lucide-react';
import type { Today, TodayFriend, TodayPerson } from '../cards';
import { BEADS } from '../bracelet';
import { Bracelet } from '../bracelet/Bracelet';
import { Creature, moodOf, Row } from '../creature/Creature';
import { halfOf } from './BraceletSheet';
import { lift, STAGE } from './lift';
import { inWords } from './who';
import styles from './Around.module.css';

/** Friends who are not on the stage. One can be carried up there; a tap offers the same and more. */
export function Shelf({ friends, onPick, onAsk }: { friends: TodayFriend[]; onPick: (friend: TodayFriend, at: HTMLElement) => void; onAsk: (friend: TodayFriend) => void }) {
  if (!friends.length) return null;
  return (
    <section className={styles.part} aria-labelledby="your-friends">
      <header><h2 id="your-friends">Your friends</h2><Link href="/people"><UserPlus aria-hidden="true" />Find more</Link></header>
      <ul className={styles.shelf} data-few={friends.length <= 2 || undefined}>
        {friends.map((friend) => (
          <li key={friend.id}>
            <button type="button" className={styles.friend} aria-haspopup="menu" onClick={(event) => onPick(friend, event.currentTarget)} onContextMenu={(event) => event.preventDefault()}
              onPointerDown={(event) => { if (!friend.private) lift(event, { goal: (under) => { const el = under.closest<HTMLElement>(STAGE); return el && { el, says: `Ask ${friend.name}`, run: () => onAsk(friend), here: true }; } }); }}>
              <Creature look={friend.look} mood={friend.private ? 'awake' : moodOf(friend)} />
              <b>{friend.name}</b>
              {friend.room ? <small>in {friend.room.title}</small> : friend.lines.length > 0 && <small>away {friend.away} days</small>}
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** What I make with each partner. */
export function Bracelets({ data, onOpen }: { data: Today; onOpen: (person: TodayPerson) => void }) {
  const [me, ...partners] = data.people;
  if (!partners.length) return null;
  const fullest = [...partners].sort((a, b) => b.bracelet!.beads.length - a.bracelet!.beads.length);
  return (
    <section className={styles.part} aria-labelledby="your-bracelets">
      <header><h2 id="your-bracelets">Your bracelets</h2><p>A new bead for every day you both study.</p></header>
      <ul className={styles.bracelets}>
        {fullest.map((person) => {
          const { beads, word } = person.bracelet!;
          return (
            <li key={person.id}>
              <button type="button" onClick={() => onOpen(person)} aria-label={`You and ${person.name}: ${beads.length} of ${BEADS} beads`}>
                <span><Bracelet beads={beads} word={word} mine={me.look.color} theirs={person.look.color} size={112} half={halfOf(me, person)} /><Creature look={person.look} mood={moodOf(person)} /></span>
                <b>{person.name}</b>
                <small><strong>{beads.length}</strong> of {BEADS}</small>
              </button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

/** My groups, and how far each is today. */
export function Groups({ data, onOpen }: { data: Today; onOpen: (chatId: string) => void }) {
  if (!data.groups.length) return null;
  return (
    <section className={styles.part} aria-labelledby="your-groups">
      <header><h2 id="your-groups">Your groups</h2></header>
      <ul className={styles.groups}>
        {data.groups.map((group) => (
          <li key={group.chatId}>
            <button type="button" onClick={() => onOpen(group.chatId)}>
              <Row people={group.people.slice(0, 6).map(({ id, look, in: up }) => ({ id, look, mood: up ? 'awake' : 'sleep' }))} />
              <b>{group.title}</b><small>{inWords(group.in, group.total)}</small>
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}
