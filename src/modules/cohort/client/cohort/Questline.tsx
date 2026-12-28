'use client';

import { useState } from 'react';
import Link from 'next/link';
import { Check, ChevronDown } from 'lucide-react';
import { OpenNow } from '@/src/modules/studyroom/shared/events';
import { playPath, plural, type CohortPage, type CohortViewer, type PageSeason } from '@/src/modules/cohort/shared/page';
import { useCohortViewer } from './useCohortViewer';
import styles from './Questline.module.css';

type Standing = NonNullable<CohortViewer['inside']>['standing'];
const SHOWN = 6;

/** Every season and lesson, with what you finished. Any lesson opens. */
export function Questline({ cohort }: { cohort: CohortPage }) {
  const { viewer, isLoading } = useCohortViewer(cohort.id);
  const standing = viewer?.inside?.standing;
  const about = [cohort.subtitle, cohort.about].filter((text) => text && text !== cohort.title) as string[];
  const words = about.length > 0 || cohort.outcomes.length > 0 || cohort.requirements.length > 0;
  // Where they were last. It opens by itself; nothing else points at it.
  const here = cohort.seasons.find((season) => season.lessons.some(({ id }) => id === (standing?.next ?? standing?.last)?.lessonId)) ?? cohort.seasons[0];
  return (
    <div className={styles.grid} data-wide={!words && !viewer?.enrolled ? '' : undefined}>
      {viewer?.enrolled && <div className={styles.now}><OpenNow cohortId={cohort.id} /></div>}
      <div className={styles.seasons}>
        {cohort.seasons.map((season) => (
          // Opens anew once it is known where they are.
          <Season key={`${season.id}${isLoading}`} cohortId={cohort.id} season={season} single={cohort.seasons.length === 1} standing={standing} start={season === here} />
        ))}
      </div>
      {words && (
        <aside className={styles.about}>
          <h2>About</h2>
          {about.map((text) => <p key={text}>{text}</p>)}
          {cohort.outcomes.length > 0 && <><h3>You’ll be able to</h3><ul>{cohort.outcomes.map((outcome) => <li key={outcome}>{outcome}</li>)}</ul></>}
          {cohort.requirements.length > 0 && <><h3>Before you start</h3><ul>{cohort.requirements.map((need) => <li key={need}>{need}</li>)}</ul></>}
        </aside>
      )}
    </div>
  );
}

function Season({ cohortId, season, single, standing, start }: { cohortId: string; season: PageSeason; single: boolean; standing?: Standing; start: boolean }) {
  const [open, setOpen] = useState(start);
  const [all, setAll] = useState(false);
  const { lessons } = season;
  const isDone = (id: string) => { const lesson = standing?.lessons[id]; return Boolean(lesson && lesson.done >= lesson.total); };
  const done = lessons.filter(({ id }) => isDone(id)).length;
  // A long season opens around the first lesson that is left.
  const next = Math.max(0, lessons.findIndex(({ id }) => !isDone(id)));
  const from = all || lessons.length <= SHOWN + 2 ? 0 : Math.max(0, Math.min(next - 1, lessons.length - SHOWN));
  const to = all || lessons.length <= SHOWN + 2 ? lessons.length : from + SHOWN;
  const more = (count: number, word: string) => count > 0 && <button type="button" className={styles.more} onClick={() => setAll(true)}>Show {count} {word}</button>;
  const list = `season-${season.id}`;
  const name = <span className={styles.name}>{season.title.toLowerCase() !== `season ${season.number}` && <small>Season {season.number}</small>}{season.title}</span>;
  const state = done === lessons.length ? <span className={styles.tick} role="img" aria-label="Finished"><Check aria-hidden="true" /></span> : <span className={styles.count} data-going={done > 0 || undefined}>{done > 0 ? `${done} of ${lessons.length}` : plural(lessons.length, 'lesson')}</span>;
  return (
    <section className={styles.season}>
      {!single && <h2><button type="button" aria-expanded={open} aria-controls={list} onClick={() => setOpen(!open)}>{name}{state}<ChevronDown aria-hidden="true" /></button></h2>}
      {/* Folded lessons stay in the HTML, so search engines can read them. */}
      <div id={list} className={styles.lessons} hidden={!open && !single}>
          {more(from, 'earlier')}
          <ol>
            {lessons.map((lesson, index) => {
              const place = standing?.lessons[lesson.id];
              const finished = isDone(lesson.id);
              const row = (
                <>
                  <span className={finished ? styles.tick : styles.empty} role="img" aria-label={finished ? 'Finished' : 'Not finished'}>{finished && <Check aria-hidden="true" />}</span>
                  <span className={styles.title}>{lesson.title}</span>
                  {place && place.done > 0 && !finished ? <span className={styles.count} data-going="">{place.done} of {place.total}</span> : lesson.minutes ? <span className={styles.count}>{lesson.minutes} min</span> : null}
                </>
              );
              return <li key={lesson.id} hidden={index < from || index >= to}>{standing && lesson.first ? <Link href={playPath(cohortId, place?.next ?? lesson.first)}>{row}</Link> : <span>{row}</span>}</li>;
            })}
          </ol>
          {more(lessons.length - to, 'more')}
      </div>
    </section>
  );
}
