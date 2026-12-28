'use client';

import { Clock3, Star, X } from 'lucide-react';
import type { QueueOverrides } from '@/src/shared/preferences/contracts';
import styles from './QueuePanel.module.css';

export interface QueueItem {
  chunkId: string;
  title?: string;
  chunkTitle?: string;
  cohortTitle?: string;
  provider?: string;
  thumbnailUrl?: string | null;
}

interface QueuePanelProps {
  items: QueueItem[];
  currentIndex: number;
  overrides: QueueOverrides;
  showWhy?: boolean;
  onSelect: (index: number) => void;
  onTogglePin: (chunkId: string) => void;
  onSnooze: (chunkId: string) => void;
  onSkip: (chunkId: string) => void;
  onOpenTune: () => void;
  onClose: () => void;
}

export function QueuePanel({
  items,
  currentIndex,
  overrides,
  showWhy = true,
  onSelect,
  onTogglePin,
  onSnooze,
  onSkip,
  onOpenTune,
  onClose,
}: QueuePanelProps) {
  const skipped = new Set(overrides.skippedIds);
  const pinned = new Set(overrides.pinnedIds);
  const visible = items
    .map((item, idx) => ({ item, idx }))
    .filter(({ item }) => !skipped.has(item.chunkId))
    .sort((a, b) => {
      if (a.idx === currentIndex) return -1;
      if (b.idx === currentIndex) return 1;
      const ap = pinned.has(a.item.chunkId) ? 0 : 1;
      const bp = pinned.has(b.item.chunkId) ? 0 : 1;
      return ap - bp;
    })
    .slice(0, 8);

  const etaMin = visible.length * 4;

  return (
    <aside className={styles.panel} aria-label="Up next queue">
      <div className={styles.head}>
        <div>
          <h2 className={styles.title}>Up <em>next.</em></h2>
          <small>{visible.length} {visible.length === 1 ? 'piece' : 'pieces'} · ~{etaMin}m total</small>
        </div>
        <button type="button" className={styles.close} aria-label="Close queue" onClick={onClose}>
          <X size={16} aria-hidden="true" />
        </button>
      </div>

      <div className={styles.list}>
        {visible.map(({ item, idx }) => {
          const isNow = idx === currentIndex;
          const isPin = pinned.has(item.chunkId);
          return (
            <div key={item.chunkId} className={`${styles.item} ${isNow ? styles.now : ''}`}>
              <button type="button" className={styles.jump} onClick={() => onSelect(idx)}>
                <div className={styles.thumb}>
                  {item.thumbnailUrl ? <img src={item.thumbnailUrl} alt="" /> : <span>Aa</span>}
                </div>
                <div className={styles.info}>
                  <b>{item.title || item.chunkTitle || 'Untitled piece'}</b>
                  <small>
                    {isNow && (
                      <span className={styles.eq} aria-hidden="true">
                        <i style={{ height: 6 }} />
                        <i style={{ height: 10 }} />
                        <i style={{ height: 7 }} />
                      </span>
                    )}
                    {item.cohortTitle || item.provider || 'Lesson'}{isNow ? ' · Playing' : ''}
                  </small>
                </div>
              </button>
              <div className={styles.acts}>
                <button
                  type="button"
                  className={styles.act}
                  data-on={isPin}
                  aria-label={isPin ? 'Unpin' : 'Pin'}
                  onClick={() => onTogglePin(item.chunkId)}
                >
                  <Star size={14} fill={isPin ? 'currentColor' : 'none'} aria-hidden="true" />
                </button>
                <button
                  type="button"
                  className={styles.act}
                  aria-label="Snooze 1 day"
                  onClick={() => onSnooze(item.chunkId)}
                >
                  <Clock3 size={14} aria-hidden="true" />
                </button>
                {!isNow && (
                  <button
                    type="button"
                    className={styles.act}
                    aria-label="Skip piece"
                    onClick={() => onSkip(item.chunkId)}
                  >
                    <X size={14} aria-hidden="true" />
                  </button>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {showWhy && (
        <div className={styles.why}>
          <b>Why this is next</b>
          <p>“Picked to match your active channel rhythm and recent cohort pace.”</p>
        </div>
      )}

      <button type="button" className={styles.tuneBtn} onClick={onOpenTune}>
        Tune feed
      </button>
    </aside>
  );
}
