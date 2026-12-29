'use client';

import React from 'react';
import type { UsePlaybackResult } from '../../hooks/usePlayback';
import { Tv } from 'lucide-react';
import { playMeta } from '../../utils/playMeta';
import { SourceIcon } from './SourceIcon';
import styles from './PlayHeader.module.css';

interface PlayHeaderProps {
  playback: UsePlaybackResult;
  onOpenChannelSelector?: () => void;
}

export function PlayHeader({ playback }: PlayHeaderProps) {
  const { currentIndex, feedItems, activeItem, goToIndex } = playback;
  if (!activeItem) return null;
  const isFieldLoading = Boolean(playback.feedLoading);
  const {
    title: headerTitle, provider, kind, fit: fitScores, chunkInfo, timeRange, episodeCode, episodeLabel, percent: courseProgressPercent,
  } = playMeta(playback);

  // Circular ring SVG constants (r = 18, circumference = 2 * π * 18 ≈ 113.1)
  const radius = 18;
  const circumference = 2 * Math.PI * radius;
  const strokeDashoffset = circumference - (courseProgressPercent / 100) * circumference;

  // Top capsule window (calibrated sliding window of up to 8 capsules to prevent layout overflow)
  const totalCapsules = Math.max(feedItems.length, isFieldLoading ? 4 : 1);
  const maxVisibleCapsules = 8;
  let startIdx = 0;
  let endIdx = totalCapsules;
  if (totalCapsules > maxVisibleCapsules) {
    const half = Math.floor(maxVisibleCapsules / 2);
    startIdx = Math.max(0, Math.min(currentIndex - half, totalCapsules - maxVisibleCapsules));
    endIdx = startIdx + maxVisibleCapsules;
  }
  const capsuleIndices = Array.from({ length: endIdx - startIdx }, (_, i) => startIdx + i);

  return (
    <header className={styles.headerContainer} aria-label="Playback Header">
      {/* 1. Feed Position Capsules near the top */}
      <nav className={styles.capsulesRow} aria-label="Feed item positions">
        {capsuleIndices.map((idx) => {
          const isActive = idx === currentIndex;
          const isCompleted = playback.isChunkCompleted ? playback.isChunkCompleted(feedItems[idx]?.chunkId) : false;

          return (
            <button
              key={idx}
              type="button"
              className={`${styles.capsule} ${isActive ? styles.capsuleActive : isCompleted ? styles.capsuleCompleted : ''}`}
              onClick={() => goToIndex(idx)}
              aria-label={`Jump to lesson ${idx + 1}`}
              aria-current={isActive ? 'step' : undefined}
            />
          );
        })}
      </nav>

      {/* 2. Metadata Section & Episode Block */}
      <div className={styles.headerContent}>
        {/* Left Section: Lesson Title, Provider, Chunk order & relative duration */}
        <div className={styles.metadataSection}>
          <h1 className={styles.lessonTitle} title={headerTitle}>
            {headerTitle}
          </h1>
          <div className={styles.subtitleRow}>
            <span className={styles.providerBadge}>
              <SourceIcon kind={kind} />
              <span>{provider}</span>
            </span>
            <span className={styles.dotSeparator}>•</span>
            <span
              className={styles.fitScoreBadge}
              title={`Recommendation Fit: ${fitScores.channelFit}% channel match, ${fitScores.overallFit}% overall curriculum match`}
              data-testid="fit-score-badge"
            >
              <span className={styles.fitScoreChannel}>{fitScores.channelFit}% Channel</span>
              <span className={styles.fitScoreSlash}>/</span>
              <span className={styles.fitScoreOverall}>{fitScores.overallFit}% Overall</span>
            </span>
            <span className={styles.dotSeparator}>•</span>
            <span>{chunkInfo}</span>
            <span className={styles.dotSeparator}>•</span>
            <span>{timeRange}</span>
          </div>
        </div>

        {/* Thin hairline divider */}
        <div className={styles.divider} aria-hidden="true" />

        {/* Right Section: Circular progress ring & Season/Episode values */}
        <div
          className={styles.episodeBlock}
          aria-label={episodeLabel ? `Course Progress: ${episodeCode}, ${episodeLabel}` : `Course Progress: ${episodeCode}`}
        >
          <div className={styles.progressRingContainer}>
            <svg className={styles.progressRingSvg} viewBox="0 0 44 44">
              <circle
                className={styles.progressRingTrack}
                cx="22"
                cy="22"
                r={radius}
                strokeWidth="3"
              />
              <circle
                className={styles.progressRingIndicator}
                cx="22"
                cy="22"
                r={radius}
                strokeWidth="3.5"
                strokeDasharray={circumference}
                strokeDashoffset={strokeDashoffset}
              />
            </svg>
            <div className={styles.ringCenterIcon}>
              <Tv size={16} />
            </div>
          </div>

          <div className={styles.episodeText}>
            <span className={styles.episodeCode}>{episodeCode}</span>
            {episodeLabel && <span className={styles.episodeLabel}>{episodeLabel}</span>}
          </div>
        </div>
      </div>
    </header>
  );
}
