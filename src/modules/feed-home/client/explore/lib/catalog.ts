import type { ExploreCohort } from '@/src/modules/feed-home/shared/explore/contracts';
import { topicOf, type Topic } from './topics';

const DAY = 86_400_000;

/** A cohort plus everything the page derives from it. */
export interface MapCohort extends ExploreCohort {
  topic: Topic;
  /** Stable per-cohort number, for tilts and picks that must not reshuffle. */
  seed: number;
}

export function hash(text: string): number {
  let value = 0;
  for (const char of text) value = (value * 31 + char.charCodeAt(0)) >>> 0;
  return value;
}

export function toMapCohorts(cohorts: ExploreCohort[]): MapCohort[] {
  return cohorts.map((cohort) => ({ ...cohort, topic: topicOf(cohort), seed: hash(cohort.id) }));
}

/** Rejects anything that is not a plain http(s) or site-relative image. */
export function coverOf(cohort: MapCohort): string {
  const cover = cohort.cover ?? '';
  return /^https?:\/\//i.test(cover) || /^\/(?!\/)/.test(cover) ? cover : fallbackCover(cohort);
}
export const fallbackCover = (cohort: MapCohort) => cohort.topic.covers[cohort.seed % cohort.topic.covers.length];

/** Best picture for a wide card first. Painted covers are tall, so there the opening video's own still stands in. */
export function wideCovers(cohort: MapCohort): string[] {
  const cover = coverOf(cohort);
  const uploaded = /^https?:/i.test(cover);
  const video = /ytimg\.com\/vi(?:_webp)?\/([\w-]{11})\//.exec(cover)?.[1] ?? (uploaded ? null : cohort.video);
  const stills = video ? ['maxresdefault', 'mqdefault'].map((size) => `https://i.ytimg.com/vi/${video}/${size}.jpg`) : [];
  return [...stills, cover, fallbackCover(cohort)];
}

/** For tall and round frames: a wide video still would lose most of itself there, so painted art stands in. */
export function tallCovers(cohort: MapCohort): string[] {
  const cover = coverOf(cohort);
  return [/ytimg\.com\//i.test(cover) ? fallbackCover(cohort) : cover, fallbackCover(cohort)];
}

const plural = (count: number, word: string) => `${count} ${word}${count === 1 ? '' : 's'}`;

export function lengthLabel(minutes: number | null): string | null {
  if (minutes === null) return null;
  if (minutes < 60) return `${minutes} min`;
  const rest = minutes % 60;
  return rest ? `${Math.floor(minutes / 60)} h ${rest} min` : `${minutes / 60} h`;
}
export const lessonsLabel = (cohort: ExploreCohort) => (cohort.lessons ? plural(cohort.lessons, 'lesson') : null);
/** "11.6K learners" */
export const crowdLabel = (cohort: ExploreCohort) =>
  `${new Intl.NumberFormat('en', { notation: 'compact', maximumFractionDigits: 1 }).format(cohort.learners)} ${cohort.learners === 1 ? 'learner' : 'learners'}`;
export const learnersLabel = (cohort: ExploreCohort) => `${cohort.learners} learning`;
/** "4 lessons · 44 min", leaving out whatever is not known. */
export const sizeLabel = (cohort: ExploreCohort) =>
  [lessonsLabel(cohort), lengthLabel(cohort.minutes)].filter(Boolean).join(' · ');

/** `now` is null until the browser takes over, so server and first client render print the same fixed date. */
export function publishedLabel(iso: string, now: number | null): string {
  const time = Date.parse(iso);
  if (now !== null) {
    const days = Math.floor((now - time) / DAY);
    if (days <= 0) return 'today';
    if (days === 1) return 'yesterday';
    if (days < 14) return `${days} days ago`;
    if (days < 60) return `${Math.floor(days / 7)} weeks ago`;
  }
  const date = new Date(time);
  const month = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][date.getUTCMonth()];
  return `${date.getUTCDate()} ${month} ${date.getUTCFullYear()}`;
}

/** Most learners first; the newest of equals leads. */
export const byLearners = (cohorts: MapCohort[]) => [...cohorts].sort((a, b) => b.learners - a.learners);

/** Every word has to appear somewhere; where it appears decides the order. */
export function searchCohorts(cohorts: MapCohort[], query: string, topicId: string | null): MapCohort[] {
  const pool = topicId ? cohorts.filter((cohort) => cohort.topic.id === topicId) : cohorts;
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return pool;
  return pool
    .map((cohort) => {
      const title = cohort.title.toLowerCase();
      const fields: [string, number][] = [
        [title, 5],
        [[cohort.topic.label, cohort.primaryTopic, ...cohort.categories, ...cohort.tags].join(' ').toLowerCase(), 3],
        [`${cohort.subtitle ?? ''} ${cohort.creator?.name ?? ''}`.toLowerCase(), 2],
        [(cohort.blurb ?? '').toLowerCase(), 1],
      ];
      let score = title.startsWith(words[0]) ? 3 : 0;
      for (const word of words) {
        const hit = fields.find(([text]) => text.includes(word));
        if (!hit) return { cohort, score: 0 };
        score += hit[1];
      }
      return { cohort, score };
    })
    .filter((entry) => entry.score > 0)
    .sort((a, b) => b.score - a.score || b.cohort.learners - a.cohort.learners)
    .map((entry) => entry.cohort);
}

/** Topics that have cohorts, the one with the newest cohort first. */
export function litTopics(cohorts: MapCohort[]): { topic: Topic; count: number }[] {
  const lit = new Map<string, { topic: Topic; count: number }>();
  for (const cohort of cohorts) {
    const entry = lit.get(cohort.topic.id);
    if (entry) entry.count += 1;
    else lit.set(cohort.topic.id, { topic: cohort.topic, count: 1 });
  }
  return [...lit.values()];
}
