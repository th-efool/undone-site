'use client';

import { useEffect, useMemo, useRef, useState, type RefObject } from 'react';
import { Face } from '@/src/modules/social/shared/face/Face';
import { chatStore, useChats } from '../store';
import { useChatUi } from '../ui';
import { useTell } from '../useTell';
import { useSay } from '../does';
import { loadMessage } from './loadMessage';
import { and, isGroup } from '../words';
import { WriteLine } from '../write/WriteLine';
import { PickedContext, RoomActsContext, type RoomActs } from './acts';
import { Finder } from './Finder';
import { Header } from './Header';
import { Hello } from './Hello';
import { PickBar } from './PickBar';
import { Pins } from './Pins';
import { player } from './player';
import { Talk } from './Talk';
import { TalkBones } from './Bones';
import styles from './Room.module.css';

/** One chat in its place: who it is, what was said, and the line to write in. */
export function Room({ id, insert, dropping }: { id: string; insert: RefObject<((text: string) => void) | null>; dropping: boolean }) {
  const chat = useChats((state) => state.chats[id]);
  const room = useChats((state) => state.rooms[id]);
  const ui = useChatUi();
  const tell = useTell();
  const { reply, menu, show, picked } = ui;
  const say = useRef(useSay());
  const [enteredAt] = useState(() => id);

  useEffect(() => { void chatStore.loadDetails(enteredAt); return player.stop; }, [enteredAt]);

  const acts = useMemo<RoomActs>(() => ({
    jump: (seq) => void chatStore.jumpTo(seq),
    react: (message, emoji, on) => { if (!message.state && !chatStore.get().guest) void tell(chatStore.act({ action: 'react', messageId: message.id, emoji, on })); },
    who: (message) => show({ kind: 'reactions', message }),
    vote: (message, options) => void tell(chatStore.act({ action: 'vote', messageId: message.id, options })),
    view: (message, fileId) => { if (!message.state) show({ kind: 'viewer', chat: chatStore.get().chats[id], message, fileId }); },
    menu: (message, at) => menu({ kind: 'message', at, chat: chatStore.get().chats[id], message }),
    lift: (message, el) => { menu(null); return loadMessage(message, chatStore.get().chats[id], el, { reply, show, say: say.current, tell }); },
    reply: (message) => { if (!message.state && !message.gone && chatStore.get().chats[id]?.canWrite) reply(message); },
    retry: (message) => void chatStore.retry(id, message.clientId!),
    drop: (message) => chatStore.drop(id, message.clientId!),
  }), [id, tell, show, menu, reply]);
  const ids = useMemo(() => picked && new Set(picked.map((one) => one.id)), [picked]);

  // A chat nobody wrote in is not in the list: `loadDetails` brings it.
  if (!chat || !room) return <section className={styles.room}><TalkBones /></section>;
  const waitingForFirst = room.loading && !room.messages.length;
  // "You are friends now" is no conversation yet.
  const silent = !room.messages.some(({ kind }) => kind !== 'SERVICE') && !room.older && chat.kind !== 'GROUP' && chat.kind !== 'COHORT';
  return (
    <RoomActsContext.Provider value={acts}>
      <PickedContext.Provider value={ids}>
        <section className={styles.room} data-place={chat.place} data-picking={picked ? true : undefined} style={{ backgroundImage: `url(/images/chat/${chat.place}.webp)` }} aria-label={`Chat with ${chat.title}`}>
          <Header chat={chat} />
          {ui.searching && <Finder id={id} onClose={() => ui.setSearching(false)} />}
          {!ui.searching && <Pins id={id} />}
          {waitingForFirst ? <TalkBones /> : room.failed ? (
            <div className={styles.failed} role="alert"><p>This chat didn’t load.</p><button type="button" onClick={() => void chatStore.reload(id)}>Try again</button></div>
          ) : silent ? <Hello chat={chat} /> : <Talk id={id} room={room} named={isGroup(chat)} alone={chat.kind === 'SAVED'} unread={chat.unread} />}
          {chat.typing.length > 0 && isGroup(chat) && <p className={styles.typing}><Face person={chat.typing[0]} /><span>{and(chat.typing.map(({ name }) => name))} {chat.typing.length > 1 ? 'are' : 'is'} typing<i /><i /><i /></span></p>}
          {picked ? <PickBar chat={chat} picked={picked} /> : <WriteLine chat={chat} insert={insert} />}
          {dropping && chat.canWrite && <div className={styles.drop} aria-hidden="true"><p>Let go to send it to {chat.kind === 'SAVED' ? 'yourself' : chat.title}</p></div>}
        </section>
      </PickedContext.Provider>
    </RoomActsContext.Provider>
  );
}
