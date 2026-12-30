'use client';

import React, { useEffect, useRef } from 'react';
import { Bookmark, Camera, ListVideo, Mic, NotebookText, Pencil } from 'lucide-react';
import { play, sparks, SPRING } from '@undone/notes-board/feel';
import { triggerHaptic } from '@/src/client/utils/haptics';
import type { CaptureTools } from '@/src/modules/notes/shared/capture/useLessonCapture';
import styles from './Rail.module.css';

interface RailProps {
  /** Absent while there is no lesson to keep things from. */
  tools?: CaptureTools;
  bookmarked: boolean;
  /** A reading has no picture to take. */
  isReading: boolean;
  queueOpen: boolean;
  onToggleQueue: () => void;
  /** The controls over the video are gone; the tools stay, only quieter. */
  quiet: boolean;
  light: boolean;
}

/** The learner's tools, always in reach of the right thumb and never on top of the video. */
export function Rail({ tools, bookmarked, isReading, queueOpen, onToggleQueue, quiet, light }: RailProps) {
  const book = useRef<HTMLButtonElement>(null);
  const count = tools?.count ?? 0;
  const seen = useRef(count);
  useEffect(() => {
    const more = count > seen.current && seen.current > 0;
    seen.current = count;
    if (!more || !book.current) return;
    // What was kept lands in the notebook.
    play(book.current, [{ transform: 'scale(1)' }, { transform: 'scale(1.28)', offset: 0.35 }, { transform: 'scale(1)' }], 420, SPRING);
    const { left, top, width, height } = book.current.getBoundingClientRect();
    sparks(left + width / 2, top + height / 2, ['#f5f1ea', '#5430ff', '#ffd477']);
  }, [count]);

  const { open, busy } = tools ?? { open: null, busy: false };
  const buttons = tools ? [
    ...(isReading ? [] : [{ id: 'picture', name: 'Save a picture', Icon: Camera, run: tools.picture, on: false, waiting: busy }]),
    { id: 'write', name: 'Write a note', Icon: Pencil, run: tools.write, on: open === 'write' },
    { id: 'record', name: open === 'record' ? 'Stop and save the voice note' : 'Record a voice note', Icon: Mic, run: tools.record, on: open === 'record' },
    { id: 'bookmark', name: bookmarked ? 'Remove bookmark' : 'Bookmark this moment', Icon: Bookmark, run: tools.bookmark, on: bookmarked },
  ] : [];

  return (
    <aside className={styles.rail} aria-label="Learning tools" data-quiet={quiet || undefined} data-light={light || undefined} data-no-swipe="">
      {buttons.map(({ id, name, Icon, run, on, waiting }) => (
        <button
          key={id} type="button" data-tool={id} aria-label={name} aria-pressed={id === 'picture' ? undefined : on} disabled={waiting}
          onClick={(event) => {
            triggerHaptic('medium');
            play(event.currentTarget.firstElementChild, [{ transform: 'scale(0.7) rotate(-12deg)' }, { transform: 'none' }], 380, SPRING);
            run();
          }}
        >
          <Icon size={21} strokeWidth={1.8} fill={id === 'bookmark' && on ? 'currentColor' : 'none'} aria-hidden="true" />
        </button>
      ))}
      {tools && <hr />}
      {tools && (
        <button
          ref={book} type="button" data-tool="saved" aria-pressed={open === 'list'}
          aria-label={count > 0 ? `${count} saved from this lesson` : 'Saved from this lesson'}
          onClick={() => { triggerHaptic('medium'); tools.toggleList(); }}
        >
          <NotebookText size={21} strokeWidth={1.8} aria-hidden="true" />
          {count > 0 && <span aria-hidden="true">{count}</span>}
        </button>
      )}
      <button type="button" data-tool="queue" aria-label="Up next queue" aria-pressed={queueOpen} onClick={() => { triggerHaptic('medium'); onToggleQueue(); }}>
        <ListVideo size={21} strokeWidth={1.8} aria-hidden="true" />
      </button>
    </aside>
  );
}
