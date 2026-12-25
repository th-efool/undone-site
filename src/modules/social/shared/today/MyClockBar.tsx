'use client';

import type { Running } from '../cards';
import { Head } from '../picture/Crowd';
import button from '../people-ui/Button.module.css';
import { clockText, isOver, leftOf, useNow } from './time';
import { here, together } from './who';
import styles from './MyClockBar.module.css';

/** Takes the place of "What do you want to get done?" while I am doing it. Also offers a clock of people who do not stand in my photo. */
export function MyClockBar({ clock, me, busy, onOpen }: { clock: Running; me: string; busy?: boolean; onOpen: () => void }) {
  const now = useNow();
  const over = isOver(clock.endsAt, now);
  const seated = here(clock);
  const people = seated.map(({ userId, name }) => ({ id: userId, name }));
  const mine = seated.find(({ userId }) => userId === me);
  const doing = (mine ?? seated[0])?.doing;
  return (
    <section className={styles.bar} aria-label={mine ? 'Your clock' : 'A clock you can join'}>
      <span className={styles.heads}>{seated.slice(0, 3).map(({ userId, look }) => <Head key={userId} look={look} />)}</span>
      <p><b>{over ? 'How did it go?' : together(people, me)}</b><small>{doing ?? `${clock.minutes} minutes`}</small></p>
      {!over && <time role="timer">{clockText(leftOf(clock.endsAt, now))}</time>}
      <button type="button" className={button.button} data-kind="blue" disabled={busy} onClick={onOpen}>{!mine ? 'Join them' : over ? 'Tell' : 'Show the clock'}</button>
    </section>
  );
}
