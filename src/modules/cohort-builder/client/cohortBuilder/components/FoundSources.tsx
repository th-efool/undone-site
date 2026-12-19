'use client';

import React, { useEffect, useState } from 'react';
import { ArrowRight, Check, PlaySquare } from 'lucide-react';
import type { YouTubeSearchItem } from '@/src/app/api/import/youtube/search/route';
import styles from './RecommendationResults.module.css';

export type FoundSource = YouTubeSearchItem;

const SHOWN = 4;

/** Free material we found for the goal, ready to build from in one tap. */
export function FoundSources({
  topic,
  onBuild,
  onFound,
  joinable = 0,
}: {
  topic: string;
  /** Existing cohorts shown above; the note only offers joining when there is one. */
  joinable?: number;
  onBuild: (items: FoundSource[]) => Promise<boolean>;
  onFound?: (count: number) => void;
}) {
  const [items, setItems] = useState<FoundSource[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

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
        onFound?.(found.length);
      })
      .catch(() => live && setItems([]));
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

  const build = async () => {
    setBusy(true);
    setError(null);
    const ok = await onBuild(items);
    if (!ok) {
      setError("We couldn't start building. Please try again.");
      setBusy(false);
    }
  };

  return (
    <section className={styles.found} aria-label="Sources found">
      <p className={styles.foundTitle}>
        {items.length} {items.length === 1 ? 'source' : 'sources'} found
      </p>
      <ul>
        {items.map(item => (
          <li key={item.id}>
            <PlaySquare size={18} className={styles.foundIcon} aria-hidden="true" />
            <strong>{item.channelTitle || 'YouTube'}</strong>
            <span>{item.title}</span>
            <Check size={14} className={styles.foundCheck} aria-label="Ready" />
          </li>
        ))}
      </ul>
      {error && <p role="alert" className={styles.status}>{error}</p>}
      <div className={styles.foundActions}>
        <button type="button" className={styles.buildBtn} onClick={() => void build()} disabled={busy}>
          {busy ? 'Starting…' : 'Build my quest'} <ArrowRight size={16} aria-hidden="true" />
        </button>
        <span className={styles.foundNote} aria-hidden="true">
          {joinable > 0
            ? `or join ${joinable === 1 ? 'the one' : 'one'} above in a tap`
            : `cut into 60–240 s moments`}
        </span>
      </div>
    </section>
  );
}
