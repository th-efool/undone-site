import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { NotesError, type BoardCard, type BoardColumn, type NoteRecord } from '../storage/types';
import type { Workspace } from '../storage/workspace';
import type { NotesTool } from './index';
import { card, id } from './schemas';
import { checkSeen, seenOf, touched } from './common';

type Data = NonNullable<NoteRecord['kanbanData']>;
type CardIn = { title?: string; description?: string | null; priority?: BoardCard['priority'] | null; dueDate?: string | null; steps?: { text: string; done: boolean }[] };

const at = z.number().int().min(0).optional().describe('Counted from 0. Left out: at the end.');
const step = z.discriminatedUnion('do', [
  z.object({ do: z.literal('add-list'), id: id.optional().describe('An id of your own, to use in the same call.'), name: z.string().trim().min(1).max(200), at }),
  z.object({ do: z.literal('change-list'), listId: id, name: z.string().trim().min(1).max(200).optional(), at }),
  z.object({ do: z.literal('remove-list'), listId: id, moveCardsTo: id.optional().describe('Needed when it has cards.') }),
  z.object({ do: z.literal('add-card'), listId: id, at, ...card, title: z.string().trim().min(1).max(500) }),
  z.object({ do: z.literal('change-card'), cardId: id, ...card }),
  z.object({ do: z.literal('move-card'), cardId: id, listId: id, at }),
  z.object({ do: z.literal('remove-card'), cardId: id }),
]);

/** Only what is given changes. Null takes away. */
function fill(one: BoardCard, { title, description, priority, dueDate, steps }: CardIn): BoardCard {
  const next: BoardCard = { ...one, ...(title && { title }), updatedAt: new Date().toISOString() };
  for (const [key, value] of Object.entries({ description, priority, dueDate })) {
    if (value === undefined) continue;
    if (value === null || value === '') delete next[key];
    else next[key] = value;
  }
  if (dueDate !== undefined) delete next.deadline; // The old name of the same thing.
  if (steps) next.checklists = steps.map((item) => ({ id: one.checklists?.find(({ text }) => text === item.text)?.id ?? randomUUID(), text: item.text, completed: item.done }));
  return next;
}

export function newBoard(lists: readonly { name: string; cards: CardIn[] }[]): Data {
  const columns = lists.map(({ name }, order): BoardColumn => ({ id: `col-${randomUUID().slice(0, 8)}`, title: name, order }));
  let order = 0;
  return { columns, cards: lists.flatMap(({ cards }, n) => cards.map((one) => fill({ id: `card-${randomUUID()}`, columnId: columns[n]!.id, title: one.title!, order: order++ }, one))) };
}

export function applyBoard(data: Data, steps: readonly z.infer<typeof step>[]): { data: Data; added: string[] } {
  const byOrder = (a: { order: number }, b: { order: number }) => a.order - b.order;
  const columns = [...data.columns].sort(byOrder);
  let cards = [...data.cards].sort(byOrder);
  const added: string[] = [];
  const list = (which: string) => {
    const found = columns.findIndex((one) => one.id === which);
    if (found < 0) throw new NotesError(`There is no list "${which}" on this board. It has ${columns.map((one) => `${one.title} (${one.id})`).join(', ')}.`);
    return found;
  };
  const find = (which: string) => {
    const found = cards.find((one) => one.id === which);
    if (!found) throw new NotesError(`There is no card "${which}" on this board.`);
    return found;
  };
  /** Among the cards of its list. All cards share one row of numbers. */
  const insert = (one: BoardCard, where?: number) => {
    const same = cards.filter((other) => other.columnId === one.columnId);
    const before = where === undefined ? undefined : same[where];
    const spot = before ? cards.indexOf(before) : cards.length;
    cards = [...cards.slice(0, spot), one, ...cards.slice(spot)];
  };
  steps.forEach((one, n) => {
    try {
      switch (one.do) {
        case 'add-list': {
          const listId = one.id ?? `col-${randomUUID().slice(0, 8)}`;
          if (columns.some((other) => other.id === listId)) throw new NotesError(`There already is a list "${listId}".`);
          columns.splice(one.at ?? columns.length, 0, { id: listId, title: one.name, order: 0 });
          added.push(listId);
          break;
        }
        case 'change-list': {
          const [old] = columns.splice(list(one.listId), 1) as [BoardColumn];
          columns.splice(one.at ?? data.columns.findIndex(({ id: own }) => own === old.id), 0, { ...old, ...(one.name && { title: one.name }) });
          break;
        }
        case 'remove-list': {
          const spot = list(one.listId);
          if (columns.length === 1) throw new NotesError('A board keeps at least one list.');
          const held = cards.filter((other) => other.columnId === one.listId);
          if (held.length) {
            if (!one.moveCardsTo) throw new NotesError(`"${columns[spot]!.title}" has ${held.length} cards. Say with moveCardsTo where they go.`);
            if (one.moveCardsTo === one.listId) throw new NotesError('The cards can\'t go to the list that is removed.');
            list(one.moveCardsTo);
            cards = [...cards.filter((other) => !held.includes(other)), ...held.map((other) => ({ ...other, columnId: one.moveCardsTo! }))];
          }
          columns.splice(spot, 1);
          break;
        }
        case 'add-card': {
          list(one.listId);
          const made = fill({ id: `card-${randomUUID()}`, columnId: one.listId, title: one.title, order: 0 }, one);
          insert(made, one.at);
          added.push(made.id);
          break;
        }
        case 'change-card': {
          const old = find(one.cardId);
          cards = cards.map((other) => (other === old ? fill(old, one) : other));
          break;
        }
        case 'move-card': {
          list(one.listId);
          const old = find(one.cardId);
          cards = cards.filter((other) => other !== old);
          insert({ ...old, columnId: one.listId, updatedAt: new Date().toISOString() }, one.at);
          break;
        }
        case 'remove-card': {
          const old = find(one.cardId);
          cards = cards.filter((other) => other !== old);
        }
      }
    } catch (error) {
      throw error instanceof NotesError && steps.length > 1 ? new NotesError(`Step ${n + 1} (${one.do}): ${error.message} Nothing was changed.`) : error;
    }
  });
  return { data: { ...data, columns: columns.map((one, order) => ({ ...one, order })), cards: cards.map((one, order) => ({ ...one, order })) }, added };
}

export const boardTools: NotesTool[] = [{
  name: 'edit_board', writes: true, destructive: true, title: 'Edit a board',
  description: 'Changes the lists and cards of a note that is a board, in order, all or none. Read the note first for the ids. What you leave out of a card stays; null takes it away. A board inside a page is a tile: use edit_note for it.',
  schema: z.object({ noteId: id, seen: z.string().optional().describe('From read_note.'), steps: z.array(step).min(1).max(200) }),
  run: (workspace: Workspace, args: { noteId: string; seen?: string; steps: z.infer<typeof step>[] }) => workspace.change(async (draft) => {
    const note = await draft.note(args.noteId);
    checkSeen(note, args.seen);
    if (note.contentType !== 'kanban' || !note.kanbanData) throw new NotesError('That note is a page, not a board. Use edit_note.');
    const { data, added } = applyBoard(note.kanbanData, args.steps);
    const next = touched({ ...note, kanbanData: data });
    draft.putNote(next);
    draft.say(`edit board "${note.title}"`);
    return { ok: true, noteId: note.id, seen: seenOf(next), ...(added.length && { added }) };
  }),
}];
