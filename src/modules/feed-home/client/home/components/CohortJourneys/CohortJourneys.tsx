import Image from 'next/image';
import Link from 'next/link';
import { Check, Play } from 'lucide-react';
import { getCohortHref } from '@/src/client/navigation/cohortLinks';
import type { CohortJourney, JourneySeason } from '../../models';
import styles from './CohortJourneys.module.css';

const plural = (count: number, noun: string) => `${count} ${noun}${count === 1 ? '' : 's'}`;

function Season({ season }: { season: JourneySeason }) {
  return (
    <li className={styles.season} data-state={season.state}>
      <p className={styles.seasonTop}>
        <span>{season.label}</span>
        <span>
          {season.state === 'finished' ? <><Tick />Finished</>
            : season.done > 0 || season.state === 'open' ? `${season.done} of ${plural(season.total, 'lesson')}`
            : plural(season.total, 'lesson')}
        </span>
      </p>
      <h4 title={season.title}>{season.title}</h4>
      {season.lessons && (
        <ol>
          {season.lessons.map((lesson) => (
            <li key={lesson.title} data-done={lesson.done || undefined}>
              {lesson.done ? <Tick /> : <i className={styles.empty} aria-hidden="true" />}
              <span>
                <span className={styles.lessonTitle} title={lesson.title}>{lesson.title}</span>
                {lesson.done && <span className="sr-only">, finished</span>}
                {lesson.pieces && <small>{lesson.pieces.done} of {plural(lesson.pieces.total, 'piece')} done</small>}
              </span>
            </li>
          ))}
        </ol>
      )}
      {Boolean(season.moreLessons) && <p className={styles.more}>and {plural(season.moreLessons!, 'more lesson')}</p>}
    </li>
  );
}

function Tick() {
  return <i className={styles.tick} aria-hidden="true"><Check size={12} strokeWidth={3.5} /></i>;
}

export function CohortJourneys({ journeys }: { journeys: CohortJourney[] }) {
  if (journeys.length === 0) return null;
  return (
    <section aria-labelledby="how-far">
      <h2 id="how-far" className={styles.heading}>How far you’ve come</h2>
      <div className={styles.cards}>
        {journeys.map((journey) => (
          <article key={journey.id} className={styles.card}>
            <header>
              <Image src={journey.thumbnail} alt="" width={82} height={46} unoptimized />
              <h3><Link href={getCohortHref(journey.id)}>{journey.title}</Link></h3>
              <Link
                href={`/play?cohort=${encodeURIComponent(journey.id)}`}
                className={styles.play}
                aria-label={`Continue ${journey.title}`}
                title="Continue"
              >
                <Play size={13} fill="currentColor" aria-hidden="true" />
              </Link>
            </header>
            <ul className={styles.seasons}>
              {journey.seasons.map((season) => <Season key={season.label} season={season} />)}
            </ul>
            {journey.moreSeasons > 0 && <p className={styles.more}>and {plural(journey.moreSeasons, 'more season')}</p>}
          </article>
        ))}
      </div>
    </section>
  );
}
