'use client';

import { useEffect, useImperativeHandle, useState } from 'react';
import { Face } from '@/src/modules/social/shared/face/Face';
import type { ChatSearch } from '../../../shared/chat';
import { chatApi } from '../api';
import { fits } from '../does';
import { ChatFace } from '../ChatFace';
import { chatStore, useChats } from '../store';
import { plain } from '../text/format';
import { useChatUi } from '../ui';
import { useOpenPerson } from '../useOpenPerson';
import { isGroup, people as countPeople, rowTime } from '../words';
import styles from './List.module.css';

const FACETS = { all: 'All', people: 'People', groups: 'Groups', links: 'Links', messages: 'Messages' } as const;
type Facet = keyof typeof FACETS;
const HAS_LINK = /https?:\/\/\S+/i;

/** The words with every match marked. */
function Marked({ text, query }: { text: string; query: string }) {
  const at = text.toLowerCase().indexOf(query.toLowerCase());
  if (at < 0) return text;
  // A match far into a long message comes into sight.
  const from = at > 28 ? text.lastIndexOf(' ', at - 14) + 1 : 0;
  return <>{from > 0 && '…'}{text.slice(from, at)}<b>{text.slice(at, at + query.length)}</b>{text.slice(at + query.length)}</>;
}

/** My chats at once, then people and messages when the server answers. The field keeps the focus: `keys` hears its arrows and Enter. */
export function Results({ query, keys, onDone }: { query: string; keys: React.RefObject<((event: React.KeyboardEvent) => void) | null>; onDone: () => void }) {
  const mine = useChats((state) => state.chats);
  const [facet, setFacet] = useState<Facet>('all');
  const [answer, setAnswer] = useState<{ query: string; found: ChatSearch | null } | null>(null);
  const [picked, setPicked] = useState({ query, index: 0 });
  const openPerson = useOpenPerson(useChatUi().show);
  const index = picked.query === query ? picked.index : 0;

  useEffect(() => {
    const asking = new AbortController();
    const timer = setTimeout(() => {
      chatApi.search(query, undefined, asking.signal).then((found) => setAnswer({ query, found })).catch(() => { if (!asking.signal.aborted) setAnswer({ query, found: null }); });
    }, 180);
    return () => { clearTimeout(timer); asking.abort(); };
  }, [query]);

  // While the next answer is on its way the last one stays, so nothing blinks.
  const found = answer?.found;
  const waiting = answer?.query !== query;
  const near = Object.values(mine).filter((chat) => fits(query, chat.title, chat.person?.fullName ?? null, chat.person?.username ?? null));
  const rawChats = [...near, ...(found && !waiting ? found.chats.filter(({ id }) => !near.some((chat) => chat.id === id)) : [])].slice(0, 6);
  const chats = facet === 'all' ? rawChats : facet === 'people' ? rawChats.filter((chat) => !!chat.person) : facet === 'groups' ? rawChats.filter(isGroup) : [];
  const known = new Set(chats.map(({ person }) => person?.id));
  const people = facet === 'all' || facet === 'people' ? (found?.people ?? []).filter(({ id }) => !known.has(id)) : [];
  const rawMessages = found?.messages ?? [];
  const messages = facet === 'all' || facet === 'messages' ? rawMessages : facet === 'links' ? rawMessages.filter((message) => HAS_LINK.test(message.text)) : [];
  const all = [
    ...chats.map((chat) => ({ key: chat.id, go: () => chatStore.open(chat.id) })),
    ...people.map((person) => ({ key: person.id, go: () => openPerson(person.id) })),
    ...messages.map((message) => ({ key: message.id, go: () => chatStore.open(message.chatId, message.seq) })),
  ];

  useImperativeHandle(keys, () => (event) => {
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      const next = Math.max(0, Math.min(all.length - 1, index + (event.key === 'ArrowDown' ? 1 : -1)));
      setPicked({ query, index: next });
      document.getElementById(`found-${all[next]?.key}`)?.scrollIntoView({ block: 'nearest' });
    }
    if (event.key === 'Enter' && all[index]) { event.preventDefault(); all[index].go(); onDone(); }
  });

  const option = (key: string, inside: React.ReactNode) => {
    const place = all.findIndex((one) => one.key === key);
    return (
      <li key={key} id={`found-${key}`} role="option" aria-selected={place === index} className={styles.row} onPointerMove={() => { if (place !== index) setPicked({ query, index: place }); }} onClick={() => { all[place].go(); onDone(); }}>{inside}</li>
    );
  };
  return (
    <div className={styles.scroll}>
      <div className={styles.searchChips} role="group" aria-label="Filter results">
        {(Object.keys(FACETS) as Facet[]).map((one) => (
          <button key={one} type="button" aria-pressed={facet === one} onClick={() => { setFacet(one); setPicked({ query, index: 0 }); }}>{FACETS[one]}</button>
        ))}
      </div>
      <div id="chat-results" role="listbox" aria-label="What was found" aria-busy={waiting} className={styles.results}>
        {chats.length > 0 && <ul role="group" aria-label="Chats">{chats.map((chat) => option(chat.id, <><ChatFace chat={chat} /><span className={styles.words}><b className={styles.name}><Marked text={chat.title} query={query} /></b><small>{chat.person?.username ? `@${chat.person.username}` : chat.kind === 'SAVED' ? 'Only you see these' : countPeople(chat.members)}</small></span></>))}</ul>}
        {people.length > 0 && <ul role="group" aria-labelledby="found-people"><h2 id="found-people">People</h2>{people.map((person) => option(person.id, <><Face person={person} /><span className={styles.words}><b className={styles.name}><Marked text={person.fullName} query={query} /></b>{person.username && <small>@<Marked text={person.username} query={query.replace(/^@/, '')} /></small>}</span></>))}</ul>}
        {messages.length > 0 && <ul role="group" aria-labelledby="found-messages"><h2 id="found-messages">Messages</h2>{messages.map((message) => option(message.id, <><Face person={message.author} /><span className={styles.words}><span className={styles.top}><b>{message.title}</b><time dateTime={message.at}>{rowTime(message.at)}</time></span><small><Marked text={plain(message.text)} query={query} /></small></span></>))}</ul>}
      </div>
      {!waiting && !all.length && <p className={styles.nothing} role="status">{found ? <>Nothing for “{query}”{facet !== 'all' && <> in {FACETS[facet]}</>}</> : 'Search didn’t work. Try again in a moment.'}</p>}
    </div>
  );
}
