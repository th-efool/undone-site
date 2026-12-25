'use client';

import { useQuery } from '@tanstack/react-query';
import { TOGETHER, type Running, type Seat, type Today } from '../cards';
import { sceneOf } from '../picture/Crowd';
import { Picture } from '../picture/Picture';
import { TogetherPrint } from '../picture/TogetherPrint';
import button from '../people-ui/Button.module.css';
import { todayQuery } from './api';
import { callMe } from './who';
import styles from './AfterClock.module.css';

export interface Finished {
  clock: Running;
  me: string;
  went: Seat['went'] & string;
  /** How long I was there. */
  minutes: number;
  /** I was in today's photo before this. */
  wasIn: boolean;
}
export const WORDS = { DONE: 'Look at that. Done.', NEARLY: 'Nearly is a lot.', NOT: 'You sat down. That counts.' } as const;

/** A short moment after it rang: the print of it, and today's photo with me turning to colour when this got me in. */
export function AfterClock({ finished: { clock, me, went, minutes, wasIn }, today, onToday, onOpenChat }: { finished: Finished; today?: Today; onToday: () => void; onOpenChat: (chatId: string) => void }) {
  // Asked again after the answer, so this is the photo with me in it.
  const { data = today } = useQuery(todayQuery);
  const mine = data?.people.findIndex(({ id }) => id === me) ?? -1;
  const gotIn = !wasIn && !!data?.people[mine]?.in;
  const near = data?.people.slice(Math.max(0, mine - 2), mine + 3) ?? [];
  return (
    <div className={styles.pane} data-scene={clock.place} style={{ backgroundImage: `url(${sceneOf(clock.place)})` }}>
      <div className={styles.inside}>
        <h1>{WORDS[went]}</h1>
        <p role="status">{gotIn ? 'And you’re in today’s photo.' : minutes >= TOGETHER.counts ? `${minutes} minutes, kept.` : wasIn ? 'A short one. That’s fine too.' : `${TOGETHER.counts} minutes get you into the photo. Next time.`}</p>
        <div className={styles.prints}>
          <div className={styles.print}><TogetherPrint clock={{ ...clock, minutes: Math.max(1, minutes) }} me={me} /></div>
          {gotIn && (
            <figure className={styles.photo}>
              <div><Picture place={data!.place} row me={0} people={near.map((one) => ({ id: one.id, name: callMe(one, me), look: one.look, pencil: !one.in, arriving: one.id === me }))} /></div>
              <figcaption>Today</figcaption>
            </figure>
          )}
        </div>
        <footer>
          <button type="button" className={button.button} data-kind={clock.place === 'night' ? 'yellow' : undefined} onClick={onToday}>Back to today</button>
          {clock.chatId && <button type="button" className={button.button} data-kind="white" onClick={() => onOpenChat(clock.chatId!)}>Open the chat</button>}
        </footer>
      </div>
    </div>
  );
}
