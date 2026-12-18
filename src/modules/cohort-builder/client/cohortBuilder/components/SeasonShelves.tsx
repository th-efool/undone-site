'use client';

import React from 'react';
import { LESSON_THUMBS } from './lessonThumbs';
import styles from './SeasonShelves.module.css';

export interface ShelfSeason {
  key: string;
  title: string;
  lessons: { id: string; title: string }[];
}

/** Stable pick: the same lesson title always gets the same decorative thumbnail. */
export function thumbFor(title: string): string {
  let hash = 0;
  for (const char of title) hash = (hash * 31 + char.charCodeAt(0)) >>> 0;
  return LESSON_THUMBS[hash % LESSON_THUMBS.length];
}

/** Seasons as wooden shelves of polaroid lesson cards (decorative preview; the list below stays the source of truth). */
export function SeasonShelves({ seasons }: { seasons: ShelfSeason[] }) {
  if (LESSON_THUMBS.length === 0) return null;
  return (
    <div className={styles.shelves} aria-hidden="true">
      {seasons.map((season, seasonIndex) => (
        <div key={season.key} className={styles.season} style={{ '--s': seasonIndex } as React.CSSProperties}>
          <p className={styles.label}>
            Season {seasonIndex + 1} <span>·</span> {season.title}
          </p>
          <div className={styles.shelf}>
            {season.lessons.slice(0, 8).map((lesson, index) => (
              <figure key={lesson.id} className={styles.card} style={{ '--i': index } as React.CSSProperties}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={thumbFor(lesson.title)} alt="" loading="lazy" />
                <figcaption data-title={lesson.title} />
              </figure>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}
