'use client';

import { Bookmark, Camera, Mic, NotebookText, Pencil } from 'lucide-react';
import { triggerHaptic } from '@/src/client/utils/haptics';
import type { CaptureTools } from '@/src/modules/notes/shared/capture/useLessonCapture';
import styles from './PlayToolsRail.module.css';

export function PlayToolsRail({ bookmarked, tools }: { bookmarked: boolean; tools: CaptureTools }) {
  const { open, busy } = tools;
  const buttons = [
    { name: 'Save a picture', key: 'S', icon: <Camera size={20} strokeWidth={1.8} />, run: tools.picture, busy },
    { name: 'Write a note', key: 'N', icon: <Pencil size={20} strokeWidth={1.8} />, run: tools.write, on: open === 'write' },
    { name: open === 'record' ? 'Stop and save the voice note' : 'Record a voice note', key: 'V', icon: <Mic size={20} strokeWidth={1.8} />, run: tools.record, on: open === 'record' },
    { name: bookmarked ? 'Remove bookmark' : 'Bookmark', key: 'B', icon: <Bookmark size={20} strokeWidth={1.8} fill={bookmarked ? 'currentColor' : 'none'} />, run: tools.bookmark, on: bookmarked },
    { name: 'Notes from this lesson', icon: <NotebookText size={20} strokeWidth={1.8} />, run: tools.toggleList, on: open === 'list' },
  ];
  return (
    <aside className={styles.rail} aria-label="Learning tools">
      {buttons.map(({ name, key, icon, run, on, busy: waiting }) => (
        <button
          key={key ?? 'list'}
          type="button"
          className={styles.toolButton}
          data-on={on || undefined}
          data-tooltip={key ? `${name} (${key})` : name}
          aria-label={name}
          aria-keyshortcuts={key}
          aria-pressed={on}
          aria-busy={waiting || undefined}
          disabled={waiting}
          onClick={() => { triggerHaptic('medium'); run(); }}
        >
          {icon}
        </button>
      ))}
    </aside>
  );
}
