'use client';

import React from 'react';
import { Check, ChevronLeft, Tv } from 'lucide-react';
import { SourceIcon } from '@/src/modules/cohort/client/play/components/PlayHeader/SourceIcon';
import type { PlayMeta } from '@/src/modules/cohort/client/play/utils/playMeta';
import styles from './TopLine.module.css';

const AROUND = 2 * Math.PI * 18;

interface TopLineProps {
  onBack: () => void;
  /** Absent while there is nothing on. */
  meta?: PlayMeta;
  completed?: boolean;
  hidden: boolean;
  light: boolean;
}

/** The way back, and what is on: the piece at the left of the line, the episode and how much is done at the right. */
export const TopLine = React.memo(function TopLine({ onBack, meta, completed, hidden, light }: TopLineProps) {
  return (
    <header className={styles.line} aria-label="Playback Header" data-hidden={hidden || undefined} data-light={light || undefined}>
      <button type="button" className={styles.back} onClick={onBack} aria-label="Go back">
        <ChevronLeft size={28} strokeWidth={2} aria-hidden="true" />
      </button>
      {meta && (
        <div className={styles.about}>
          <div className={styles.piece}>
            {/* A reading has its title on the page. */}
            {meta.isReading ? <strong>{meta.title}</strong> : <h1>{meta.title}</h1>}
            <p>
              <span className={styles.source} title={meta.provider}><SourceIcon kind={meta.kind} size={15} /><span className="sr-only">{meta.provider}</span></span>
              <span className={styles.fit}><b>{meta.fit.channelFit}% Channel</b> <i>/</i> {meta.fit.overallFit}% Overall</span>
              <span>{meta.chunkInfo}</span>
              <span>{meta.timeRange}</span>
            </p>
          </div>
          <div className={styles.episode} aria-label={`${meta.percent}% of this feed done. ${meta.episodeCode}${meta.episodeLabel ? `, ${meta.episodeLabel}` : ''}`} role="group">
            <span className={styles.ring}>
              <svg viewBox="0 0 44 44" aria-hidden="true">
                <circle cx="22" cy="22" r="18" />
                <circle cx="22" cy="22" r="18" strokeDasharray={AROUND} strokeDashoffset={AROUND * (1 - meta.percent / 100)} />
              </svg>
              {completed ? <Check size={16} strokeWidth={2.6} aria-label="Completed" /> : <Tv size={15} aria-hidden="true" />}
            </span>
            <span className={styles.where}><strong>{meta.episodeCode}</strong><span>{meta.episodeLabel}</span></span>
          </div>
        </div>
      )}
    </header>
  );
});
