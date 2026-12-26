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
  kanbanColumns?: { id: string; label: string }[];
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
