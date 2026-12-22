'use client';

import { BookPlus, PenLine, SquareKanban } from 'lucide-react';
import { Sheet, SheetAction } from './Sheet';

import type { CreateKind } from '@/src/modules/notes/client/notes/hooks/useNotesView';

export type { CreateKind };

interface CreateSheetProps {
  /** Where a new note goes. Empty when a notebook has to be made for it first. */
  notebookTitle?: string;
  withNotebook?: boolean;
  onCreate: (kind: CreateKind) => void;
  onClose: () => void;
}

export function CreateSheet({ notebookTitle, withNotebook, onCreate, onClose }: CreateSheetProps) {
  const create = (kind: CreateKind) => () => {
    onClose();
    onCreate(kind);
  };
  const place = notebookTitle ? `in ${notebookTitle}` : 'in a new notebook';

  return (
    <Sheet title="Create" onClose={onClose}>
      <SheetAction
        icon={<PenLine size={22} />}
        label="New note"
        hint={`Write and draw, ${place}`}
        onClick={create('canvas')}
      />
      <SheetAction
        icon={<SquareKanban size={22} />}
        label="New board"
        hint={`Columns and cards, ${place}`}
        onClick={create('kanban')}
      />
      {withNotebook && (
        <SheetAction
          icon={<BookPlus size={22} />}
          label="New notebook"
          hint="Keep related notes together"
          onClick={create('notebook')}
        />
      )}
    </Sheet>
  );
}
