'use client';

import { useEffect } from 'react';
import { paper } from '@/src/client/components/ui/PaperSheet/PaperSheet';
import type { ChatRow } from '../../../shared/chat';
import { capital, moment } from '../does';
import { chatStore, useChats } from '../store';
import { Popup, useTask } from './parts';
import parts from './parts.module.css';
import styles from './popups.module.css';

/** What waits for its time in this chat. */
export function Scheduled({ chat, onClose }: { chat: ChatRow; onClose: () => void }) {
  const task = useTask();
  const waiting = useChats((state) => state.details[chat.id]?.scheduled);
  useEffect(() => { void chatStore.loadDetails(chat.id); }, [chat.id]);
  const act = (action: 'send-now' | 'unschedule', scheduledId: string) => void task.run(async () => { await chatStore.act({ action, scheduledId }); await chatStore.loadDetails(chat.id); });
  return (
    <Popup title="Going out later" task={task} onClose={onClose}>
      {waiting?.length ? (
        <ul className={styles.cards} aria-busy={task.busy || undefined}>
          {[...waiting].sort((a, b) => a.sendAt.localeCompare(b.sendAt)).map(({ id, text, sendAt }) => (
            <li key={id}>
              <small>{capital(moment(sendAt))}</small>
              <p className={styles.words}>{text}</p>
              <div>
                <button type="button" className={paper.soft} disabled={task.busy} onClick={() => act('send-now', id)}>Send now</button>
                <button type="button" className={paper.plain} disabled={task.busy} onClick={() => act('unschedule', id)}>Delete</button>
              </div>
            </li>
          ))}
        </ul>
      ) : <p className={parts.nobody} role="status">{waiting ? 'Nothing is waiting. Hold the send button to send something later.' : 'One moment…'}</p>}
    </Popup>
  );
}
