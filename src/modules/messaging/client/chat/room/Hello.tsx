'use client';

import { useQuery } from '@tanstack/react-query';
import { pictureOf } from '@/src/modules/social/shared/look';
import { cardQuery } from '@/src/modules/social/shared/people-ui/api';
import type { ChatPerson, ChatRow } from '../../../shared/chat';
import { chatStore, useChats } from '../store';
import styles from './Hello.module.css';

/** Somebody as they stand in the group photo today. */
function Standing({ person, turned }: { person: ChatPerson; turned?: boolean }) {
  const { data } = useQuery(cardQuery(person.id));
  // eslint-disable-next-line @next/next/no-img-element -- a small drawing of the site's own
  return data ? <img src={pictureOf(data.look)} alt="" data-turned={turned || undefined} draggable={false} /> : <span />;
}

/** A chat in which nobody has said anything: who is in it stands in the place, and somebody has to begin. */
export function Hello({ chat }: { chat: ChatRow }) {
  const me = useChats((state) => state.me);
  const { person } = chat;
  const openers = !chat.canWrite || chat.kind === 'SAVED' ? [] : person ? [`Hey ${person.name} 👋`, 'So, who are you?', 'Bet I’m done before you today'] : ['Hey everybody 👋', 'Who’s still up?', 'Bet I’m done before all of you'];
  const standing = person ? [person, ...(me ? [me] : [])] : chat.kind === 'SAVED' ? (me ? [me] : []) : chat.faces.slice(0, 3);
  return (
    <section className={styles.hello}>
      <h2>{chat.kind === 'SAVED' ? <>Notes to <em>yourself</em></> : !person ? <>{chat.title}, <em>so far</em></> : person.friend ? <>You and <em>{person.name}</em> are friends</> : <>Say hi to <em>{person.name}</em></>}</h2>
      <p>{chat.kind === 'SAVED' ? 'Links, thoughts, that one photo. Nobody else sees them.' : person && !person.friend ? 'One message, and then it’s up to them.' : 'Nobody has said anything yet. Somebody has to.'}</p>
      {openers.length > 0 && <div className={styles.openers}>{openers.map((text) => <button key={text} type="button" onClick={() => void chatStore.send(chat.id, { text })}>{text}</button>)}</div>}
      <div className={styles.people} aria-hidden="true">{standing.map((one, index) => <Standing key={one.id} person={one} turned={index % 2 === 1} />)}</div>
    </section>
  );
}
