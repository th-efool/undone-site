'use client';

import { useState } from 'react';
import Link from 'next/link';
import { Check, Search } from 'lucide-react';
import { PaperSheet, paper } from '@/src/client/components/ui/PaperSheet/PaperSheet';
import type { TodayFriend } from '../cards';
import { Creature, moodOf } from '../creature/Creature';
import { MAX_PARTNERS } from '../partners';
import { listOf } from '../stage';
import styles from './Sheets.module.css';

const MANY = 7;
const about = ({ room, away, shared }: TodayFriend) => (room ? `Studying in ${room.title} now` : shared > 1 ? `${shared} days you both did already` : away ? `Away for ${away} days` : 'Your bracelet starts with the first day you both do');

/** Who I would like next to me. Several at once. `asked`: the page brought it up by itself. */
export function PartnerSheet({ friends, taken, asked, onAsk, onClose }: { friends: TodayFriend[]; /** Places in use. */ taken: number; asked?: boolean; onAsk: (chosen: TodayFriend[]) => void; onClose: () => void }) {
  const [chosen, setChosen] = useState<string[]>([]);
  const [query, setQuery] = useState('');
  const free = friends.filter((one) => one.state === 'none' && !one.private);
  const found = free.filter(({ name, username }) => [name, username ?? ''].some((text) => text.toLowerCase().includes(query.trim().toLowerCase())));
  const room = MAX_PARTNERS - taken - chosen.length;
  const picked = free.filter(({ id }) => chosen.includes(id));
  return (
    <PaperSheet title={asked ? 'Who do you want next to you?' : 'Add a partner'} onClose={onClose} footer={free.length > 0 && (
      <>
        {asked && <button type="button" className={paper.plain} onClick={onClose}>Not now</button>}
        <button type="button" className={paper.main} disabled={!picked.length} onClick={() => onAsk(picked)}>{picked.length ? `Ask ${listOf(picked.map(({ name }) => name))}` : 'Ask them'}</button>
      </>
    )}>
      <p className={paper.lead}>Partners see each other’s days, may nudge each other, and make a bracelet together. It starts once they say yes.</p>
      {free.length > MANY && <input className={styles.search} type="search" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Find a friend" aria-label="Find a friend" />}
      {free.length > 0 ? (
        <ul className={styles.list}>
          {found.map((friend) => {
            const on = chosen.includes(friend.id);
            return (
              <li key={friend.id}>
                <button type="button" aria-pressed={on} disabled={!on && room <= 0} onClick={() => setChosen(on ? chosen.filter((id) => id !== friend.id) : [...chosen, friend.id])}>
                  <span className={styles.who}><Creature look={friend.look} mood={on ? 'happy' : moodOf(friend)} /></span>
                  <span className={styles.words}><b>{friend.name}</b><small>{about(friend)}</small></span>
                  <span className={styles.tick}><Check aria-hidden="true" /></span>
                </button>
              </li>
            );
          })}
          {!found.length && <li className={paper.quiet}>No friend by that name.</li>}
        </ul>
      ) : <p className={paper.quiet}>{friends.length ? 'Everybody who can be your partner is with you already.' : 'You have no friends here yet. Find some first.'}</p>}
      {room <= 0 && <p className={paper.quiet} role="status">{MAX_PARTNERS} partners fit. Take somebody off to make room.</p>}
      <div className={styles.links}><Link href="/people" className={paper.plain}><Search aria-hidden="true" />Find more people</Link></div>
    </PaperSheet>
  );
}
