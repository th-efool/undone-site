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
