'use client';

import React, { useEffect, useRef } from 'react';
import { BookOpen, Check } from 'lucide-react';
import { triggerHaptic } from '@/src/client/utils/haptics';
import { readingTitle } from '@/src/modules/cohort/client/play/components/ReadingSurface';
import type { UsePlaybackResult } from '@/src/modules/cohort/client/play/hooks/usePlayback';
import { isReadingItem } from '@/src/modules/cohort/client/play/utils/playMeta';
import { resolveItemThumbnail } from '@/src/modules/cohort/client/play/utils/thumbnailResolver';
import { SidePanel } from './SidePanel';
import styles from './QueueView.module.css';

/** Everything in this feed, with the piece that is on in view. Tapping one plays it and leaves the list open. */
export function QueueView({ playback, onClose }: { playback: UsePlaybackResult; onClose: () => void }) {
  const { feedItems, currentIndex, itemStatuses } = playback;
  const now = useRef<HTMLButtonElement>(null);
  useEffect(() => { now.current?.scrollIntoView?.({ block: 'center' }); }, []);
  return (
    <SidePanel title="Up next" label="Up next queue" onClose={onClose}>
      <ol className={styles.queue}>
        {feedItems.map((item, index) => {
          const title = readingTitle(item);
          const current = index === currentIndex;
          return (
            <li key={item.chunkId || index}>
              <button
                ref={current ? now : undefined}
                type="button"
                aria-current={current ? 'true' : undefined}
                aria-label={`Go to moment ${index + 1}: ${title}`}
                onClick={() => { triggerHaptic('light'); if (!current) playback.goToIndex(index); }}
              >
                <span className={styles.cover}>
                  {isReadingItem(item)
                    ? <BookOpen size={18} aria-hidden="true" />
                    // eslint-disable-next-line @next/next/no-img-element -- the video's own small still
                    : <img src={resolveItemThumbnail(item, index)} alt="" loading="lazy" draggable={false} />}
                  {itemStatuses[index] === 'completed' && <i><Check size={13} strokeWidth={3} aria-label="Completed" /></i>}
                </span>
                <span className={styles.text}>
                  <strong>{title}</strong>
                  <small>{current ? 'Playing now' : item.lessonTitle !== title ? item.lessonTitle : item.cohortTitle}</small>
                </span>
              </button>
            </li>
          );
        })}
      </ol>
    </SidePanel>
  );
}
