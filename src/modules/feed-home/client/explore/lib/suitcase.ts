import type { Trip } from '@/src/modules/feed-home/shared/explore/suitcase';
import type { MapCohort } from './catalog';
import { TOPICS, WILD, topicOf, type Topic } from '@/src/modules/feed-home/shared/explore/topics';

/** One round place on the suitcase. There is one for every place on the globe. */
export interface Spot {
  topic: Topic;
  /** The first cohort finished here: it earned the label. */
  earned: Trip | null;
  /** Otherwise the cohort here that is closest to done. */
  current: Trip | null;
  cohorts: MapCohort[];
}

const part = (trip: Trip) => trip.done / trip.total;

export function toSpots(cohorts: MapCohort[], trips: Trip[]): Spot[] {
  return [...TOPICS, WILD].map((topic) => {
    const here = trips.filter((trip) => topicOf(trip).id === topic.id);
    const finished = here.filter((trip) => trip.finishedAt).sort((a, b) => a.finishedAt!.localeCompare(b.finishedAt!));
    const open = here.filter((trip) => !trip.finishedAt).sort((a, b) => part(b) - part(a));
    const first = finished[0] ? null : open[0]?.cohortId;
    return {
      topic,
      earned: finished[0] ?? null,
      current: finished[0] ? null : open[0] ?? null,
      cohorts: cohorts.filter((cohort) => cohort.topic.id === topic.id).sort((a, b) => Number(b.id === first) - Number(a.id === first)),
    };
  });
}

/** Opens on the label that is closest to being earned, or else where the newest cohort is. */
export function firstSpot(spots: Spot[], cohorts: MapCohort[]): Spot {
  const open = spots.filter((spot) => spot.current).sort((a, b) => part(b.current!) - part(a.current!));
  return open[0] ?? spots.find((spot) => spot.topic.id === cohorts[0]?.topic.id) ?? spots[0];
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
/** "Dec 2026" */
export function monthLabel(iso: string): string {
  const date = new Date(iso);
  return `${MONTHS[date.getUTCMonth()]} ${date.getUTCFullYear()}`;
}
