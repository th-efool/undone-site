'use client';

import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Plus } from 'lucide-react';
import { PaperSheet, paper } from '@/src/client/components/ui/PaperSheet/PaperSheet';
import { Face } from '@/src/modules/social/shared/face/Face';
import { useNow } from '@/src/modules/social/shared/today/time';
import { eventsQuery, useChange } from './api';
import { eventName, type CohortEvent } from './contracts';
import { EventButton } from './EventButton';
import { EventForm } from './EventForm';
import { dayText, minutesLeft, timeText } from './times';
import styles from './Events.module.css';

/** Whoever comes, or is there now. Nothing when that is nobody. */
export function Faces({ going: { count, faces } }: Pick<CohortEvent, 'going'>) {
  if (!faces.length) return null;
  const names = faces.map(({ name }) => name).join(', ');
  const more = count - faces.length;
  return (
    <span className={styles.faces} role="img" aria-label={more > 0 ? `${names} and ${more} more` : names} title={names}>
      {faces.map((person) => <Face key={person.id} person={person} />)}
      {more > 0 && <b>+{more}</b>}
    </span>
  );
}

/** The Events tab of a cohort: what is planned, and planning something. */
export function Events({ cohortId, guest }: { cohortId: string; guest: boolean }) {
  const { data, isError, refetch } = useQuery(eventsQuery(cohortId));
  const { mutate } = useChange(cohortId);
  const now = useNow(30_000);
  const [planning, setPlanning] = useState(false);
  const [removing, setRemoving] = useState<CohortEvent | null>(null);

  const events = (data?.events ?? []).filter(({ endsAt }) => Date.parse(endsAt) > now);
  const days = new Map<string, CohortEvent[]>();
  // One that began before midnight is still on today.
  for (const event of events) { const day = Date.parse(event.startsAt) <= now ? 'Today' : dayText(event.startsAt, now); days.set(day, [...(days.get(day) ?? []), event]); }

  return (
    <div className={styles.grid} data-alone={guest || undefined}>
      <div>
        {!guest && data && <button type="button" className={styles.plan} onClick={() => setPlanning(true)}><Plus aria-hidden="true" />Study together</button>}
        {!data && (isError
          ? <div className={styles.none} role="alert"><h2>Events didn’t load</h2><button type="button" className={styles.button} data-kind="soft" onClick={() => void refetch()}>Try again</button></div>
          : <div className={styles.none} aria-busy="true" aria-label="Loading" />)}
        {data && !events.length && <div className={styles.none}><h2>Nothing planned yet</h2></div>}
        {[...days].map(([day, list]) => (
          <section key={day}>
            <h2 className={styles.day}>{day}</h2>
            <ul className={styles.list}>
              {list.map((event) => {
                const { id, startsAt, endsAt, title, host, mayRemove } = event;
                const began = Date.parse(startsAt) <= now;
                return (
                  <li key={id}>
                    <time dateTime={startsAt}>{began ? 'Now' : timeText(startsAt)}<small>{began ? `${minutesLeft(endsAt, now)} min left` : `${Math.round((Date.parse(endsAt) - Date.parse(startsAt)) / 60_000)} min`}</small></time>
                    <div className={styles.what}>
                      <h3>{eventName(event)}</h3>
                      {(title || mayRemove) && <p>{title && <span>with {host.name}</span>}{mayRemove && <button type="button" aria-label={`Remove ${eventName(event)}`} onClick={() => setRemoving(event)}>Remove</button>}</p>}
                    </div>
                    <Faces going={event.going} />
                    {!guest && <EventButton event={event} cohortId={cohortId} now={now} />}
                  </li>
                );
              })}
            </ul>
          </section>
        ))}
      </div>
      {!guest && data && <aside className={styles.side}><h2>Study together</h2><EventForm cohortId={cohortId} events={events} /></aside>}

      {planning && data && <PaperSheet title="Study together" size="medium" keep onClose={() => setPlanning(false)}><EventForm cohortId={cohortId} events={events} onDone={() => setPlanning(false)} /></PaperSheet>}
      {removing && (
        <PaperSheet title={`Remove “${eventName(removing)}”?`} size="small" onClose={() => setRemoving(null)}
          footer={<><button type="button" className={paper.soft} onClick={() => setRemoving(null)}>Keep it</button><button type="button" className={paper.danger} onClick={() => { mutate({ id: removing.id, going: 'remove' }); setRemoving(null); }}>Remove</button></>}>
          {null}
        </PaperSheet>
      )}
    </div>
  );
}
