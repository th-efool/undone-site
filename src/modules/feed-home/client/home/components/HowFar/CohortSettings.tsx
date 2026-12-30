'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { Presentation } from 'lucide-react';
import { PaperSheet } from '@/src/client/components/ui/PaperSheet/PaperSheet';
import { managePath } from '@/src/modules/cohort/shared/manage';
import { SaveRefused } from '../../hooks/useHome';
import type { ActiveCohort, LearningSchedule, Weekday } from '../../models';
import { isPausedNow, pausedLabel } from './words';
import styles from './CohortSettings.module.css';

type Often = NonNullable<ActiveCohort['frequency']>;
type Order = NonNullable<ActiveCohort['orderStyle']>;
export interface CohortFeedSettings { frequency: Often; orderStyle: Order; schedule: LearningSchedule }

const OFTEN: [Often, string][] = [['Very Rarely', 'Very rarely'], ['Rarely', 'Rarely'], ['Sometimes', 'Sometimes'], ['Often', 'Often'], ['Very Often', 'Very often']];
const ORDER: [Order, string][] = [['Sequential', 'In order'], ['Semantic Randomize', 'What suits me'], ['Randomize', 'Shuffled']];
const DAYS: Weekday[] = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const said = (error: unknown) => (error instanceof SaveRefused ? error.message : 'That did not save. Please try again.');
const inputDate = (date: Date) => [date.getFullYear(), String(date.getMonth() + 1).padStart(2, '0'), String(date.getDate()).padStart(2, '0')].join('-');
const inDays = (count: number) => { const date = new Date(); date.setDate(date.getDate() + count); return date; };

/** How one cohort behaves in the feed. What is chosen here is saved at once. */
export function CohortSettings({ cohort, runs, onClose, onPause, onResume, onSave, onRemove }: {
  cohort: ActiveCohort; runs?: boolean; onClose: () => void;
  onPause: (until?: Date) => Promise<void>; onResume: () => Promise<void>; onSave: (settings: CohortFeedSettings) => Promise<void>; onRemove: () => Promise<void>;
}) {
  const id = cohort.cohortId || cohort.id;
  const [now, setNow] = useState<CohortFeedSettings>({ frequency: cohort.frequency ?? 'Often', orderStyle: cohort.orderStyle ?? 'Sequential', schedule: cohort.schedule });
  const [state, setState] = useState<'idle' | 'saving' | 'saved'>('idle');
  const [error, setError] = useState('');
  const [asking, setAsking] = useState<'date' | 'remove' | null>(null);
  const paused = isPausedNow(cohort);

  // Quick taps follow each other: one save at a time, always of the latest choice.
  const saved = useRef(now);
  const wanted = useRef(now);
  const busy = useRef(false);
  const save = useRef(onSave);
  useEffect(() => { save.current = onSave; });
  const change = async (part: Partial<CohortFeedSettings>) => {
    wanted.current = { ...wanted.current, ...part };
    setNow(wanted.current);
    setError('');
    if (busy.current) return;
    busy.current = true;
    setState('saving');
    try {
      while (saved.current !== wanted.current) {
        const next = wanted.current;
        await save.current(next);
        saved.current = next;
      }
      setState('saved');
    } catch (problem) {
      wanted.current = saved.current;
      setNow(saved.current);
      setState('idle');
      setError(said(problem));
    } finally { busy.current = false; }
  };
  const act = async (what: () => Promise<void>) => {
    setError('');
    setState('saving');
    try { await what(); onClose(); } catch (problem) { setState('idle'); setError(said(problem)); }
  };
  const toggleDay = (day: Weekday) => {
    const days = DAYS.filter((one) => (one === day ? !now.schedule.days.includes(one) : now.schedule.days.includes(one)));
    if (!days.length) return setError('Keep at least one day.');
    void change({ schedule: { days, label: days.length === 7 ? 'Everyday' : days.join(', ') } });
  };
  const waiting = state === 'saving';

  return (
    <PaperSheet title={cohort.title} size="medium" onClose={onClose}>
      <fieldset className={styles.group}>
        <legend>Comes up in your feed</legend>
        <div className={styles.pick} data-many="">
          {OFTEN.map(([value, name]) => <label key={value}><input type="radio" name="often" checked={now.frequency === value} onChange={() => void change({ frequency: value })} /><span>{name}</span></label>)}
        </div>
      </fieldset>
      <fieldset className={styles.group}>
        <legend>Most of all on</legend>
        <div className={styles.pick}>
          {DAYS.map((day) => <label key={day}><input type="checkbox" checked={now.schedule.days.includes(day)} onChange={() => toggleDay(day)} /><span>{day}</span></label>)}
        </div>
      </fieldset>
      <fieldset className={styles.group}>
        <legend>Its pieces come</legend>
        <div className={styles.pick}>
          {ORDER.map(([value, name]) => <label key={value}><input type="radio" name="order" checked={now.orderStyle === value} onChange={() => void change({ orderStyle: value })} /><span>{name}</span></label>)}
        </div>
      </fieldset>
      <fieldset className={styles.group}>
        <legend>{paused ? pausedLabel(cohort.pausedUntil) : 'Take a break from it'}</legend>
        {paused ? (
          <button type="button" className={styles.act} disabled={waiting} onClick={() => void act(onResume)}>Go on now</button>
        ) : asking === 'date' ? (
          <form className={styles.date} onSubmit={(event) => {
            event.preventDefault();
            const value = String(new FormData(event.currentTarget).get('until'));
            if (value < inputDate(inDays(1))) return setError('Choose tomorrow or a later date.');
            const [year, month, day] = value.split('-').map(Number);
            void act(() => onPause(new Date(year, month - 1, day)));
          }}>
            <input type="date" name="until" aria-label="Back on" required autoFocus min={inputDate(inDays(1))} defaultValue={inputDate(inDays(14))} />
            <button type="submit" className={styles.act} data-main="" disabled={waiting}>Pause until then</button>
            <button type="button" className={styles.act} onClick={() => setAsking(null)}>Back</button>
          </form>
        ) : (
          <div className={styles.acts}>
            <button type="button" className={styles.act} disabled={waiting} onClick={() => void act(() => onPause(inDays(1)))}>1 day</button>
            <button type="button" className={styles.act} disabled={waiting} onClick={() => void act(() => onPause(inDays(7)))}>1 week</button>
            <button type="button" className={styles.act} disabled={waiting} onClick={() => setAsking('date')}>Until a date</button>
            <button type="button" className={styles.act} disabled={waiting} onClick={() => void act(() => onPause())}>Until I go on</button>
          </div>
        )}
      </fieldset>
      <footer className={styles.end}>
        {asking === 'remove' ? (
          <>
            <p>Leave this cohort? What you learned is kept.</p>
            <button type="button" className={styles.act} data-danger="" disabled={waiting} onClick={() => void act(onRemove)}>Leave</button>
            <button type="button" className={styles.act} onClick={() => setAsking(null)}>Stay</button>
          </>
        ) : (
          <>
            <button type="button" className={styles.leave} onClick={() => setAsking('remove')}>Leave this cohort</button>
            {runs && <Link href={managePath(id)}><Presentation aria-hidden="true" />Manage</Link>}
            <span role={error ? 'alert' : 'status'} data-error={error ? '' : undefined}>{error || (state === 'saving' ? 'Saving…' : state === 'saved' ? 'Saved' : '')}</span>
          </>
        )}
        {asking === 'remove' && error && <span role="alert" data-error="">{error}</span>}
      </footer>
    </PaperSheet>
  );
}
