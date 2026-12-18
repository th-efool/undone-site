'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowRight, Bookmark, BookOpen, Check, ChevronLeft, Headphones, Loader2, Pause, PlayCircle, RotateCcw, Type,
} from 'lucide-react';
import type { FeedItem } from '@/src/modules/feed-home/shared/feed/feedEngine.types';
import { readingMinutes } from '@/src/modules/cohort-builder/shared/cohort-builder/reading-format';
import type { UsePlaybackResult } from '../../hooks/usePlayback';
import { useReadAloud } from '../../hooks/useReadAloud';
import { READING_SCALES, useReadingPrefs, type ReadingTheme } from '../../hooks/useReadingPrefs';
import { ReadingArticle, articleBlocks, readingTitle, themeClass } from '../ReadingSurface';
import styles from './ReadingMode.module.css';

const isReading = (item: FeedItem) => Boolean(item.content) && item.lessonType !== 'video' && !item.lessonVideoId;

function itemLabel(item: FeedItem): { title: string; meta: string; video: boolean; thumb: string | null } {
  if (isReading(item)) return { title: readingTitle(item), meta: `${readingMinutes(item.content!.text)} min read`, video: false, thumb: null };
  const thumb = item.lessonThumbnail || (item.lessonVideoId ? `https://i.ytimg.com/vi/${item.lessonVideoId}/mqdefault.jpg` : null);
  return { title: item.chunkTitle || item.lessonTitle, meta: `Video${item.chunkDuration ? ` · ${item.chunkDuration}` : ''}`, video: true, thumb };
}

const THEMES: Array<{ id: ReadingTheme; label: string }> = [
  { id: 'dark', label: 'Dark' }, { id: 'paper', label: 'Paper' }, { id: 'light', label: 'Light' },
];

/** Desktop reading experience: lesson outline, a full-height article, and what comes next in the feed. */
export function ReadingMode({ playback }: { playback: UsePlaybackResult }) {
  const item = playback.activeItem!;
  const { prefs, update } = useReadingPrefs();
  const title = readingTitle(item);
  const blocks = useMemo(() => articleBlocks(item, title), [item, title]);
  const minutes = readingMinutes(item.content?.text ?? '');
  const speech = useReadAloud(blocks, item.chunkId);
  const scrollRef = useRef<HTMLElement>(null);
  const [progress, setProgress] = useState(0);
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);
  const completed = playback.isChunkCompleted?.(item.chunkId) ?? false;

  useEffect(() => {
    document.body.dataset.readingMode = 'true';
    return () => { delete document.body.dataset.readingMode; };
  }, []);

  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    el.scrollTop = 0;
    setProgress(0);
    el.focus({ preventScroll: true });
  }, [item.chunkId]);

  // Follow the block being read aloud.
  useEffect(() => {
    if (speech.index === null) return;
    scrollRef.current?.querySelector(`[data-block="${speech.index}"]`)?.scrollIntoView({ block: 'center', behavior: 'smooth' });
  }, [speech.index]);

  useEffect(() => {
    if (!menuOpen) return;
    const close = (e: MouseEvent | KeyboardEvent) => {
      if (e instanceof KeyboardEvent ? e.key === 'Escape' : !menuRef.current?.contains(e.target as Node)) setMenuOpen(false);
    };
    document.addEventListener('mousedown', close);
    document.addEventListener('keydown', close);
    return () => { document.removeEventListener('mousedown', close); document.removeEventListener('keydown', close); };
  }, [menuOpen]);

  const onScroll = useCallback(() => {
    const el = scrollRef.current;
    if (!el) return;
    const max = el.scrollHeight - el.clientHeight;
    setProgress(max <= 0 ? 1 : Math.min(1, el.scrollTop / max));
  }, []);

  // Sections of this lesson seen in this session. Completed sections leave the feed queue,
  // so remember them to keep the outline whole.
  const seen = useRef(new Map<string, FeedItem>());
  const outline = useMemo(() => {
    for (const feedItem of playback.feedItems) {
      if (feedItem.lessonId === item.lessonId && feedItem.cohortId === item.cohortId) seen.current.set(feedItem.chunkId, feedItem);
    }
    seen.current.set(item.chunkId, item);
    return [...seen.current.values()]
      .filter(section => section.lessonId === item.lessonId && section.cohortId === item.cohortId)
      .sort((a, b) => a.chunkOrder - b.chunkOrder);
  }, [playback.feedItems, item]);

  // Swipe: touch/pen drags and trackpad horizontal swipes move through the feed.
  // Mouse drags are left alone so text can be selected.
  const swipeStart = useRef<{ x: number; y: number } | null>(null);
  const wheelX = useRef({ sum: 0, locked: false, timer: 0 });
  const go = useCallback((dir: 1 | -1) => {
    speech.stop();
    if (dir > 0 && playback.hasNext) playback.nextChunk();
    else if (dir < 0 && playback.hasPrevious) playback.previousChunk();
  }, [playback, speech]);
  const onPointerDown = (e: React.PointerEvent) => { swipeStart.current = e.pointerType === 'mouse' ? null : { x: e.clientX, y: e.clientY }; };
  const onPointerUp = (e: React.PointerEvent) => {
    const start = swipeStart.current; swipeStart.current = null;
    if (!start) return;
    const dx = e.clientX - start.x, dy = e.clientY - start.y;
    if (Math.abs(dx) > 70 && Math.abs(dx) > Math.abs(dy) * 1.8) go(dx < 0 ? 1 : -1);
  };
  const onWheel = (e: React.WheelEvent) => {
    if (Math.abs(e.deltaX) <= Math.abs(e.deltaY)) return;
    const w = wheelX.current;
    window.clearTimeout(w.timer);
    w.timer = window.setTimeout(() => { w.sum = 0; w.locked = false; }, 220);
    if (w.locked) return;
    w.sum += e.deltaX;
    if (Math.abs(w.sum) > 120) { w.locked = true; go(w.sum > 0 ? 1 : -1); }
  };

  const queue = playback.feedItems.slice(playback.currentIndex + 1, playback.currentIndex + 4);
  const minutesLeft = Math.max(1, Math.ceil(minutes * (1 - progress)));
  const totalSections = item.totalChunksInLesson ?? outline.length;

  const jumpTo = (chunkId: string) => {
    const index = playback.feedItems.findIndex(feedItem => feedItem.chunkId === chunkId);
    if (index >= 0) playback.goToIndex(index);
  };

  const primary = completed
    ? { label: playback.hasNext ? 'Next' : 'Done', icon: playback.hasNext ? <ArrowRight size={16} /> : <Check size={16} />, disabled: !playback.hasNext, run: playback.nextChunk }
    : {
      label: playback.completionPending ? 'Saving' : playback.completionError ? 'Retry' : playback.hasNext ? 'Complete & next' : 'Complete',
      icon: playback.completionPending ? <Loader2 size={16} className={styles.spin} /> : playback.completionError ? <RotateCcw size={16} /> : playback.hasNext ? <ArrowRight size={16} /> : <Check size={16} />,
      disabled: playback.completionPending,
      run: () => { speech.stop(); void playback.completeActiveChunk(); },
    };

  return (
    <div
      className={`${styles.mode} ${themeClass[prefs.theme]}`}
      style={{ ['--r-scale' as string]: READING_SCALES[prefs.size] }}
      onPointerDown={onPointerDown}
      onPointerUp={onPointerUp}
      onPointerCancel={() => { swipeStart.current = null; }}
      onWheel={onWheel}
    >
      <div className={styles.progressTrack} aria-hidden="true">
        <div className={styles.progressFill} style={{ transform: `scaleX(${progress})` }} />
      </div>

      <nav className={styles.outline} aria-label="Sections in this lesson">
        <p className={styles.kicker}>{item.cohortTitle}</p>
        <p className={styles.lessonName}>{item.lessonTitle}</p>
        <ol>
          {outline.map(section => {
            const current = section.chunkId === item.chunkId;
            const done = playback.isChunkCompleted?.(section.chunkId) ?? false;
            const reachable = playback.feedItems.some(feedItem => feedItem.chunkId === section.chunkId);
            return (
              <li key={section.chunkId}>
                <button
                  type="button"
                  className={`${styles.section} ${current ? styles.sectionCurrent : ''} ${done ? styles.sectionDone : ''}`}
                  aria-current={current ? 'step' : undefined}
                  disabled={current || !reachable}
                  onClick={() => jumpTo(section.chunkId)}
                >
                  <span className={styles.sectionMark} aria-hidden="true">{done ? <Check size={13} /> : null}</span>
                  <span>{isReading(section) ? readingTitle(section) : section.chunkTitle}</span>
                </button>
              </li>
            );
          })}
        </ol>
        {totalSections > outline.length && (
          <p className={styles.more}>{totalSections - outline.length} more {totalSections - outline.length === 1 ? 'section' : 'sections'} later in your feed</p>
        )}
      </nav>

      <aside className={styles.queue} aria-label="Up next in your feed">
        <p className={styles.kicker}>Up next</p>
        {queue.length === 0 ? (
          <p className={styles.queueEmpty}>This is the last piece queued right now. Finish it and we&apos;ll find what&apos;s next.</p>
        ) : queue.map((next, i) => {
          const label = itemLabel(next);
          return (
            <button key={next.chunkId} type="button" className={`${styles.card} ${i === 0 ? styles.cardFirst : ''}`}
              onClick={() => playback.goToIndex(playback.currentIndex + 1 + i)}>
              <span className={styles.thumb} aria-hidden="true">
                {label.thumb ? <img src={label.thumb} alt="" loading="lazy" /> : <BookOpen size={16} />}
                {label.video && <PlayCircle size={16} className={styles.thumbPlay} />}
              </span>
              <span className={styles.cardText}>
                <span className={styles.cardTitle}>{label.title}</span>
                <span className={styles.cardMeta}>{label.meta}{next.cohortId !== item.cohortId ? ` · ${next.cohortTitle}` : ''}</span>
              </span>
            </button>
          );
        })}
      </aside>

      <main ref={scrollRef} className={styles.scroll} data-reading-scroll="" tabIndex={0} onScroll={onScroll} aria-label="Lesson reading">
        <div className={styles.column}>
          <p className={styles.meta}>
            <BookOpen size={13} aria-hidden="true" /> Reading · {minutes} min
            <span aria-hidden="true">·</span>
            <span>{progress >= 0.98 ? 'Finished' : `${minutesLeft} min left`}</span>
            {totalSections > 1 && <><span aria-hidden="true">·</span><span>Section {item.chunkOrder + 1} of {totalSections}</span></>}
          </p>
          <ReadingArticle item={item} title={title} blocks={blocks} speakingIndex={speech.index} />
          <div className={styles.endSpace} aria-hidden="true" />
        </div>
      </main>


      <div className={styles.dock} role="toolbar" aria-label="Reading controls">
        <button type="button" className={styles.iconBtn} onClick={playback.previousChunk} disabled={!playback.hasPrevious} aria-label="Previous piece" title="Previous">
          <ChevronLeft size={18} />
        </button>
        {speech.supported && (
          <div className={styles.listenGroup}>
            <button type="button" className={`${styles.pill} ${speech.speaking ? styles.pillActive : ''}`} onClick={speech.toggle}
              aria-pressed={speech.speaking} aria-label={speech.speaking ? 'Stop reading aloud' : 'Read aloud'}>
              {speech.speaking ? <Pause size={15} /> : <Headphones size={15} />}
              {speech.speaking ? 'Listening' : 'Listen'}
            </button>
            {speech.speaking && (
              <button type="button" className={styles.rate} onClick={speech.cycleRate} aria-label={`Reading speed ${speech.rate}x`}>{speech.rate}×</button>
            )}
          </div>
        )}
        <div className={styles.menuWrap} ref={menuRef}>
          <button type="button" className={`${styles.pill} ${menuOpen ? styles.pillOn : ''}`} onClick={() => setMenuOpen(open => !open)}
            aria-expanded={menuOpen} aria-haspopup="dialog" aria-label="Text size and theme">
            <Type size={15} /> Aa
          </button>
          {menuOpen && (
            <div className={styles.menu} role="dialog" aria-label="Reading appearance">
              <p className={styles.menuLabel}>Text size</p>
              <div className={styles.sizeRow}>
                <button type="button" onClick={() => update({ size: Math.max(0, prefs.size - 1) as 0 | 1 | 2 | 3 })} disabled={prefs.size === 0} aria-label="Smaller text">A−</button>
                <span aria-live="polite">{Math.round(READING_SCALES[prefs.size] * 100)}%</span>
                <button type="button" onClick={() => update({ size: Math.min(3, prefs.size + 1) as 0 | 1 | 2 | 3 })} disabled={prefs.size === 3} aria-label="Larger text">A+</button>
              </div>
              <p className={styles.menuLabel}>Theme</p>
              <div className={styles.themeRow}>
                {THEMES.map(theme => (
                  <button key={theme.id} type="button" className={`${styles.swatch} ${themeClass[theme.id]} ${prefs.theme === theme.id ? styles.swatchOn : ''}`}
                    onClick={() => update({ theme: theme.id })} aria-pressed={prefs.theme === theme.id}>
                    <span className={styles.swatchFace}>Aa</span>
                    {theme.label}
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
        <button type="button" className={`${styles.iconBtn} ${playback.bookmarked ? styles.iconOn : ''}`} onClick={playback.toggleBookmark}
          aria-pressed={playback.bookmarked} aria-label={playback.bookmarked ? 'Remove bookmark' : 'Bookmark'} title="Bookmark">
          <Bookmark size={17} fill={playback.bookmarked ? 'currentColor' : 'none'} />
        </button>
        <button type="button" className={`${styles.primary} ${completed ? styles.primaryDone : ''}`} onClick={primary.run} disabled={primary.disabled}
          title={playback.completionError ?? undefined}>
          {primary.label} {primary.icon}
        </button>
      </div>
    </div>
  );
}
