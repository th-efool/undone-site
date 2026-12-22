'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ChevronRight, Headphones, MoreHorizontal, Pause } from 'lucide-react';
import { triggerHaptic } from '@/src/client/utils/haptics';
import { readingMinutes } from '@/src/modules/cohort-builder/shared/cohort-builder/reading-format';
import type { UsePlaybackResult } from '@/src/modules/cohort/client/play/hooks/usePlayback';
import { useReadAloud } from '@/src/modules/cohort/client/play/hooks/useReadAloud';
import { READING_SCALES, type ReadingPrefs } from '@/src/modules/cohort/client/play/hooks/useReadingPrefs';
import { ReadingArticle, articleBlocks, readingTitle } from '@/src/modules/cohort/client/play/components/ReadingSurface';
import { useMomentGestures } from '../hooks/useMomentGestures';
import { PrimaryAction, type PrimaryActionProps } from './PrimaryAction';
import styles from './ReadingView.module.css';

interface ReadingViewProps {
  playback: UsePlaybackResult;
  prefs: ReadingPrefs;
  primary: PrimaryActionProps;
  chromeHidden: boolean;
  onChromeHidden: (hidden: boolean) => void;
  onOpenAppearance: () => void;
  onOpenTools: () => void;
}

export function ReadingView({
  playback, prefs, primary, chromeHidden, onChromeHidden, onOpenAppearance, onOpenTools,
}: ReadingViewProps) {
  const item = playback.activeItem;
  const { lesson } = playback;
  const title = readingTitle(item);
  const blocks = useMemo(() => articleBlocks(item, title), [item, title]);
  const speech = useReadAloud(blocks, item.chunkId);
  const nextItem = playback.feedItems[playback.currentIndex + 1];
  const scrollRef = useRef<HTMLElement>(null);
  const progressRef = useRef<HTMLDivElement>(null);
  const lastTop = useRef(0);
  const [turn, setTurn] = useState<'next' | 'prev' | null>(null);

  const onScroll = () => {
    const el = scrollRef.current;
    if (!el) return;
    const max = el.scrollHeight - el.clientHeight;
    if (progressRef.current) progressRef.current.style.transform = `scaleX(${max > 0 ? Math.min(1, Math.max(0, el.scrollTop / max)) : 1})`;
    const moved = el.scrollTop - lastTop.current;
    if (Math.abs(moved) < 8) return;
    lastTop.current = el.scrollTop;
    // The controls come back on the way up and at the end, where "Got it" is needed.
    onChromeHidden(moved > 0 && el.scrollTop > 80 && max - el.scrollTop > 120 && !speech.speaking);
  };

  useEffect(() => {
    if (scrollRef.current) scrollRef.current.scrollTop = 0;
    lastTop.current = 0;
    onChromeHidden(false);
    onScroll();
    return () => onChromeHidden(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only a new moment resets the page
  }, [item.chunkId]);

  // Follow the block being read aloud.
  useEffect(() => {
    if (speech.index === null) return;
    onChromeHidden(false);
    scrollRef.current?.querySelector(`[data-block="${speech.index}"]`)?.scrollIntoView({ block: 'center', behavior: 'smooth' });
  }, [speech.index, onChromeHidden]);

  const go = (direction: 'next' | 'prev') => {
    if (!(direction === 'next' ? playback.hasNext : playback.hasPrevious)) return;
    triggerHaptic('medium');
    setTurn(direction);
    if (direction === 'next') playback.nextChunk();
    else playback.previousChunk();
  };
  const gestures = useMomentGestures({ horizontalOnly: true, onNext: () => go('next'), onPrev: () => go('prev') });

  return (
    <div
      className={styles.view}
      data-reading-theme={prefs.theme}
      style={{ ['--r-scale' as string]: READING_SCALES[prefs.size] }}
      {...gestures}
    >
      <div className={styles.progress} aria-hidden="true"><div ref={progressRef} /></div>

      <article ref={scrollRef} className={styles.scroll} data-reading-scroll="" tabIndex={0} onScroll={onScroll} aria-label="Lesson reading">
        <div key={item.chunkId} className={`${styles.column} ${turn ? styles[turn] : ''}`}>
          <p className={styles.meta}>
            <span>Section {lesson.currentChunk} of {lesson.totalChunks}</span>
            <span>{readingMinutes(item.content?.text ?? '')} min read</span>
          </p>
          <ReadingArticle item={item} title={title} blocks={blocks} speakingIndex={speech.index} />
        </div>
        {nextItem && (
          <button type="button" className={styles.upNext} onClick={() => go('next')}>
            <span><small>Next</small>{readingTitle(nextItem)}</span>
            <ChevronRight size={22} aria-hidden="true" />
          </button>
        )}
      </article>

      <div className={`${styles.bar} ${chromeHidden ? styles.barHidden : ''}`} role="toolbar" aria-label="Reading controls" onFocus={() => onChromeHidden(false)}>
        {primary.status === 'error' && <p className={styles.problem} role="alert">Your progress was not saved.</p>}
        {speech.supported && (
          <button
            type="button"
            className={`${styles.tool} ${styles.listen} ${speech.speaking ? styles.speaking : ''}`}
            aria-pressed={speech.speaking}
            aria-label={speech.speaking ? 'Stop reading aloud' : 'Read aloud'}
            onClick={() => { triggerHaptic('light'); speech.toggle(); }}
          >
            {speech.speaking ? <Pause size={20} fill="currentColor" strokeWidth={0} aria-hidden="true" /> : <Headphones size={21} aria-hidden="true" />}
          </button>
        )}
        {speech.speaking ? (
          <button type="button" className={styles.tool} onClick={speech.cycleRate} aria-label={`Reading speed ${speech.rate}x`}>{speech.rate}x</button>
        ) : (
          <button type="button" className={`${styles.tool} ${styles.appearance}`} onClick={onOpenAppearance} aria-haspopup="dialog" aria-label="Text size and theme">Aa</button>
        )}
        <button type="button" className={styles.tool} onClick={onOpenTools} aria-haspopup="dialog" aria-label="Playback tools and options">
          <MoreHorizontal size={22} aria-hidden="true" />
        </button>
        <PrimaryAction {...primary} />
      </div>
    </div>
  );
}
