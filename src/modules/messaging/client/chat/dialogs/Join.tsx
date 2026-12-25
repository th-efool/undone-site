'use client';

import { useEffect, useState } from 'react';
import { Face } from '@/src/modules/social/shared/face/Face';
import type { GroupPreview } from '../../../shared/chat';
import { chatApi } from '../api';
import { ChatFace } from '../ChatFace';
import { names, why } from '../does';
import { chatStore, useChats } from '../store';
import { people } from '../words';
import { Popup, useTask } from './parts';
import parts from './parts.module.css';
import styles from './popups.module.css';

const SAYS: Record<GroupPreview['state'], { main?: string; line?: string }> = {
  open: { main: 'Join' },
  approval: { main: 'Ask to join', line: 'An admin lets you in.' },
  member: { main: 'Open the chat', line: 'This link leads to a group you know.' },
  asked: { line: 'An admin still has to let you in.' },
  full: { line: 'There’s no room left.' },
  over: { line: 'This link doesn’t work any more. Ask for a new one.' },
};

/** What a link leads to, before going in. */
export function Join({ code, onClose }: { code: string; onClose: () => void }) {
  const task = useTask();
  const guest = useChats((state) => state.guest);
  const [group, setGroup] = useState<GroupPreview | string | null>(null);
  useEffect(() => {
    let here = true;
    chatApi.preview(code).then((preview) => here && setGroup(preview), (error) => here && setGroup(why(error)));
    return () => { here = false; };
  }, [code]);

  if (!group) return <Popup title="One moment…" small onClose={onClose}><div className={styles.preview} data-waiting><i /><i /></div></Popup>;
  if (typeof group === 'string') return <Popup title="That link leads nowhere" small cancel="All right" focusMain onClose={onClose}><p>{group}</p></Popup>;
  const { state, title, faces, friends, chatId } = group;
  const says = guest && state !== 'over' ? { line: 'This is the account everybody shares. Come back with your own to join.' } : SAYS[state];
  const go = async () => {
    if (state === 'member') { chatStore.open(chatId); onClose(); return; }
    const answer = await chatStore.join(code);
    if (answer.chat) onClose(); else setGroup({ ...group, state: answer.state });
  };
  return (
    <Popup title={state === 'over' ? 'This link is over' : state === 'full' ? `${title} is full` : state === 'asked' ? `You asked to join ${title}` : state === 'member' ? `You’re in ${title}` : `Come in to ${title}?`} small main={says.main} cancel={says.main ? 'Not now' : 'All right'} focusMain task={task} onMain={go} onClose={onClose}>
      {state !== 'over' && (
        <div className={styles.preview}>
          <ChatFace chat={{ id: code, kind: 'GROUP', person: null, image: group.image, faces }} />
          <p><b>{people(group.members)}</b></p>
          {group.about && <p>{group.about}</p>}
          {friends.length > 0 && <p className={styles.common}><span>{friends.slice(0, 3).map((person) => <Face key={person.id} person={person} />)}</span>{names(friends)} {friends.length === 1 ? 'is' : 'are'} in it</p>}
        </div>
      )}
      {says.line && <p className={state === 'over' ? undefined : parts.centre} role="status">{says.line}</p>}
    </Popup>
  );
}
