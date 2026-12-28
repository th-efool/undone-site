'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowRight, Bookmark, Check, ChevronLeft, Headphones, TextCursor, Loader2, Mic, NotebookText, Pause, Pencil, RotateCcw, Type,
} from 'lucide-react';
import type { UsePlaybackResult } from '../../hooks/usePlayback';
import { useReadAloud } from '../../hooks/useReadAloud';
import { READING_SCALES, useReadingPrefs, type ReadingTheme } from '../../hooks/useReadingPrefs';
import type { CaptureTools } from '@/src/modules/notes/shared/capture/useLessonCapture';
import { PlayHeader } from '../PlayHeader/PlayHeader';
import { ReadingArticle, articleBlocks, readingTitle, themeClass } from '../ReadingSurface';
import styles from './ReadingMode.module.css';

const THEMES: Array<{ id: ReadingTheme; label: string }> = [
  { id: 'dark', label: 'Dark' }, { id: 'paper', label: 'Paper' }, { id: 'light', label: 'Light' },
];

/** Desktop reading experience: lesson outline, a full-height article, and what comes next in the feed. */
export function ReadingMode({ playback, tools }: { playback: UsePlaybackResult; tools: CaptureTools }) {
  const item = playback.activeItem!;
  const { prefs, update } = useReadingPrefs();
  const title = readingTitle(item);
  const blocks = useMemo(() => articleBlocks(item, title), [item, title]);
  const speech = useReadAloud(blocks, item.chunkId);
  const scrollRef = useRef<HTMLElement>(null);
  const [progress, setProgress] = useState(0);
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);
  const completed = playback.isChunkCompleted?.(item.chunkId) ?? false;
  const [prevCount, setPrevCount] = useState(tools.count);
  const [bumpSeq, setBumpSeq] = useState(0);
  if (tools.count !== prevCount) {
    setPrevCount(tools.count);
    if (tools.count > prevCount) setBumpSeq((n) => n + 1);
  }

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

  // Swipe: touch/pen drags and trackpad horizontal swipes move through the feed.
  // Mouse drags are left alone so text can be selected.
  const swipeStart = useRef<{ x: number; y: number; t: number } | null>(null);
  const wheelX = useRef({ sum: 0, locked: false, timer: 0 });
  const go = useCallback((dir: 1 | -1) => {
    speech.stop();
    if (dir > 0 && playback.hasNext) playback.nextChunk();
    else if (dir < 0 && playback.hasPrevious) playback.previousChunk();
  }, [playback, speech]);
  // Pointer: a horizontal drag swipes; a tap in the margins beside the article steps back/forward.
  // With text selection on, a mouse drag that selected text stays a selection.
  const onPointerDown = (e: React.PointerEvent) => {
    swipeStart.current = e.button === 0 ? { x: e.clientX, y: e.clientY, t: performance.now() } : null;
  };
  const onPointerUp = (e: React.PointerEvent) => {
    const start = swipeStart.current; swipeStart.current = null;
    if (!start) return;
    const target = e.target as HTMLElement;
    if (target.closest('button, a, input, [role="toolbar"], [role="dialog"], aside, header')) return;
    const dx = e.clientX - start.x, dy = e.clientY - start.y;
    const selected = Boolean(window.getSelection()?.toString().trim());
    if (Math.abs(dx) < 8 && Math.abs(dy) < 8) {
      // Tap: only in the empty margins, never on the text itself.
      if (selected || target.closest('[data-reading-column]')) return;
      go(e.clientX > window.innerWidth / 2 ? 1 : -1);
      return;
    }
    if (prefs.select && e.pointerType === 'mouse' && selected) return;
    const fast = Math.abs(dx) / Math.max(1, performance.now() - start.t) > 0.5;
    if ((Math.abs(dx) > 60 || (fast && Math.abs(dx) > 30)) && Math.abs(dx) > Math.abs(dy) * 1.5) {
      window.getSelection()?.removeAllRanges();
      go(dx < 0 ? 1 : -1);
    }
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
      className={`${styles.mode} ${themeClass[prefs.theme]} ${prefs.select ? '' : styles.noSelect}`}
      style={{ ['--r-scale' as string]: READING_SCALES[prefs.size] }}
      onPointerDown={onPointerDown}
      onPointerUp={onPointerUp}
      onPointerCancel={() => { swipeStart.current = null; }}
      onWheel={onWheel}
    >
      <div className={styles.progressTrack} aria-hidden="true">
        <div className={styles.progressFill} style={{ transform: `scaleX(${progress})` }} />
      </div>

      <div className={styles.head}>
        <PlayHeader playback={playback} />
      </div>



      <main ref={scrollRef} className={styles.scroll} data-reading-scroll="" tabIndex={0} onScroll={onScroll} aria-label="Lesson reading">
        <div className={styles.column} data-reading-column="">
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
        <button type="button" className={`${styles.iconBtn} ${prefs.select ? styles.iconOn : ''}`} onClick={() => update({ select: !prefs.select })}
          aria-pressed={prefs.select} aria-label={prefs.select ? 'Text selection on: drag selects text' : 'Text selection off: drag swipes the feed'}
          title={prefs.select ? 'Selecting text (drag selects)' : 'Swiping (drag moves the feed)'}>
          <TextCursor size={17} />
        </button>
        <button type="button" className={`${styles.iconBtn} ${playback.bookmarked ? styles.captureOn : ''}`} onClick={tools.bookmark}
          aria-pressed={playback.bookmarked} aria-label={playback.bookmarked ? 'Remove bookmark' : 'Bookmark'}>
          <Bookmark size={17} fill={playback.bookmarked ? 'currentColor' : 'none'} />
          <span className={styles.tip} aria-hidden="true">{playback.bookmarked ? 'Remove bookmark' : 'Bookmark'}<kbd>B</kbd></span>
        </button>
        <button type="button" className={`${styles.iconBtn} ${tools.open === 'write' ? styles.captureOn : ''}`} onClick={tools.write}
          aria-pressed={tools.open === 'write'} aria-label="Write a note">
          <Pencil size={17} />
          <span className={styles.tip} aria-hidden="true">Write a note<kbd>N</kbd></span>
        </button>
        <button type="button" className={`${styles.iconBtn} ${tools.open === 'record' ? styles.captureOn : ''}`} onClick={() => { speech.stop(); tools.record(); }}
          aria-pressed={tools.open === 'record'} aria-label={tools.open === 'record' ? 'Stop and save the voice note' : 'Record a voice note'}>
          <Mic size={17} />
          <span className={styles.tip} aria-hidden="true">{tools.open === 'record' ? 'Stop and save' : 'Record a voice note'}<kbd>V</kbd></span>
        </button>
        <button type="button" className={`${styles.iconBtn} ${tools.open === 'list' ? styles.captureOn : ''}`} onClick={tools.toggleList}
          aria-pressed={tools.open === 'list'} aria-label={tools.count > 0 ? `${tools.count} saved from this lesson` : 'Saved from this lesson'}>
          <NotebookText size={17} />
          {tools.count > 0 && (
            <span key={bumpSeq} className={styles.count} data-bump={bumpSeq > 0 || undefined} aria-hidden="true">
              {tools.count}
            </span>
          )}
          <span className={styles.tip} aria-hidden="true">Saved from this lesson</span>
        </button>
        <button type="button" className={`${styles.primary} ${completed ? styles.primaryDone : ''}`} onClick={primary.run} disabled={primary.disabled}
          title={playback.completionError ?? primary.label} aria-label={primary.label}>
          {primary.icon}
        </button>
      </div>
    </div>
  );
}
