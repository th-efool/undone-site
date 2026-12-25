'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { ArrowLeft, Ellipsis, PanelRight, Search } from 'lucide-react';
import { pageOf } from '@/src/modules/social/shared/people-ui/api';
import { PersonCard } from '@/src/modules/social/shared/people-ui/PersonCard';
import type { ChatRow } from '../../../shared/chat';
import { ChatFace } from '../ChatFace';
import { chatStore, useChats } from '../store';
import { useChatUi } from '../ui';
import { and, isGroup, lastHere, people } from '../words';
import styles from './Header.module.css';

/** What stands under the name: who is typing, else who is here. */
function Status({ chat }: { chat: ChatRow }) {
  const here = useChats((state) => state.details[chat.id]?.members.filter((member) => member.here).length ?? 0);
  // "2 minutes ago" goes on counting.
  const [, tick] = useState(0);
  useEffect(() => { const timer = setInterval(() => tick((now) => now + 1), 60_000); return () => clearInterval(timer); }, []);
  if (chat.typing.length) return <small className={styles.typing}>{isGroup(chat) ? `${and(chat.typing.map(({ name }) => name))} ${chat.typing.length > 1 ? 'are' : 'is'} typing` : 'is typing'}<i /><i /><i /></small>;
  if (chat.kind === 'SAVED') return <small>Only you see these</small>;
  if (isGroup(chat)) return <small>{people(chat.members)}{here > 0 && `, ${here} here now`}</small>;
  const { person } = chat;
  return <small>{person?.blocked ? 'Blocked' : person?.here ? 'here now' : person?.lastHere ? lastHere(person.lastHere) : person?.username ? `@${person.username}` : ' '}</small>;
}

export function Header({ chat }: { chat: ChatRow }) {
  const ui = useChatUi();
  const words = <><ChatFace chat={chat} /><span className={styles.words}><h2>{chat.title}</h2><Status chat={chat} /></span></>;
  return (
    <header className={styles.header}>
      <button type="button" className={styles.back} aria-label="Back to everybody" onClick={() => chatStore.open(null)}><ArrowLeft aria-hidden="true" /></button>
      {chat.person && !chat.person.blocked
        ? <PersonCard person={chat.person}><Link href={pageOf(chat.person)} className={styles.who}>{words}</Link></PersonCard>
        : <button type="button" className={styles.who} aria-expanded={ui.panel} onClick={() => ui.setPanel(!ui.panel)}>{words}</button>}
      <button type="button" aria-label="Search in this chat" title="Search" aria-pressed={ui.searching} onClick={() => ui.setSearching(!ui.searching)}><Search aria-hidden="true" /></button>
      <button type="button" aria-label="About this chat" title="About" aria-pressed={ui.panel} onClick={() => ui.setPanel(!ui.panel)}><PanelRight aria-hidden="true" /></button>
      <button type="button" aria-label="More" title="More" onClick={(event) => ui.menu({ kind: 'header', at: event.currentTarget, chat })}><Ellipsis aria-hidden="true" /></button>
    </header>
  );
}
