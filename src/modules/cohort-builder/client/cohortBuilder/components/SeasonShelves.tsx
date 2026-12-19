'use client';

import React from 'react';
import { LESSON_THUMB_ITEMS, LESSON_THUMBS } from './lessonThumbs';
import styles from './SeasonShelves.module.css';

export interface ShelfSeason {
  key: string;
  title: string;
  lessons: { id: string; title: string }[];
}

const TOPIC_TAGS: [RegExp, string][] = [
  [/spain|spanish|madrid|sevill|andaluc/i, 'spain'],
  [/\bai\b|artificial intel|machine learning|deep learning|neural|llm|robot/i, 'ai'],
  [/code|program|software|algorithm|computer|web dev|data struct|cse|python|javascript/i, 'cse'],
  [/statist|probabil|data scien|analytics|regression/i, 'stats'],
  [/marketing|brand|seo|advertis|social media|growth/i, 'marketing'],
  [/business|startup|entrepren|finance|invest|account|econom|manag/i, 'business'],
  [/photo|video|film|cinema|camera|editing/i, 'photo'],
  [/design|ux|ui\b|typograph|illustrat|figma/i, 'design'],
  [/music|guitar|piano|song|beat|sing|drum/i, 'music'],
  [/fitness|workout|gym|running|yoga|strength|sport/i, 'fitness'],
  [/health|nutrition|diet|sleep|medic|wellness/i, 'health'],
  [/habit|productiv|focus|mindset|personal dev|self|confidence|motivat/i, 'personal'],
  [/philosoph|history|literature|poetry|humanit|ancient|psych/i, 'humanities'],
  [/travel|trip|french|italy|language|city|abroad|culture|geograph/i, 'places'],
  [/physics|chem|bio|science|math/i, 'science'],
  [/plant|garden|nature|climate|animal/i, 'nature'],
  [/book|read|writ/i, 'reading'],
  [/cook|bake|craft|knit|wood/i, 'craft'],
  [/art|draw|paint/i, 'art'],
];

/** Stable pick: the same title always gets the same thumbnail, from the topic's tag when one matches. */
export function thumbFor(title: string, topic = title): string {
  let hash = 0;
  for (const char of title) hash = (hash * 31 + char.charCodeAt(0)) >>> 0;
  const tag = TOPIC_TAGS.find(([pattern]) => pattern.test(topic))?.[1];
  const pool = tag ? LESSON_THUMB_ITEMS.filter(item => item.tag === tag).map(item => item.src) : [];
  const list = pool.length > 0 ? pool : LESSON_THUMBS;
  return list[hash % list.length];
}

/** Seasons as shelves: label on the left, a fanned stack of lesson cards on a plank (decorative). */
/** Visible width of a fanned shelf of n cards (see .card in the CSS: 66px cards overlapping 10px, then 54px overlapping 40px). */
function shelfWidth(count: number): number {
  const shown = Math.min(count, 11);
  if (shown === 0) return 0;
  return 66 + (Math.min(shown, 7) - 1) * 56 + Math.max(0, shown - 7) * 14;
}

/**
 * Handwritten margin notes, each pinned to a real season so it reads as attached to it.
 * One season: a single note on it. Several: the length note sits on the fullest shelf,
 * the "adapts" note on the last season (what comes after the plan).
 */
export function shelfNotes(seasons: ShelfSeason[]): Map<number, string> {
  const notes = new Map<number, string>();
  if (seasons.length === 0) return notes;
  if (seasons.length === 1) {
    const n = seasons[0].lessons.length;
    notes.set(0, n === 1 ? 'one moment, 60–240 sec' : `${n} moments, 60–240 sec each`);
    return notes;
  }
  let fullest = 0;
  seasons.forEach((season, i) => {
    if (season.lessons.length > seasons[fullest].lessons.length) fullest = i;
  });
  const last = seasons.length - 1;
  notes.set(fullest, '60–240 sec each');
  notes.set(fullest === last ? 0 : last, fullest === last ? 'starts here, then adapts as you learn' : 'then it adapts as you learn');
  return notes;
}

export function SeasonShelves({ seasons, topic = '' }: { seasons: ShelfSeason[]; topic?: string }) {
  if (LESSON_THUMBS.length === 0) return null;
  const notes = shelfNotes(seasons);
  return (
    <div className={styles.shelves} aria-hidden="true">
      {seasons.map((season, seasonIndex) => (
        <div key={season.key} className={styles.season} style={{ '--s': seasonIndex } as React.CSSProperties}>
          <div className={styles.label}>
            <p>
              Season {seasonIndex + 1} <span>·</span> <em>{season.title}</em>
            </p>
            <small>
              {season.lessons.length} {season.lessons.length === 1 ? 'moment' : 'moments'}
            </small>
          </div>
          <div className={styles.shelf}>
            {season.lessons.slice(0, 11).map((lesson, index) => (
              <figure key={lesson.id} className={styles.card} style={{ '--i': index } as React.CSSProperties}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={thumbFor(lesson.title, `${topic} ${lesson.title}`)} alt="" loading="lazy" />
              </figure>
            ))}
          </div>
          {notes.has(seasonIndex) && (
            <span
              className={styles.note}
              style={{ '--shelf-w': `${shelfWidth(season.lessons.length)}px` } as React.CSSProperties}
            >
              {notes.get(seasonIndex)}
            </span>
          )}
        </div>
      ))}
    </div>
  );
}
