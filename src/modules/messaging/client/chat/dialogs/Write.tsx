'use client';

import { useState } from 'react';
import { Bookmark, UsersRound } from 'lucide-react';
import { Face } from '@/src/modules/social/shared/face/Face';
import { chatStore, useChats } from '../store';
import { useChatUi } from '../ui';
import { Nobody, Popup, Row, Search, usePeople, useRowKeys, useTask } from './parts';
import styles from './parts.module.css';
import own from './popups.module.css';

/** Somebody to write to. Friends are there before a letter is typed. */
export function Write({ onClose }: { onClose: () => void }) {
  const ui = useChatUi();
  const task = useTask();
  const [query, setQuery] = useState('');
  const { people, ...state } = usePeople(query);
  const keys = useRowKeys(query, state.looking);
  const guest = useChats(({ guest: shared }) => shared);
  const open = (who: Parameters<typeof chatStore.openWith>[0]) => void task.run(async () => { await chatStore.openWith(who); onClose(); });
  if (guest) return <Popup title="Write to somebody" small cancel="All right" onClose={onClose}><p>This is the account everybody shares. With your own you can write to people.</p></Popup>;
  return (
    <Popup title="Write to somebody" task={task} onClose={onClose}>
      <div className={styles.picker} onKeyDown={keys}>
        <Search value={query} onChange={setQuery} placeholder="Name or username" />
        <ul className={styles.list} data-free aria-busy={state.looking || task.busy || undefined}>
          {!state.asked && <Row face={<span className={own.round}><UsersRound aria-hidden="true" /></span>} name="New group" line="A place for a few of you" onClick={() => ui.show({ kind: 'new-group' })} />}
          {!state.asked && <Row face={<span className={own.round} data-butter><Bookmark aria-hidden="true" /></span>} name="My notes" line="A chat with yourself" onClick={() => open({ saved: true })} />}
          {!state.asked && people.length > 0 && <li><h3 className={own.head}>Friends</h3></li>}
          {people.map((person) => <Row key={person.id} face={<Face person={person} />} name={person.fullName} line={person.username && `@${person.username}`} onClick={() => open({ userId: person.id })} />)}
          {!people.length && <li><Nobody {...state} empty="Your friends show up here. Type a name to find anybody else." /></li>}
        </ul>
      </div>
    </Popup>
  );
}
