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
  [/travel|trip|spain|spanish|french|italy|language|city|abroad|culture|geograph/i, 'places'],
  [/code|program|software|algorithm|computer|web|app|data struct|cse/i, 'cse'],
  [/\bai\b|machine learning|neural|robot|tech|cloud|data/i, 'tech'],
  [/music|guitar|piano|song|beat|produc/i, 'music'],
  [/art|design|draw|paint|photo|video|film/i, 'art'],
  [/history|war|ancient|empire/i, 'history'],
  [/physics|chem|bio|science|math|stat/i, 'science'],
  [/plant|garden|nature|climate|animal|health|fitness|nutrition/i, 'nature'],
  [/book|read|writ|literature|poetry/i, 'reading'],
  [/cook|bake|craft|knit|wood/i, 'craft'],
  [/philosoph|psych|mind|habit|focus|business|finance|market/i, 'thinking'],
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
export function SeasonShelves({ seasons, topic = '' }: { seasons: ShelfSeason[]; topic?: string }) {
  if (LESSON_THUMBS.length === 0) return null;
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
        </div>
      ))}
    </div>
  );
}
