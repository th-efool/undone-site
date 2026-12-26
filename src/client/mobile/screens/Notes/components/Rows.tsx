'use client';

import type { ReactNode } from 'react';
import { ChevronRight, MoreHorizontal, PenLine, SquareKanban, Star } from 'lucide-react';
import type { NoteDocument, NotebookEntity } from '@/src/modules/notes/client/notes/models/notes.models';
import { countLabel, notebookTone, timeAgo } from '@/src/modules/notes/client/notes/notes.utils';
import { isShared, useSharing } from '@/src/modules/notes/client/sharing/noteSharing';
import styles from './Rows.module.css';

export function NotebookCover({ color, large }: { color: string; large?: boolean }) {
  return (
    <span
      className={styles.cover}
      data-large={large || undefined}
      style={{ backgroundColor: notebookTone(color) }}
      aria-hidden="true"
    />
  );
}

function RowText({ title, meta, favorite }: { title: string; meta: ReactNode; favorite: boolean }) {
  return (
    <span className={styles.text}>
      <span className={styles.title}>{title}</span>
      <span className={styles.meta}>
        {favorite && <Star size={13} fill="currentColor" aria-label="Favorite" />}
        {meta}
      </span>
    </span>
  );
}

interface NotebookRowProps {
  notebook: NotebookEntity;
  noteCount: number;
  onOpen: () => void;
}

export function NotebookRow({ notebook, noteCount, onOpen }: NotebookRowProps) {
  return (
    <li className={styles.row}>
      <button type="button" className={styles.open} onClick={onOpen}>
        <NotebookCover color={notebook.color} />
        <RowText title={notebook.title} meta={countLabel(noteCount, 'note')} favorite={notebook.favorite} />
        <ChevronRight size={22} strokeWidth={1.75} aria-hidden="true" />
      </button>
    </li>
  );
}

interface NoteRowProps {
  note: NoteDocument;
  /** Shown when the list mixes notes from several notebooks. */
  notebookTitle?: string;
  onOpen: () => void;
  onMore: () => void;
}

export function NoteRow({ note, notebookTitle, onOpen, onMore }: NoteRowProps) {
  const isBoard = note.contentType === 'kanban';
  const title = note.title || 'Untitled Note';
  const shared = isShared(useSharing().notes.get(note.id));
  return (
    <li className={styles.row}>
      <button type="button" className={styles.open} onClick={onOpen}>
        <span className={styles.page} aria-hidden="true">
          {isBoard ? <SquareKanban size={20} strokeWidth={1.75} /> : <PenLine size={20} strokeWidth={1.75} />}
        </span>
        <RowText
          title={title}
          favorite={note.favorite}
          meta={
            <span className={styles.metaText}>
              {timeAgo(note.updatedAt)}, {notebookTitle ? `in ${notebookTitle}` : isBoard ? 'board' : 'canvas'}
              {shared && ', shared'}
            </span>
          }
        />
      </button>
      <button type="button" className={styles.more} aria-label={`Options for ${title}`} onClick={onMore}>
        <MoreHorizontal size={20} />
      </button>
    </li>
  );
}
