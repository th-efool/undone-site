'use client';

import { useState } from 'react';
import { useNow } from '@/src/modules/social/shared/today/time';
import { usePlan } from './api';
import { EVENT, type CohortEvent, type NewEvent } from './contracts';
import { EVENING, atTime, dateValue, hourText, hoursFor } from './times';
import styles from './Events.module.css';

const Chip = ({ on, children, onPick }: { on: boolean; children: React.ReactNode; onPick: () => void }) => <button type="button" aria-pressed={on} onClick={onPick}>{children}</button>;

/** When, how long and, for whoever wants to say it, what for. */
export function EventForm({ cohortId, events, onDone }: { cohortId: string; events: CohortEvent[]; onDone?: () => void }) {
  const now = useNow(60_000);
  const [today, tomorrow] = [dateValue(now), dateValue(now, 1)];
  const soon = hoursFor(today, now, events);
  /** Null: nothing picked yet, so the next good time. */
  const [day, setDay] = useState<string | null>(null);
  const [own, setOwn] = useState(false);
  const [hour, setHour] = useState<number | null>(null);
  const [time, setTime] = useState<string | null>(null);
  const [minutes, setMinutes] = useState<NewEvent['minutes']>(50);
  const [title, setTitle] = useState('');
  const { mutate, isPending, error, reset } = usePlan(cohortId);

  const date = day ?? (soon.length ? today : tomorrow);
  const hours = hoursFor(date, now, events);
  const picked = hours.find((at) => at.getHours() === hour) ?? hours[0];
  const clock = time ?? (picked ? null : `${EVENING}:00`);
  const startsAt = clock === null ? picked : atTime(date, clock);

  const pickDay = (value: string, mine = false) => { setDay(value); setOwn(mine); };
  const post = () => {
    if (!startsAt) return;
    mutate({ startsAt: startsAt.toISOString(), minutes, ...(title.trim() && { title: title.trim() }) }, {
      onSuccess: () => { setDay(null); setOwn(false); setHour(null); setTime(null); setTitle(''); onDone?.(); },
    });
  };

  return (
    <form className={styles.form} onSubmit={(event) => { event.preventDefault(); post(); }} onChange={() => error && reset()}>
      <div className={styles.chips} role="group" aria-label="Day">
        {soon.length > 0 && <Chip on={!own && date === today} onPick={() => pickDay(today)}>{soon[0].getHours() >= 18 ? 'Tonight' : 'Today'}</Chip>}
        <Chip on={!own && date === tomorrow} onPick={() => pickDay(tomorrow)}>Tomorrow</Chip>
        {own
          ? <input type="date" aria-label="Day" required min={today} max={dateValue(now, EVENT.daysAhead)} value={date} onChange={({ target }) => setDay(target.value)} />
          : <Chip on={false} onPick={() => pickDay(dateValue(now, 2), true)}>Pick a day</Chip>}
      </div>
      <div className={styles.chips} role="group" aria-label="Time">
        {hours.map((at) => <Chip key={at.getTime()} on={clock === null && at === picked} onPick={() => { setHour(at.getHours()); setTime(null); }}>{hourText(at)}</Chip>)}
        {clock !== null
          ? <input type="time" aria-label="Time" required value={clock} onChange={({ target }) => setTime(target.value)} />
          : <Chip on={false} onPick={() => setTime(`${String(picked.getHours()).padStart(2, '0')}:30`)}>Other</Chip>}
      </div>
      <div className={styles.chips} role="group" aria-label="Length">
        {EVENT.minutes.map((length) => <Chip key={length} on={length === minutes} onPick={() => setMinutes(length)}>{length} min</Chip>)}
      </div>
      <input className={styles.words} type="text" placeholder="What’s the plan?" aria-label="What’s the plan?" maxLength={EVENT.title} value={title} onChange={({ target }) => setTitle(target.value)} />
      {error && <p role="alert" className={styles.problem}>{error.message}</p>}
      <button type="submit" className={styles.button} data-kind="main" disabled={isPending || !startsAt || startsAt.getTime() < now}>Post</button>
    </form>
  );
}
