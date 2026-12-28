'use client';

import { useState } from 'react';
import { Bookmark, Camera, ListVideo, Mic, NotebookText, Pencil } from 'lucide-react';
import { triggerHaptic } from '@/src/client/utils/haptics';
import type { CaptureTools } from '@/src/modules/notes/shared/capture/useLessonCapture';
import styles from './PlayToolsRail.module.css';

export function PlayToolsRail({
  bookmarked,
  tools,
  queueOpen,
  onToggleQueue,
}: {
  bookmarked: boolean;
  tools: CaptureTools;
  queueOpen?: boolean;
  onToggleQueue?: () => void;
}) {
  const { open, busy, count } = tools;
  const [prevCount, setPrevCount] = useState(count);
  const [bumpSeq, setBumpSeq] = useState(0);
  if (count !== prevCount) {
    setPrevCount(count);
    if (count > prevCount) setBumpSeq((n) => n + 1);
  }

  const buttons = [
    { id: 'picture', name: 'Save a picture', tip: 'Save a picture', key: 'S', icon: <Camera size={20} strokeWidth={1.8} />, run: tools.picture, busy },
    { id: 'write', name: 'Write a note', tip: 'Write a note', key: 'N', icon: <Pencil size={20} strokeWidth={1.8} />, run: tools.write, on: open === 'write' },
    { id: 'record', name: open === 'record' ? 'Stop and save the voice note' : 'Record a voice note', tip: open === 'record' ? 'Stop and save' : 'Record a voice note', key: 'V', icon: <Mic size={20} strokeWidth={1.8} />, run: tools.record, on: open === 'record' },
    { id: 'bookmark', name: bookmarked ? 'Remove bookmark' : 'Bookmark', tip: bookmarked ? 'Remove bookmark' : 'Bookmark', key: 'B', icon: <Bookmark size={20} strokeWidth={1.8} fill={bookmarked ? 'currentColor' : 'none'} />, run: tools.bookmark, on: bookmarked },
  ];

  const listLabel = count > 0 ? `${count} saved from this lesson` : 'Saved from this lesson';

  return (
    <aside className={styles.rail} aria-label="Learning tools">
      {buttons.map(({ id, name, tip, key, icon, run, on, busy: waiting }) => (
        <button
          key={id}
          type="button"
          className={styles.toolButton}
          data-on={on || undefined}
          aria-label={name}
          aria-keyshortcuts={key}
          aria-pressed={on}
          aria-busy={waiting || undefined}
          disabled={waiting}
          onClick={() => { triggerHaptic('medium'); run(); }}
        >
          {icon}
          <span className={styles.tip} aria-hidden="true">
            {tip}
            <kbd>{key}</kbd>
          </span>
        </button>
      ))}
      <hr />
      <button
        type="button"
        className={styles.toolButton}
        data-on={open === 'list' || undefined}
        aria-label={listLabel}
        aria-pressed={open === 'list'}
        onClick={() => { triggerHaptic('medium'); tools.toggleList(); }}
      >
        <NotebookText size={20} strokeWidth={1.8} />
        {count > 0 && (
          <span key={bumpSeq} className={styles.count} data-bump={bumpSeq > 0 || undefined} aria-hidden="true">
            {count}
          </span>
        )}
        <span className={styles.tip} aria-hidden="true">Saved from this lesson</span>
      </button>
      {onToggleQueue && (
        <button
          type="button"
          className={styles.toolButton}
          data-on={queueOpen || undefined}
          aria-label="Up next queue"
          aria-pressed={queueOpen}
          onClick={() => { triggerHaptic('medium'); onToggleQueue(); }}
        >
          <ListVideo size={20} strokeWidth={1.8} />
          <span className={styles.tip} aria-hidden="true">Up next</span>
        </button>
      )}
    </aside>
  );
}
