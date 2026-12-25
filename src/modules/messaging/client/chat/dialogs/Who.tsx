'use client';

import { useEffect, useState } from 'react';
import { Face } from '@/src/modules/social/shared/face/Face';
import type { ChatMessage, ChatPerson, ChatRow } from '../../../shared/chat';
import { chatApi } from '../api';
import { capital, moment, why } from '../does';
import { Choices, Popup, Row } from './parts';
import parts from './parts.module.css';

/** Who read a message of mine, and when. */
export function Seen({ chat, message, onClose }: { chat: ChatRow; message: ChatMessage; onClose: () => void }) {
  const [seen, setSeen] = useState<{ person: ChatPerson; at: string | null }[] | string | null>(null);
  useEffect(() => {
    let here = true;
    chatApi.seen(chat.id, message.id).then(({ people }) => here && setSeen(people), (error) => here && setSeen(why(error)));
    return () => { here = false; };
  }, [chat.id, message.id]);
  const list = Array.isArray(seen) ? seen : null;
  return (
    <Popup title={list?.length ? `Seen by ${list.length}` : 'Seen by'} small onClose={onClose}>
      {list?.length ? <ul className={parts.list} data-free>{list.map(({ person, at }) => <Row key={person.id} face={<Face person={person} />} name={person.fullName} line={at && capital(moment(at))} />)}</ul>
        : <p className={parts.nobody} role="status">{typeof seen === 'string' ? seen : seen ? 'Nobody yet. Give it a minute.' : 'One moment…'}</p>}
    </Popup>
  );
}

/** Who put what under a message. */
export function Reactions({ message, onClose }: { message: ChatMessage; onClose: () => void }) {
  const [emoji, setEmoji] = useState('all');
  const all = message.reactions;
  const total = all.reduce((sum, { count }) => sum + count, 0);
  const shown = all.filter((one) => emoji === 'all' || one.emoji === emoji);
  const more = shown.reduce((sum, { count, who }) => sum + count - who.length, 0);
  return (
    <Popup title={total === 1 ? 'One reaction' : `${total} reactions`} small onClose={onClose}>
      {all.length > 1 && <Choices label="Which" options={[{ value: 'all', label: 'All' }, ...all.slice(0, 5).map((one) => ({ value: one.emoji, label: `${one.emoji} ${one.count}` }))]} value={emoji} onChange={setEmoji} />}
      <ul className={parts.list} data-free>
        {shown.flatMap((one) => one.who.map((person) => <Row key={`${one.emoji} ${person.id}`} face={<Face person={person} />} name={person.fullName}><span className={parts.emoji}>{one.emoji}</span></Row>))}
        {more > 0 && <li><p className={parts.more}>and {more} more</p></li>}
      </ul>
    </Popup>
  );
}
