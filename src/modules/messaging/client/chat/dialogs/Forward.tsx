'use client';

import { useMemo, useState } from 'react';
import { CHAT_LIMITS, type ChatMessage, type ChatRow } from '../../../shared/chat';
import { chatApi } from '../api';
import { ChatFace } from '../ChatFace';
import { fits, names, useSay } from '../does';
import { byTime, chatStore, useChats } from '../store';
import { useChatUi } from '../ui';
import { messageInShort, people } from '../words';
import { Lines, Nobody, Popup, Row, Search, useRowKeys, useTask } from './parts';
import parts from './parts.module.css';
import styles from './popups.module.css';

/** Where it can go: a chat, or a friend (or my notes) without one yet. */
interface Goal { key: string; name: string; line: string | null; face: Pick<ChatRow, 'id' | 'kind' | 'person' | 'image' | 'faces'>; open?: { userId: string } | { saved: true } }

function useGoals(): Goal[] {
  const chats = useChats((state) => state.chats);
  const fresh = useChats((state) => state.fresh);
  return useMemo(() => {
    const known = Object.values(chats).filter(({ canWrite, waiting }) => canWrite && !waiting).sort(byTime);
    const notes = known.find(({ kind }) => kind === 'SAVED');
    const goal = (chat: ChatRow): Goal => ({ key: chat.id, name: chat.title, line: chat.person ? chat.person.username && `@${chat.person.username}` : chat.kind === 'SAVED' ? 'A chat with yourself' : people(chat.members), face: chat });
    return [
      notes ? goal(notes) : { key: 'saved', name: 'My notes', line: 'A chat with yourself', face: { id: 'saved', kind: 'SAVED', person: null, image: null, faces: [] }, open: { saved: true } },
      ...known.filter((chat) => chat !== notes).map(goal),
      ...fresh.map(({ person }): Goal => ({ key: person.id, name: person.fullName, line: person.username && `@${person.username}`, face: { id: person.id, kind: 'DIRECT', person: { ...person, friend: true, blocked: false }, image: null, faces: [] }, open: { userId: person.id } })),
    ];
  }, [chats, fresh]);
}

const MOST = 10;
export function Forward({ messages, onClose }: { messages: ChatMessage[]; onClose: () => void }) {
  const ui = useChatUi();
  const say = useSay();
  const task = useTask();
  const goals = useGoals();
  const [clientId] = useState(() => crypto.randomUUID());
  const [query, setQuery] = useState('');
  const keys = useRowKeys(query);
  const [picked, setPicked] = useState<string[]>([]);
  const [text, setText] = useState('');
  const shown = goals.filter(({ name, line }) => fits(query, name, line));
  const chosen = picked.flatMap((key) => goals.find((goal) => goal.key === key) ?? []);
  const toggle = (key: string) => setPicked(picked.includes(key) ? picked.filter((one) => one !== key) : [...picked, key]);
  const send = async () => {
    const chatIds = await Promise.all(chosen.map(({ key, open }) => (open ? chatApi.open(open).then(({ chat }) => chat.id) : key)));
    await chatStore.act({ action: 'forward', messageIds: messages.map(({ id }) => id), chatIds, text: text.trim() || undefined, clientId });
    ui.pick(null);
    onClose();
    say(`Sent to ${names(chosen)}.`, chatIds.length === 1 && chatIds[0] !== chatStore.get().openId ? { label: 'Open', onPick: () => chatStore.open(chatIds[0]) } : undefined);
  };
  const [first] = messages;
  return (
    <Popup title="Send it on to" main={chosen.length > 1 ? `Send to ${chosen.length}` : 'Send'} ready={chosen.length > 0} task={task} note={chosen.length ? names(chosen) : undefined} keep={!!text} onMain={send} onClose={onClose}>
      <blockquote className={styles.quote}>
        <b>{messages.length === 1 ? first.author.name : `${messages.length} messages`}</b>
        <span>{messages.length === 1 ? messageInShort(first) : `from ${names([...new Map(messages.map(({ author }) => [author.id, author])).values()])}`}</span>
      </blockquote>
      <div className={parts.picker} onKeyDown={keys}>
        <Search value={query} onChange={setQuery} placeholder="Find a chat" />
        <ul className={parts.list}>
          {shown.map(({ key, name, line, face }) => <Row key={key} face={<ChatFace chat={face} />} name={name} line={line} picked={picked.includes(key)} disabled={!picked.includes(key) && picked.length >= MOST} onClick={() => toggle(key)} />)}
          {!shown.length && <li><Nobody asked={query.trim()} looking={false} failed={false} empty="No chats yet." /></li>}
        </ul>
      </div>
      {chosen.length > 0 && <Lines aria-label="Add a line" placeholder="Add a line (optional)" value={text} maxLength={CHAT_LIMITS.text} onChange={(event) => setText(event.target.value)} />}
    </Popup>
  );
}
