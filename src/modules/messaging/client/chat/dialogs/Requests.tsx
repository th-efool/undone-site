'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useQueryClient } from '@tanstack/react-query';
import { paper } from '@/src/client/components/ui/PaperSheet/PaperSheet';
import { ago } from '@/src/modules/social/shared/ago';
import { Face } from '@/src/modules/social/shared/face/Face';
import { pageOf } from '@/src/modules/social/shared/people-ui/api';
import type { ChatRequest, RequestAnswer } from '../../../shared/chat';
import { some, useSay } from '../does';
import { chatStore, useChats } from '../store';
import { Popup, useTask } from './parts';
import parts from './parts.module.css';
import styles from './popups.module.css';

const ASKS: Record<ChatRequest['kind'], { line: (text: string) => string; yes: string; no: string }> = {
  CHAT: { line: () => 'wants to talk to you', yes: 'Accept', no: 'Delete' },
  GROUP: { line: (text) => `wants you in ${text}`, yes: 'Join', no: 'No, thanks' },
  JOIN: { line: (text) => `wants to come in to ${text}`, yes: 'Let in', no: 'Not this time' },
  OWNER: { line: (text) => `asks you to run ${text}`, yes: 'Yes, I will', no: 'No, thanks' },
};
const keyOf = ({ kind, id, person }: ChatRequest) => `${kind} ${id} ${person.id}`;

/** Everybody who waits for a word from me. Nobody hears of a no. */
export function Requests({ onClose }: { onClose: () => void }) {
  const requests = useChats((state) => state.requests);
  const [blocking, setBlocking] = useState<string | null>(null);
  const task = useTask();
  const client = useQueryClient();
  const say = useSay();
  const answer = (request: ChatRequest, how: RequestAnswer['answer']) => void task.run(async () => {
    const { chat, waits } = await chatStore.answer(request, how);
    void client.invalidateQueries({ queryKey: ['social-pulse'] });
    if (waits) say(`We asked. The people who run ${request.text} let you in.`, undefined, 'info');
    setBlocking(null);
    if (how === 'accept' && chat && request.kind !== 'JOIN') { chatStore.open(chat.id); onClose(); } else if (!chatStore.get().requests.length) onClose();
  });
  return (
    <Popup title={requests.length === 1 ? 'Somebody is waiting' : requests.length ? `${requests.length} are waiting` : 'Nobody is waiting'} task={task} onClose={onClose}>
      {!requests.length && <p className={parts.nobody}>People who want to talk to you show up here.</p>}
      <ul className={styles.cards} aria-busy={task.busy || undefined}>
        {requests.map((request) => {
          const { kind, person, text, mutual, at } = request;
          const asks = ASKS[kind];
          return (
            <li key={keyOf(request)}>
              <Link href={pageOf(person)} className={styles.who}>
                <Face person={person} />
                <span className={parts.words}><b>{person.fullName} <span>{asks.line(text)}</span></b><small>{mutual ? `You both know ${some(mutual, 'person', 'people')}` : person.username ? `@${person.username}` : 'Nobody you know'} · {ago(at)}</small></span>
              </Link>
              {kind === 'CHAT' && text && <p className={styles.words}>{text}</p>}
              {blocking === keyOf(request) ? (
                <div role="group" aria-label={`Block ${person.name}?`}>
                  <p>{person.name} can’t write to you or find you. You still see each other in groups you share.</p>
                  <button type="button" className={paper.plain} onClick={() => setBlocking(null)}>Cancel</button>
                  <button type="button" className={paper.main} autoFocus disabled={task.busy} onClick={() => answer(request, 'block')}>Block {person.name}</button>
                </div>
              ) : (
                <div>
                  <button type="button" className={paper.main} disabled={task.busy} onClick={() => answer(request, 'accept')}>{asks.yes}</button>
                  <button type="button" className={paper.soft} disabled={task.busy} onClick={() => answer(request, 'delete')}>{asks.no}</button>
                  {kind !== 'JOIN' && kind !== 'OWNER' && <button type="button" className={`${paper.plain} ${styles.aside}`} disabled={task.busy} onClick={() => setBlocking(keyOf(request))}>Block</button>}
                </div>
              )}
            </li>
          );
        })}
      </ul>
    </Popup>
  );
}
