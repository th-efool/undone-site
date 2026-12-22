import {
  kanbanCardSchema,
  type KanbanCard,
  type KanbanNoteData,
} from '@/src/modules/notes/shared/personal-workspace/contracts';

/** A card as the board editor holds it: `label` and `column`, and ids that may be numbers. */
export type BoardCard = Omit<KanbanCard, 'id' | 'columnId' | 'title' | 'order'> & {
  id: string | number;
  column: string;
  label: string;
};

export interface BoardColumn {
  id: string;
  label: string;
}

const optionalFields = kanbanCardSchema.omit({ id: true, columnId: true, title: true, order: true }).shape;

/** Keeps the optional fields that fit the stored shape, so one odd value cannot block the whole save. */
function readOptionalFields(card: Record<string, unknown>) {
  const kept: Record<string, unknown> = {};
  for (const [key, schema] of Object.entries(optionalFields)) {
    const value = card[key] instanceof Date ? (card[key] as Date).toISOString() : card[key];
    if (value === undefined) continue;
    const parsed = schema.safeParse(value);
    if (parsed.success) kept[key] = parsed.data;
  }
  return kept;
}

/** Board editor -> stored note. Also accepts cards already in the stored shape. */
export function toKanbanNoteData(columns: BoardColumn[], cards: unknown[] = []): KanbanNoteData {
  const usedIds = new Set<string>();
  return {
    columns: columns.map((column, order) => ({ id: String(column.id), title: column.label ?? '', order })),
    cards: cards.map((raw, order) => {
      const card = raw as Record<string, unknown>;
      const baseId = String(card.id ?? `card-${order}`);
      let id = baseId;
      for (let copy = 2; usedIds.has(id); copy += 1) id = `${baseId}-${copy}`;
      usedIds.add(id);
      return {
        ...readOptionalFields(card),
        id,
        columnId: String(card.column ?? card.columnId ?? columns[0]?.id ?? 'todo'),
        title: String(card.label ?? card.title ?? ''),
        order,
      };
    }),
  };
}

/** Stored note -> board editor. */
export function toBoard(data: KanbanNoteData): { columns: BoardColumn[]; cards: BoardCard[] } {
  return {
    columns: [...data.columns].sort((a, b) => a.order - b.order).map(({ id, title }) => ({ id, label: title })),
    cards: [...data.cards]
      .sort((a, b) => a.order - b.order)
      .map(({ columnId, title, order: _order, ...card }) => ({ ...card, column: columnId, label: title })),
  };
}
