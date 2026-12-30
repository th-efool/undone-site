'use client';

import { useState } from 'react';
import { Check } from 'lucide-react';
import { PaperSheet, paper } from '@/src/client/components/ui/PaperSheet/PaperSheet';
import type { TodayFriend, TodayPerson } from '../cards';
import { Creature } from '../creature/Creature';
import { listOf } from '../stage';
import { linesFor } from './who';
import styles from './Sheets.module.css';

type Friend = Pick<TodayPerson | TodayFriend, 'id' | 'name' | 'look' | 'away' | 'lines'>;

/** Friends who have not been here for days, and a few kind words for them. One hello, no pressure. */
export function HelloSheet({ friends, onSend, onClose }: { friends: Friend[]; onSend: (to: { id: string; line: string }[]) => void; onClose: () => void }) {
  const [out, setOut] = useState<string[]>([]);
  const [turn, setTurn] = useState(0);
  const to = friends.filter(({ id }) => !out.includes(id));
  const lines = linesFor(to);
  const line = lines.length ? lines[turn % lines.length] : null;
  const [first] = friends;
  return (
    <PaperSheet title={friends.length === 1 ? `${first.name} hasn’t been here for ${first.away} days` : 'You’re missing a few friends'} onClose={onClose} footer={(
      <>
        <button type="button" className={paper.plain} onClick={onClose}>Not now</button>
        <button type="button" className={paper.main} disabled={!to.length} onClick={() => onSend(to.map((one) => ({ id: one.id, line: line ?? one.lines[0] })))}>{to.length ? `Say hello to ${listOf(to.map(({ name }) => name))}` : 'Say hello'}</button>
      </>
    )}>
      <p className={paper.lead}>A few words from a friend bring people back like nothing we could send.</p>
      {friends.length === 1 ? <div className={styles.make}><Creature look={first.look} mood="sleep" /></div> : (
        <ul className={styles.list}>
          {friends.map((friend) => {
            const on = !out.includes(friend.id);
            return (
              <li key={friend.id}>
                <button type="button" aria-pressed={on} onClick={() => setOut(on ? [...out, friend.id] : out.filter((id) => id !== friend.id))}>
                  <span className={styles.who}><Creature look={friend.look} mood={on ? 'peek' : 'sleep'} /></span>
                  <span className={styles.words}><b>{friend.name}</b><small>Away for {friend.away} days</small></span>
                  <span className={styles.tick}><Check aria-hidden="true" /></span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
      {line && <blockquote className={styles.quote}>{line}</blockquote>}
      {lines.length > 1 && <div className={styles.links}><button type="button" className={paper.plain} onClick={() => setTurn(turn + 1)}>Another line</button></div>}
    </PaperSheet>
  );
}
