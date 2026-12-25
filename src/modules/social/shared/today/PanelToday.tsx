'use client';

import { useQuery } from '@tanstack/react-query';
import type { ChatRow } from '@/src/modules/messaging/shared/chat';
import { openSheet } from '../cards-ui/sheets';
import { Crowd } from '../picture/Crowd';
import button from '../people-ui/Button.module.css';
import { chatTodayQuery } from './api';
import { inWords } from './Below';
import styles from './PanelToday.module.css';

/** Beside a chat: today's photo of everybody in it, and a way to start something. Nothing where people are not friends. */
export function PanelToday({ chatId, kind }: { chatId: string; kind: ChatRow['kind'] }) {
  const own = kind === 'DIRECT' || kind === 'GROUP';
  const { data } = useQuery({ ...chatTodayQuery(chatId), enabled: own });
  if (!own || !data) return null;
  const { people, place, title } = data;
  const words = inWords(data.in, data.total);
  return (
    <section className={styles.today} aria-label="Today’s photo">
      <div className={styles.photo}><Crowd place={place} people={people.map((one) => ({ id: one.id, look: one.look, pencil: !one.in }))} label={`Today’s photo. ${words}`} /></div>
      <p><b>Today</b><span>{words}</span></p>
      <button type="button" className={button.button} data-kind="blue" onClick={() => openSheet({ kind: 'together', chatId, name: title })}>Do something together</button>
    </section>
  );
}
