'use client';

import { useState } from 'react';
import { ChevronLeft, Circle, CircleCheck, MoreHorizontal, Plus } from 'lucide-react';
import { Calendar } from '@/src/client/components/ui/Calendar';
import type { UseNotesResult } from '@/src/modules/notes/client/notes/hooks/useNotes';
import { filterLabels, matchesFilter, sortForList } from '@/src/modules/notes/client/notes/adapters/notes.adapter';
import type { NoteDocument, NotebookEntity } from '@/src/modules/notes/client/notes/models/notes.models';
import { CreateSheet, type CreateKind } from '../components/CreateSheet';
import type { Arranged } from '@/src/modules/notes/client/notes/hooks/useArranged';
import { NotebookSheet } from '../components/ItemSheets';
import { NotebookCover, NotebookRow, NoteRow } from '../components/Rows';
import { SearchField } from '../components/SearchField';
import type { NotesList } from '@/src/modules/notes/client/notes/hooks/useNotesView';
import { cardsDueThisWeek, countLabel, matchesQuery } from '@/src/modules/notes/client/notes/notes.utils';
import styles from '../NotesMobile.module.css';

const TABS = ['notes', 'tasks', 'calendar'] as const;

const EMPTY = {
  notebook: ['Nothing here yet', 'Start a note or a board for this notebook.'],
  favorites: ['No favorites yet', 'Open the options of a note or notebook to add it here.'],
  archived: ['Trash is empty', 'Notes you move to trash wait here until you restore or delete them.'],
  away: ['Archive is empty', 'Put notes you are finished with here. Search still finds them.'],
};

function DueThisWeek({ notes, onOpenNote }: { notes: NoteDocument[]; onOpenNote: (noteId: string) => void }) {
  const cards = cardsDueThisWeek(notes);
  if (!cards.length) {
    return (
      <div className={styles.empty}>
        <h2>Nothing due this week</h2>
        <p>Give a board card a due date and it shows up here.</p>
      </div>
    );
  }
  return (
    <ul className={styles.list}>
      {cards.map((card) => (
        <li key={card.key}>
          <button type="button" className={styles.task} onClick={() => onOpenNote(card.noteId)}>
            {card.done ? <CircleCheck size={22} aria-label="Done" /> : <Circle size={22} aria-label="To do" />}
            <span data-done={card.done || undefined}>
              {card.title}
              <small>
                {card.date.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' })},{' '}
                {card.board}
              </small>
            </span>
          </button>
        </li>
      ))}
    </ul>
  );
}

interface ListScreenProps {
  notes: UseNotesResult;
  list: NotesList;
  /** Opens the name form right away, for a notebook that was just created. */
  isNew: boolean;
  onBack: () => void;
  onOpenList: (list: NotesList) => void;
  onOpenNote: (noteId: string) => void;
  onNoteOptions: (noteId: string) => void;
  onCreate: (kind: CreateKind, notebookId?: string) => void;
  onArranged: Arranged;
}

export function ListScreen({
  notes,
  list,
  isNew,
  onBack,
  onOpenList,
  onOpenNote,
  onNoteOptions,
  onCreate,
  onArranged,
}: ListScreenProps) {
  const { state, actions } = notes;
  const [tab, setTab] = useState<(typeof TABS)[number]>('notes');
  const [query, setQuery] = useState('');
  const [creating, setCreating] = useState(false);
  // The notebook whose options are open: this one, or one listed in a collection.
  const [optionsFor, setOptionsFor] = useState<string | null>(isNew ? list.notebookId : null);
  const [naming, setNaming] = useState(isNew);
  if (!state) return null;

  const { filter } = list;
  const notebook = state.notebooks.find((item) => item.id === list.notebookId);
  const optionsNotebook = state.notebooks.find((item) => item.id === optionsFor);
  const title = filter === 'notebook' ? (notebook?.title ?? '') : filter === 'archived' ? 'Trash' : filterLabels[filter];
  const titles = new Map(state.notebooks.map((item) => [item.id, item.title]));

  const belongs = (item: NoteDocument | NotebookEntity) =>
    filter === 'notebook'
      ? 'notebookId' in item && item.notebookId === list.notebookId && !item.archived
      : matchesFilter({ ...state, filter }, item);
  const allNotes = sortForList(state.notes.filter(belongs), notebook);
  const allNotebooks = state.notebooks.filter(belongs);
  const shownNotes = allNotes.filter((note) => matchesQuery(note, query));
  const shownNotebooks = allNotebooks.filter((item) => matchesQuery(item, query));
  const total = allNotes.length + allNotebooks.length;
  const [emptyTitle, emptyText] = EMPTY[filter];

  return (
    <>
      <header className={styles.topBar}>
        <button type="button" className={styles.iconButton} aria-label="Back to notebooks" onClick={onBack}>
          <ChevronLeft size={26} strokeWidth={1.75} />
        </button>
        {notebook && (
          <button
            type="button"
            className={styles.iconButton}
            aria-label="Notebook options"
            onClick={() => setOptionsFor(notebook.id)}
          >
            <MoreHorizontal size={22} />
          </button>
        )}
      </header>

      <div className={styles.scroll}>
        <div className={styles.listHead}>
          {notebook && <NotebookCover large color={notebook.color} />}
          <div>
            <h1>{title}</h1>
            <p>{countLabel(total, notebook ? 'note' : 'item')}</p>
          </div>
        </div>

        {notebook && (
          <div className={styles.tabs} role="tablist">
            {TABS.map((name) => (
              <button key={name} type="button" role="tab" aria-selected={tab === name} onClick={() => setTab(name)}>
                {name}
              </button>
            ))}
          </div>
        )}

        {tab === 'tasks' && <DueThisWeek notes={allNotes} onOpenNote={onOpenNote} />}
        {tab === 'calendar' && (
          <div className={styles.calendar}>
            <Calendar
              events={cardsDueThisWeek(allNotes).map((card) => ({
                day: card.date.getDate(),
                tone: card.done ? 'green' : 'orange',
              }))}
            />
          </div>
        )}
        {tab === 'notes' && total > 0 && (
          <>
            {total > 5 && <SearchField value={query} onChange={setQuery} placeholder="Search here" />}
            <ul className={styles.list}>
              {shownNotebooks.map((item) => (
                <NotebookRow
                  key={item.id}
                  notebook={item}
                  noteCount={state.notes.filter((note) => note.notebookId === item.id).length}
                  onOpen={() =>
                    item.archived ? setOptionsFor(item.id) : onOpenList({ filter: 'notebook', notebookId: item.id })
                  }
                />
              ))}
              {shownNotes.map((note) => (
                <NoteRow
                  key={note.id}
                  note={note}
                  notebookTitle={notebook ? undefined : titles.get(note.notebookId)}
                  onOpen={() => (note.archived ? onNoteOptions(note.id) : onOpenNote(note.id))}
                  onMore={() => onNoteOptions(note.id)}
                />
              ))}
            </ul>
            {!shownNotes.length && !shownNotebooks.length && (
              <div className={styles.empty}>
                <h2>Nothing found</h2>
                <p>No title here matches &quot;{query.trim()}&quot;.</p>
              </div>
            )}
          </>
        )}
        {tab === 'notes' && total === 0 && (
          <div className={styles.empty}>
            <h2>{emptyTitle}</h2>
            <p>{emptyText}</p>
            {notebook && (
              <button type="button" className={styles.primary} onClick={() => onCreate('canvas', notebook.id)}>
                New note
              </button>
            )}
          </div>
        )}
      </div>

      {notebook && tab === 'notes' && total > 0 && (
        <button type="button" className={styles.fab} aria-label="New note or board" onClick={() => setCreating(true)}>
          <Plus size={28} strokeWidth={1.75} />
        </button>
      )}
      {creating && (
        <CreateSheet
          notebookTitle={title}
          onCreate={(kind) => onCreate(kind, notebook?.id)}
          onClose={() => setCreating(false)}
        />
      )}
      {optionsNotebook && (
        <NotebookSheet
          notebook={optionsNotebook}
          actions={actions}
          startEditing={naming}
          userId={notes.userId}
          onArranged={onArranged}
          onClose={() => {
            setOptionsFor(null);
            setNaming(false);
          }}
        />
      )}
    </>
  );
}
