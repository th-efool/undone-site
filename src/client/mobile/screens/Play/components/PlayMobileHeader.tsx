'use client';

import React from 'react';
import { Bookmark, ChevronLeft } from 'lucide-react';
import { triggerHaptic } from '@/src/client/utils/haptics';
import type { ChannelId } from '@/src/modules/cohort-builder/shared/curriculum/pedagogicalVector.types';
import { ChannelSelector } from '@/src/modules/cohort/client/play/components/ChannelSelector';
import styles from './PlayMobileHeader.module.css';

export interface PlayMobileHeaderProps {
  activeChannel: ChannelId;
  onChannelSelect: (channel: ChannelId) => void;
  onBack: () => void;
  bookmarked: boolean;
  /** Absent while there is nothing to bookmark. */
  onToggleBookmark?: () => void;
  hidden?: boolean;
}

export const PlayMobileHeader = React.memo(function PlayMobileHeader({
  activeChannel, onChannelSelect, onBack, bookmarked, onToggleBookmark, hidden = false,
}: PlayMobileHeaderProps) {
  return (
    <header className={`${styles.header} ${hidden ? styles.hidden : ''}`} aria-label="Playback Header">
      <button type="button" className={styles.icon} onClick={onBack} aria-label="Go back">
        <ChevronLeft size={32} strokeWidth={1.9} aria-hidden="true" />
      </button>
      <ChannelSelector activeChannel={activeChannel} onChannelSelect={onChannelSelect} isInline showLabel />
      {onToggleBookmark ? (
        <button
          type="button"
          className={styles.icon}
          aria-pressed={bookmarked}
          aria-label={bookmarked ? 'Remove bookmark' : 'Bookmark this moment'}
          onClick={() => { triggerHaptic('light'); onToggleBookmark(); }}
        >
          <Bookmark size={27} strokeWidth={1.9} fill={bookmarked ? 'currentColor' : 'none'} aria-hidden="true" />
        </button>
      ) : <span className={styles.icon} />}
    </header>
  );
});
