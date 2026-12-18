'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowRight, Check } from 'lucide-react';
import type { FeedItem } from '@/src/modules/feed-home/shared/feed/feedEngine.types';
import {
  isPlaceholderTitle,
  parseReadingBlocks,
  readingMinutes,
  type ReadingBlock,
} from '@/src/modules/cohort-builder/shared/cohort-builder/reading-format';
import type { ReadingTheme } from '../hooks/useReadingPrefs';
import styles from './ReadingSurface.module.css';

/** Title shown for a reading item: its own title unless it is a "Part N" placeholder. */
export function readingTitle(item: FeedItem): string {
  if (!isPlaceholderTitle(item.chunkTitle)) return item.chunkTitle;
  const heading = item.content ? parseReadingBlocks(item.content.text).find(b => b.kind === 'heading') : undefined;
  return heading?.kind === 'heading' ? heading.text : item.lessonTitle || item.chunkTitle;
}

/** Article blocks without the opening heading that the title already shows. */
export function articleBlocks(item: FeedItem, title: string): ReadingBlock[] {
  const parsed = parseReadingBlocks(item.content?.text ?? '');
  return parsed[0]?.kind === 'heading' && parsed[0].text === title ? parsed.slice(1) : parsed;
}

export const themeClass: Record<ReadingTheme, string> = {
  dark: styles.themeDark,
  paper: styles.themePaper,
  light: styles.themeLight,
};

/** The readable article itself: title, blocks, and the block being read aloud. */
export function ReadingArticle({ item, title, blocks, speakingIndex = null }: {
  item: FeedItem; title: string; blocks: ReadingBlock[]; speakingIndex?: number | null;
}) {
  const firstParagraph = blocks.findIndex(b => b.kind === 'paragraph');
  return (
    <div className={styles.article}>
      <h1 className={styles.title}>{title}</h1>
      {item.content?.contentOrigin === 'ai' && (
        <p className={styles.notice}>Written by AI from your sources.</p>
      )}
      {blocks.map((block, index) => {
        const speaking = index === speakingIndex ? styles.speaking : '';
        if (block.kind === 'heading') {
          const cls = `${block.level <= 2 ? styles.h2 : styles.h3} ${speaking}`;
          return block.level <= 2
            ? <h2 key={index} data-block={index} className={cls}>{block.text}</h2>
            : <h3 key={index} data-block={index} className={cls}>{block.text}</h3>;
        }
        if (block.kind === 'list') {
          return <ul key={index} data-block={index} className={`${styles.list} ${speaking}`}>{block.items.map((li, i) => <li key={i}>{li}</li>)}</ul>;
        }
        return <p key={index} data-block={index} className={`${index === firstParagraph ? styles.lead : styles.paragraph} ${speaking}`}>{block.text}</p>;
      })}
      {!!item.content?.limitations.length && (
        <details className={styles.limitations}>
          <summary>About this source</summary>
          <ul>{item.content.limitations.map((limitation, index) => <li key={index}>{limitation}</li>)}</ul>
        </details>
      )}
    </div>
  );
}

interface ReadingSurfaceProps {
  item: FeedItem;
  nextItem?: FeedItem | null;
  pending: boolean;
  error: string | null;
  completed?: boolean;
  onComplete: () => void;
}

/** Compact reader used by the mobile player, which supplies its own chrome. */
export function ReadingSurface({ item, nextItem, pending, error, completed = false, onComplete }: ReadingSurfaceProps) {
  const scrollRef = useRef<HTMLElement>(null);
  const [progress, setProgress] = useState(0);
  const title = readingTitle(item);
  const blocks = useMemo(() => articleBlocks(item, title), [item, title]);
  const minutes = readingMinutes(item.content?.text ?? '');

  useEffect(() => {
    const el = scrollRef.current;
    if (el) el.scrollTop = 0;
    setProgress(0);
  }, [item.chunkId]);

  const onScroll = () => {
    const el = scrollRef.current;
    if (!el) return;
    const max = el.scrollHeight - el.clientHeight;
    setProgress(max <= 0 ? 1 : Math.min(1, el.scrollTop / max));
  };

  return (
    <article ref={scrollRef} aria-label="Lesson reading" data-reading-scroll="" tabIndex={0}
      className={`${styles.surface} ${styles.themeDark}`} onScroll={onScroll}>
      <div className={styles.progressTrack} aria-hidden="true">
        <div className={styles.progressFill} style={{ transform: `scaleX(${progress})` }} />
      </div>
      <div className={styles.column}>
        <p className={styles.meta}>Reading · {minutes} min</p>
        <ReadingArticle item={item} title={title} blocks={blocks} />
        <div className={styles.finish}>
          {nextItem && <p className={styles.upNext}><span>Up next</span> {nextItem.content ? readingTitle(nextItem) : nextItem.chunkTitle}</p>}
          {error && <p role="alert" className={styles.error}>{error}</p>}
          {completed ? (
            <p className={styles.done}><Check size={16} aria-hidden="true" /> Done</p>
          ) : (
            <button type="button" className={styles.cta} disabled={pending} onClick={onComplete}>
              {pending ? 'Saving…' : error ? 'Try again' : nextItem ? <>Complete &amp; continue <ArrowRight size={16} aria-hidden="true" /></> : <>Mark complete <Check size={16} aria-hidden="true" /></>}
            </button>
          )}
        </div>
      </div>
    </article>
  );
}
