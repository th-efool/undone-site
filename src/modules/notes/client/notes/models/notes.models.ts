import type { NoteCapture, NotebookCapture } from '../../../shared/capture/contracts';
import type { BoardColumn, KanbanBoardMeta } from '../adapters/kanban.adapter';

export type NotesSort =
  'manual' | 'alphabetical' | 'recentlyEdited' | 'recentlyCreated' | 'oldestFirst' | 'newestFirst';
export type NotesFilter = 'all' | 'favorites' | 'recent' | 'archived';

export type NoteDocument = {
  id: string;
  notebookId: string;
  title: string;
  ownerId: string | null;
  tags: string[];
  favorite: boolean;
  archived: boolean;
  order: number;
  createdAt: string;
  updatedAt: string;
  contentType: 'canvas' | 'kanban';
  linkedConceptIds: string[];
  linkedResourceIds: string[];
  learningPathId: string | null;
  revision: number | null;
  kanbanCards?: any[];
  kanbanColumns?: BoardColumn[];
  kanbanBoard?: KanbanBoardMeta;
  /** Collects things kept from lessons. Read only here: `client/capture/store` writes it. */
  capture?: NoteCapture;
};

export type NotebookEntity = {
  id: string;
  title: string;
  description: string;
  color: string;
  icon?: string;
  favorite: boolean;
  archived: boolean;
  collapsed: boolean;
  createdAt: string;
  updatedAt: string;
  order: number;
  capture?: NotebookCapture;
};

export type NotesStateEntity = {
  notebooks: NotebookEntity[];
  notes: NoteDocument[];
  selectedNotebookId: string | null;
  selectedNoteId: string | null;
  notebookSort: NotesSort;
  noteSort: NotesSort;
  filter: NotesFilter;
};

export type NotebookListItem = NotebookEntity & {
  noteCount: number;
  visibleNotes: NoteDocument[];
};
