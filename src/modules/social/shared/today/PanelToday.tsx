'use client';

import { useQuery } from '@tanstack/react-query';
import type { ChatRow } from '@/src/modules/messaging/shared/chat';
import { openSheet } from '../cards-ui/sheets';
import { Row } from '../creature/Creature';
import button from '../people-ui/Button.module.css';
import { chatTodayQuery } from './api';
import { inWords } from './who';
import styles from './PanelToday.module.css';

/** Beside a chat: who of them did their day, and a way to start something. Nothing where people are not friends. */
export function PanelToday({ chatId, kind }: { chatId: string; kind: ChatRow['kind'] }) {
  const own = kind === 'DIRECT' || kind === 'GROUP';
  const { data } = useQuery({ ...chatTodayQuery(chatId), enabled: own });
  if (!own || !data) return null;
  const { people, title } = data;
  const words = inWords(data.in, data.total);
  return (
    <section className={styles.today} aria-label="Today">
      <Row className={styles.row} people={people.slice(0, 5).map(({ id, look, in: up }) => ({ id, look, mood: up ? 'awake' : 'sleep' }))} label={words} />
      <p><b>Today</b><span>{words}</span></p>
      <button type="button" className={button.button} data-kind="blue" onClick={() => openSheet({ kind: 'together', chatId, name: title })}>Study together</button>
    </section>
  );
}
