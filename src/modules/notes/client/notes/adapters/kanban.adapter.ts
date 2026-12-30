import {
  kanbanCardSchema,
  kanbanColumnSchema,
  kanbanNoteDataSchema,
  type KanbanAutomations,
  type KanbanCard,
  type KanbanColumn,
  type KanbanCustomField,
  type KanbanHue,
  type KanbanLabel,
  type KanbanNoteData,
} from '@/src/modules/notes/shared/personal-workspace/contracts';

/** A card as the board editor holds it: `label` and `column`, and ids that may be numbers. */
export type BoardCard = Omit<KanbanCard, 'id' | 'columnId' | 'title' | 'order'> & {
  id: string | number;
  column: string;
  label: string;
  [key: string]: unknown;
};

export interface BoardColumn {
  id: string;
  label: string;
  hue?: KanbanHue;
  limit?: number;
  folded?: boolean;
  finishes?: boolean;
  [key: string]: unknown;
}

export interface KanbanBoardMeta {
  labels?: KanbanLabel[];
  background?: string;
  grid?: string;
  cardColorMode?: string;
  automations?: KanbanAutomations;
  dayLimitMinutes?: number;
  customFields?: KanbanCustomField[];
  [key: string]: unknown;
}

export const DEFAULT_BOARD_COLUMNS: BoardColumn[] = [
  { id: 'todo', label: 'To do', hue: 'blue' },
  { id: 'doing', label: 'Doing', hue: 'amber' },
  { id: 'done', label: 'Done', hue: 'teal', finishes: true },
];

const MAX_HISTORY_ITEMS = 50;

const cardOptionalShapes = kanbanCardSchema.omit({ id: true, columnId: true, title: true, order: true }).shape;
const columnOptionalShapes = kanbanColumnSchema.omit({ id: true, title: true, order: true }).shape;
const boardOptionalShapes = kanbanNoteDataSchema.omit({ columns: true, cards: true }).shape;

const RESERVED_CARD_KEYS = new Set(['id', 'column', 'columnId', 'label', 'title', 'order']);
const RESERVED_COLUMN_KEYS = new Set(['id', 'label', 'title', 'order']);
const RESERVED_BOARD_KEYS = new Set(['columns', 'cards']);

/**
 * Keeps known optional fields that fit their stored shape (so one odd value cannot block the whole save),
 * while passing through unknown forward-compatible fields untouched.
 */
function readValidatedAndUnknownFields(
  source: Record<string, unknown>,
  shapes: Record<string, { safeParse: (v: unknown) => { success: boolean; data?: unknown } }>,
  reserved: ReadonlySet<string>,
): Record<string, unknown> {
  const kept: Record<string, unknown> = {};
  for (const [key, rawVal] of Object.entries(source)) {
    if (reserved.has(key) || rawVal === undefined) continue;
    const value = rawVal instanceof Date ? rawVal.toISOString() : rawVal;
    const schema = shapes[key];
    if (schema) {
      // Attachments may carry transient inline `dataUrl` before repository extraction.
      if (key === 'attachments' && Array.isArray(value)) {
        const validAttachments = value.filter(
          (att) =>
            att &&
            typeof att === 'object' &&
            typeof (att as Record<string, unknown>).id === 'string' &&
            typeof (att as Record<string, unknown>).name === 'string',
        );
        if (validAttachments.length > 0 || value.length === 0) {
          kept[key] = validAttachments;
        }
        continue;
      }
      const parsed = schema.safeParse(value);
      if (parsed.success) {
        kept[key] =
          key === 'history' && Array.isArray(parsed.data) && parsed.data.length > MAX_HISTORY_ITEMS
            ? parsed.data.slice(-MAX_HISTORY_ITEMS)
            : parsed.data;
      }
    } else {
      kept[key] = value;
    }
  }
  return kept;
}

/** Board editor -> stored note. Also accepts cards/columns already in the stored shape and preserves existing metadata. */
export function toKanbanNoteData(
  columns: BoardColumn[],
  cards: unknown[] = [],
  board?: KanbanBoardMeta,
  existing?: KanbanNoteData,
): KanbanNoteData {
  const usedIds = new Set<string>();
  const existingColsById = new Map((existing?.columns ?? []).map((col) => [col.id, col as unknown as Record<string, unknown>]));

  const storedColumns: KanbanColumn[] = columns.map((rawCol, order) => {
    const colRecord = rawCol as unknown as Record<string, unknown>;
    const id = String(rawCol.id);
    const prevCol = existingColsById.get(id);
    // Preserve existing column fields ONLY for keys absent on `rawCol` (supports older callers passing `{ id, label }`).
    // Explicit `{ hue: undefined }` clears the field cleanly.
    const mergedSource: Record<string, unknown> = {};
    if (prevCol) {
      for (const [k, v] of Object.entries(prevCol)) {
        if (!RESERVED_COLUMN_KEYS.has(k) && !(k in colRecord)) {
          mergedSource[k] = v;
        }
      }
    }
    Object.assign(mergedSource, colRecord);
    const label = typeof colRecord.label === 'string' ? colRecord.label : typeof colRecord.title === 'string' ? colRecord.title : '';
    return {
      ...readValidatedAndUnknownFields(mergedSource, columnOptionalShapes, RESERVED_COLUMN_KEYS),
      id,
      title: label,
      order,
    };
  });

  const existingCardsById = new Map((existing?.cards ?? []).map((c) => [c.id, c as unknown as Record<string, unknown>]));

  const storedCards: KanbanCard[] = cards.map((raw, order) => {
    const card = raw as Record<string, unknown>;
    const baseId = String(card.id ?? `card-${order}`);
    let id = baseId;
    for (let copy = 2; usedIds.has(id); copy += 1) id = `${baseId}-${copy}`;
    usedIds.add(id);

    const prevCard = existingCardsById.get(id);
    const mergedSource: Record<string, unknown> = {};
    if (prevCard) {
      for (const [k, v] of Object.entries(prevCard)) {
        if (!RESERVED_CARD_KEYS.has(k) && !(k in card)) {
          mergedSource[k] = v;
        }
      }
    }
    Object.assign(mergedSource, card);

    return {
      ...readValidatedAndUnknownFields(mergedSource, cardOptionalShapes, RESERVED_CARD_KEYS),
      id,
      columnId: String(card.column ?? card.columnId ?? storedColumns[0]?.id ?? 'todo'),
      title: String(card.label ?? card.title ?? ''),
      order,
    };
  });

  const mergedBoardSource: Record<string, unknown> = {};
  if (existing) {
    for (const [k, v] of Object.entries(existing as unknown as Record<string, unknown>)) {
      if (!RESERVED_BOARD_KEYS.has(k) && (!board || !(k in board))) {
        mergedBoardSource[k] = v;
      }
    }
  }
  if (board) {
    Object.assign(mergedBoardSource, board);
  }
  const boardFields = readValidatedAndUnknownFields(mergedBoardSource, boardOptionalShapes, RESERVED_BOARD_KEYS);

  return {
    ...boardFields,
    columns: storedColumns,
    cards: storedCards,
  };
}

/** Stored note -> board editor. Preserves all optional and forward-compatible fields. */
export function toBoard(data: KanbanNoteData): {
  columns: BoardColumn[];
  cards: BoardCard[];
  board: KanbanBoardMeta;
} {
  const rawData = data as unknown as Record<string, unknown>;
  const board: KanbanBoardMeta = {};
  for (const [key, value] of Object.entries(rawData)) {
    if (!RESERVED_BOARD_KEYS.has(key) && value !== undefined) {
      board[key] = value;
    }
  }

  return {
    columns: [...data.columns]
      .sort((a, b) => a.order - b.order)
      .map(({ id, title, order: _order, ...rest }) => ({ ...rest, id, label: title })),
    cards: [...data.cards]
      .sort((a, b) => a.order - b.order)
      .map(({ columnId, title, order: _order, ...card }) => ({ ...card, column: columnId, label: title })),
    board,
  };
}
