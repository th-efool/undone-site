'use client';

import { memo } from 'react';
import { AtSign, BellOff, Check, CheckCheck, Pin } from 'lucide-react';
import { pageOf } from '@/src/modules/social/shared/people-ui/api';
import { SOCIAL_PATH, type ChatRow, type FreshFriend } from '../../../shared/chat';
import { ChatFace } from '../ChatFace';
import { chatStore, useChats } from '../store';
import { useLongPress } from '../useLongPress';
import { useChatUi } from '../ui';
import { useTell } from '../useTell';
import { and, inShort, isGroup, rowTime } from '../words';
import styles from './List.module.css';

function LastWords({ chat, open, me }: { chat: ChatRow; open: boolean; me?: string }) {
  const { last, typing } = chat;
  if (typing.length) return <span className={styles.typing}>{isGroup(chat) ? <><strong>{and(typing.map(({ name }) => name))}: </strong>{typing.length > 1 ? 'are' : 'is'} typing</> : 'is typing'}</span>;
  if (chat.draft && !open) return <span><em>Draft: </em>{inShort({ kind: 'TEXT', text: chat.draft })}</span>;
  if (!last) return <span>{chat.kind === 'SAVED' ? 'Only you see these' : 'Nothing said yet'}</span>;
  const from = isGroup(chat) && last.kind !== 'SERVICE' ? (last.mine ? 'You' : last.author.name) : null;
  return <span>{from && <strong>{from}: </strong>}{inShort(last, me)}</span>;
}

/** One chat. It draws again only when that chat changes. */
export const Row = memo(function Row({ id, stop }: { id: string; stop: boolean }) {
  const chat = useChats((state) => state.chats[id]);
  const open = useChats((state) => state.openId === id);
  const me = useChats((state) => state.me?.id);
  const { menu } = useChatUi();
  const press = useLongPress((at) => menu({ kind: 'chat', at, chat }));
  if (!chat) return null;
  const { last } = chat;
  const muted = !!chat.mutedUntil;
  const count = chat.unread || (chat.markedUnread ? 1 : 0);
  return (
    <li>
      <a
        href={`${SOCIAL_PATH}?chat=${id}`} className={styles.row} data-row={id} tabIndex={stop ? 0 : -1} aria-current={open || undefined} draggable={false} {...press}
        onClick={(event) => { if (event.metaKey || event.ctrlKey || event.shiftKey) return; event.preventDefault(); chatStore.open(id); }}
      >
        <ChatFace chat={chat} />
        <span className={styles.words}>
          <span className={styles.top}>
            <b>{chat.title}</b>
            {muted && <BellOff aria-label="Muted" />}
            {last && <time dateTime={last.at}>{last.mine && last.kind !== 'SERVICE' && chat.kind !== 'SAVED' && (last.read ? <CheckCheck aria-label="Read" /> : <Check aria-label="Sent" />)}{rowTime(last.at)}</time>}
          </span>
          <span className={styles.under}>
            <LastWords chat={chat} open={open} me={me} />
            {chat.pinned && <Pin aria-label="Pinned" />}
            {chat.mentioned && <mark aria-label="Somebody mentioned you"><AtSign aria-hidden="true" /></mark>}
            {count > 0 && <mark data-quiet={muted || undefined} aria-label={chat.unread ? `${chat.unread} unread` : 'Marked as unread'}>{chat.unread ? (chat.unread > 999 ? '999+' : chat.unread) : ''}</mark>}
          </span>
        </span>
      </a>
    </li>
  );
});

/** A friend I never wrote to. The shared guest account cannot write, so there it leads to their page. */
export function FreshRow({ friend: { person, since }, stop }: { friend: FreshFriend; stop: boolean }) {
  const tell = useTell();
  const guest = useChats((state) => state.guest);
  return (
    <li>
      <a href={guest ? pageOf(person) : `${SOCIAL_PATH}?to=${person.id}`} className={styles.row} data-row={person.id} data-new={!guest || undefined} tabIndex={stop ? 0 : -1} draggable={false} onClick={(event) => { if (guest || event.metaKey || event.ctrlKey || event.shiftKey) return; event.preventDefault(); void tell(chatStore.openWith({ userId: person.id })); }}>
        <ChatFace chat={{ id: person.id, kind: 'DIRECT', image: null, faces: [], person: { ...person, friend: true, blocked: false } }} />
        <span className={styles.words}>
          <span className={styles.top}><b>{person.fullName}</b><time dateTime={since}>{rowTime(since)}</time></span>
          <span className={styles.under}><span>{guest ? `@${person.username}` : 'You’re friends now. Say hi first'}</span></span>
        </span>
      </a>
    </li>
  );
}
