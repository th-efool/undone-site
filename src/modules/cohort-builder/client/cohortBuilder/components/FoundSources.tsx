'use client';

import React, { useEffect, useState } from 'react';
import { Check, PlaySquare } from 'lucide-react';
import type { YouTubeSearchItem } from '@/src/app/api/import/youtube/search/route';
import styles from './RecommendationResults.module.css';

export type FoundSource = YouTubeSearchItem;

const SHOWN = 4;

/** Free material we found for the goal. The page owns the single build action. */
export function FoundSources({
  topic,
  onFound,
}: {
  topic: string;
  onFound?: (items: FoundSource[]) => void;
}) {
  const [items, setItems] = useState<FoundSource[] | null>(null);

  useEffect(() => {
    let live = true;
    fetch(`/api/import/youtube/search?q=${encodeURIComponent(topic)}`)
      .then(res => (res.ok ? res.json() : null))
      .then(data => {
        if (!live) return;
        const found: FoundSource[] = Array.isArray(data?.items)
          ? data.items.filter((item: FoundSource) => item.kind !== 'playlist').slice(0, SHOWN)
          : [];
        setItems(found);
        onFound?.(found);
      })
      .catch(() => {
        if (!live) return;
        setItems([]);
        onFound?.([]);
      });
    return () => {
      live = false;
    };
  }, [topic, onFound]);

  if (items === null) {
    return (
      <section className={styles.found} aria-label="Sources found" aria-busy="true">
        <p className={styles.foundTitle}>Looking for sources…</p>
        {Array.from({ length: 3 }, (_, i) => <span key={i} className={styles.foundSkeleton} />)}
      </section>
    );
  }
  if (items.length === 0) return null;

  return (
    <section className={styles.found} aria-label="Sources found">
      <p className={styles.foundTitle}>
        {items.length} {items.length === 1 ? 'source' : 'sources'} found
      </p>
      <ul>
        {items.map(item => (
          <li key={item.id}>
            {item.thumbnailUrl && (
              /* eslint-disable-next-line @next/next/no-img-element */
              <img className={styles.foundThumb} src={item.thumbnailUrl} alt="" loading="lazy" referrerPolicy="no-referrer" />
            )}
            <PlaySquare size={20} className={styles.foundIcon} aria-hidden="true" />
            <span className={styles.foundText}>
              <strong>{item.channelTitle || 'YouTube'}</strong>
              <span>{item.title}</span>
            </span>
            <Check size={14} className={styles.foundCheck} aria-label="Ready" />
          </li>
        ))}
      </ul>
    </section>
  );
}
