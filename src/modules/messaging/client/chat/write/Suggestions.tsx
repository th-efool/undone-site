'use client';

import { Face } from '@/src/modules/social/shared/face/Face';
import type { ChatPerson } from '../../../shared/chat';
import { fits } from '../does';
import { findEmoji } from '../emoji/emoji';
import type { unfinished } from './marks';
import styles from './WriteLine.module.css';

export type Suggestion = { key: string; put: string; person: ChatPerson; name?: undefined } | { key: string; put: string; person?: undefined; name: string };

/** What could stand where I am typing: somebody in this group, or an emoji. */
export function suggest(open: ReturnType<typeof unfinished>, members: ChatPerson[]): Suggestion[] {
  if (!open) return [];
  if (open.sign === ':') return findEmoji(open.word, 6).map(({ emoji, words }) => ({ key: emoji, put: emoji, name: words[0] }));
  return members.filter((person) => person.username && fits(open.word, person.fullName, person.username)).slice(0, 6).map((person) => ({ key: person.id, put: `@${person.username}`, person }));
}

export function Suggestions({ list, index, onPick, onPoint }: { list: Suggestion[]; index: number; onPick: (one: Suggestion) => void; onPoint: (index: number) => void }) {
  return (
    <ul id="write-suggestions" className={styles.suggestions} role="listbox" aria-label="Suggestions">
      {list.map((one, place) => (
        <li key={one.key} id={`write-suggestion-${place}`} role="option" aria-selected={place === index} onPointerMove={() => { if (place !== index) onPoint(place); }} onPointerDown={(event) => { event.preventDefault(); onPick(one); }}>
          {one.person ? <><Face person={one.person} /><b>{one.person.fullName}</b><small>@{one.person.username}</small></> : <><span>{one.put}</span><b>{one.name}</b></>}
        </li>
      ))}
    </ul>
  );
}
