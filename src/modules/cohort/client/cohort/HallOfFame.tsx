'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { Lock } from 'lucide-react';
import { Face } from '@/src/modules/social/shared/face/Face';
import { pageOf } from '@/src/modules/social/shared/people-ui/api';
import type { Champions, Field, Hall, HallPerson } from '@/src/modules/cohort/shared/hall';
import { lengthOf, plural } from '@/src/modules/cohort/shared/page';
import { apiUrl } from '@/src/shared/api/apiUrl';
import styles from './HallOfFame.module.css';

const FIELD: Record<Field, { name: string; most: string; says: (count: number) => string }> = {
  explorers: { name: 'Explorers', most: 'Most time learning', says: lengthOf },
  sages: { name: 'Sages', most: 'Most saved notes', says: (count) => plural(count, 'save') },
  guides: { name: 'Guides', most: 'Most liked answers in the chat', says: (count) => plural(count, 'like') },
  consistency: { name: 'Consistency', most: 'Most days in a row', says: (count) => `${count.toLocaleString('en')} day streak` },
};
const FIRST = 5;

/** The people who stood out. Nobody is told they did not. */
export function HallOfFame({ cohortId, guest }: { cohortId: string; guest: boolean }) {
  const { data: hall, isError } = useQuery({
    queryKey: ['cohort-hall', cohortId], enabled: !guest,
    queryFn: async (): Promise<Hall> => {
      const response = await fetch(apiUrl(`/api/cohort/${encodeURIComponent(cohortId)}/hall`), { credentials: 'include' });
      if (!response.ok) throw new Error();
      return response.json();
    },
  });
  const [ever, setEver] = useState(false);
  const [all, setAll] = useState(false);
  if (guest) return <p className={styles.line}>Sign in with your own account to see who’s here.</p>;
  if (isError) return <p className={styles.line}>This didn’t load. Try again in a moment.</p>;
  if (!hall) return <div className={styles.waiting} role="status" aria-label="Loading" />;

  const { month, together, legends, hero, you } = hall;
  const champions = ever || !month ? hall.ever : month.champions;
  const counts = together ? [[together.notes, 'note', ' shared'], [together.rooms, 'study room', ''], [together.messages, 'message', '']] as const : [];
  const some = counts.filter(([count]) => count > 0);
  return (
    <div className={styles.grid}>
      <div className={styles.main}>
        {champions.length > 0 && (
          <section>
            <header className={styles.head}>
              <h2>Champions</h2>
              {month && hall.ever.length > 0 && (
                <div className={styles.pills}>
                  <button type="button" aria-pressed={!ever} onClick={() => setEver(false)}>{month.now ? 'This month' : new Date(`${month.of}-15`).toLocaleDateString(undefined, { month: 'long' })}</button>
                  <button type="button" aria-pressed={ever} onClick={() => setEver(true)}>All time</button>
                </div>
              )}
            </header>
            <div className={styles.fields}>{champions.map((one) => <Best key={one.field} {...one} />)}</div>
          </section>
        )}
        {together && (
          <section>
            <header className={styles.head}><h2>Together this month</h2></header>
            <div className={styles.together}>{some.length ? some.map(([count, word, after]) => <p key={word}><b>{count.toLocaleString('en')}</b>{word}{count === 1 ? '' : 's'}{after}</p>) : 'Nothing yet'}</div>
          </section>
        )}
        {legends.length > 0 && (
          <section>
            <header className={styles.head}><h2>Legends</h2><span>Finished the cohort</span></header>
            <div className={styles.legends} data-all={all || undefined}>
              <ul>{legends.map(({ person, at }) => <li key={person.id}><Who person={person}><Face person={person} /><span><b>{person.name}</b><small>{new Date(at).toLocaleDateString(undefined, { day: 'numeric', month: 'short', ...(new Date(at).getFullYear() !== new Date().getFullYear() && { year: 'numeric' }) })}</small></span></Who></li>)}</ul>
              {!all && legends.length > FIRST && <button type="button" onClick={() => setAll(true)}>Show all {legends.length}</button>}
            </div>
          </section>
        )}
      </div>
      <aside className={styles.rail}>
        {hero && (
          <section className={styles.hero}>
            <h2>Weekly hero</h2>
            <Who person={hero.person}><Face person={hero.person} /><span><b>{hero.person.name}</b><small>Learned {lengthOf(hero.minutes)} more than last week</small></span></Who>
          </section>
        )}
        <section className={styles.you}>
          <h2>You this month<Lock role="img" aria-label="Only you see this" /></h2>
          <dl>
            <div><dt>Time learning</dt><dd>{lengthOf(you.minutes)}</dd></div>
            <div><dt>Streak</dt><dd>{plural(you.streak, 'day')}</dd></div>
            <div><dt>Your notes saved</dt><dd>{plural(you.saves, 'time')}</dd></div>
          </dl>
        </section>
      </aside>
    </div>
  );
}

const Who = ({ person, children }: { person: HallPerson; children: React.ReactNode }) => <Link className={styles.who} href={pageOf(person)}>{children}</Link>;

function Best({ field, people: [first, ...others] }: Champions) {
  const { name, most, says } = FIELD[field];
  return (
    <article className={styles.field} data-field={field}>
      <header><h3>{name}</h3><span>{most}</span></header>
      <Who person={first.person}><Face person={first.person} /><span><strong>{says(first.count)}</strong><b>{first.person.name}</b></span></Who>
      <ul>{others.map(({ person, count }) => <li key={person.id}><Who person={person}><Face person={person} /><b>{person.name}</b><span>{says(count)}</span></Who></li>)}</ul>
    </article>
  );
}
