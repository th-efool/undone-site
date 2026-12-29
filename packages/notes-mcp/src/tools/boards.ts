import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { NotesError, type BoardCard, type BoardColumn, type BoardLabel, type NoteRecord } from '../storage/types';
import type { Workspace } from '../storage/workspace';
import { applyCardFinishedRules } from '../../../notes-board/src/NotesKanban/automations';
import { appendHistory, HUE_LIST, isFinishingColumn, type BoardAutomations, type Card } from '../../../notes-board/src/NotesKanban/board';
import type { NotesTool } from './index';
import { card, id, list as look } from './schemas';
import { checkSeen, seenOf, touched } from './common';

type Data = NonNullable<NoteRecord['kanbanData']>;
type CardIn = { title?: string; description?: string | null; priority?: BoardCard['priority'] | null; dueDate?: string | null; minutes?: number | null; plannedAt?: string | null; repeat?: string | null; labels?: string[]; steps?: { text: string; done: boolean }[] };
type ListIn = { name?: string; color?: string; limit?: number | null; finishes?: boolean };

const at = z.number().int().min(0).optional().describe('Counted from 0. Left out: at the end.');
const step = z.discriminatedUnion('do', [
  z.object({ do: z.literal('add-list'), id: id.optional().describe('An id of your own, to use in the same call.'), name: z.string().trim().min(1).max(200), ...look, at }),
  z.object({ do: z.literal('change-list'), listId: id, name: z.string().trim().min(1).max(200).optional(), ...look, at }),
  z.object({ do: z.literal('remove-list'), listId: id, moveCardsTo: id.optional().describe('Needed when it has cards.') }),
  z.object({ do: z.literal('add-card'), listId: id, at, ...card, title: z.string().trim().min(1).max(500) }),
  z.object({ do: z.literal('change-card'), cardId: id, ...card }),
  z.object({ do: z.literal('move-card'), cardId: id, listId: id, at }),
  z.object({ do: z.literal('remove-card'), cardId: id }).describe('Puts it in the archive of the board.'),
  z.object({ do: z.literal('restore-card'), cardId: id }),
]);

/** Only what is given changes. Null takes away. */
function fill(one: BoardCard, { title, description, priority, dueDate, minutes, plannedAt, repeat, labels, steps }: CardIn, all: BoardLabel[]): BoardCard {
  const next: BoardCard = { ...one, ...(title && { title }), updatedAt: new Date().toISOString() };
  for (const [key, value] of Object.entries({ description, priority, dueDate, minutes, plannedAt, repeat })) {
    if (value === undefined) continue;
    if (value === null || value === '') delete next[key];
    else next[key] = value;
  }
  if (dueDate !== undefined) delete next.deadline; // The old name of the same thing.
  if (labels) next.labelIds = [...new Set(labels.map((name) => {
    let found = all.find((label) => label.name.toLowerCase() === name.toLowerCase());
    if (!found) all.push(found = { id: `label-${randomUUID().slice(0, 8)}`, name, hue: HUE_LIST[all.length % HUE_LIST.length]! });
    return found.id;
  }))];
  if (steps) next.checklists = steps.map((item) => ({ id: one.checklists?.find(({ text }) => text === item.text)?.id ?? randomUUID(), text: item.text, completed: item.done }));
  return next;
}

const stamp = () => new Date().toISOString();
const said = (one: BoardCard, text: string) => appendHistory(one as unknown as Card, text);
const finishes = (one: BoardColumn) => isFinishingColumn({ ...one, label: one.title } as Parameters<typeof isFinishingColumn>[0]);

function shape(one: BoardColumn, { name, color, limit, finishes: ends }: ListIn): BoardColumn {
  const next: BoardColumn = { ...one, ...(name && { title: name }), ...(color && { hue: color }), ...(ends !== undefined && { finishes: ends }), ...(limit && { limit }) };
  if (limit === null) delete next.limit;
  return next;
}

function blank(at: BoardColumn, title: string): BoardCard {
  const now = stamp();
  return { id: `card-${randomUUID()}`, columnId: at.id, title, order: 0, createdAt: now, history: [{ text: 'Made this card', at: now }], ...(finishes(at) && { doneAt: now }) };
}

export function newBoard(lists: readonly (ListIn & { name: string; cards: CardIn[] })[]): Data {
  const columns = lists.map((one, order) => shape({ id: `col-${randomUUID().slice(0, 8)}`, title: one.name, order }, one));
  const labels: BoardLabel[] = [];
  const cards = lists.flatMap((one, n) => one.cards.map((made) => fill(blank(columns[n]!, made.title!), made, labels)));
  return { columns, cards: cards.map((one, order) => ({ ...one, order })), ...(labels.length && { labels }) };
}

/** A board for reading: the cards in their lists, and by name what the archive holds. */
export function readBoard({ columns, cards, labels = [] }: Data = { columns: [], cards: [] }) {
  const byOrder = (a: { order: number }, b: { order: number }) => a.order - b.order;
  const away = cards.filter((one) => one.archivedAt);
  return {
    lists: [...columns].sort(byOrder).map(({ order: _, id: listId, title: name, hue: color, ...more }) => ({
      id: listId, name, ...(color && { color }), ...more, ...(finishes({ id: listId, title: name, order: 0, ...more }) && { finishes: true }),
      cards: cards.filter((one) => one.columnId === listId && !one.archivedAt).sort(byOrder).map(({ columnId: _c, order: _o, updatedAt: _u, attachments, assetFileIds: _a, history: _h, checklists, labelIds, ...rest }) => ({
        ...rest,
        ...(labelIds?.length && { labels: labelIds.map((one) => labels.find((label) => label.id === one)?.name ?? one) }),
        ...(checklists?.length && { steps: checklists.map(({ text, completed }) => ({ text, done: completed })) }),
        ...(Array.isArray(attachments) && attachments.length && { files: (attachments as { name?: string }[]).map((file) => file.name) }),
      })),
    })),
    ...(away.length && { archived: away.slice(-100).map(({ id: cardId, title }) => ({ id: cardId, title })) }),
  };
}

export function applyBoard(data: Data, steps: readonly z.infer<typeof step>[]): { data: Data; added: string[] } {
  const byOrder = (a: { order: number }, b: { order: number }) => a.order - b.order;
  const columns = [...data.columns].sort(byOrder);
  let cards = [...data.cards].sort(byOrder);
  const labels = [...(data.labels ?? [])];
  const added: string[] = [];
  const list = (which: string) => {
    const found = columns.findIndex((one) => one.id === which);
    if (found < 0) throw new NotesError(`There is no list "${which}" on this board. It has ${columns.map((one) => `${one.title} (${one.id})`).join(', ')}.`);
    return found;
  };
  const find = (which: string) => {
    const found = cards.find((one) => one.id === which && !one.archivedAt);
    if (!found) throw new NotesError(`There is no card "${which}" on this board.`);
    return found;
  };
  /** To another list, with all that happens in the app when a card gets there. */
  const arrive = (one: BoardCard, to: string): BoardCard => {
    if (one.columnId === to) return one;
    const goal = columns[list(to)]!;
    const next: BoardCard = { ...one, columnId: to };
    if (finishes(goal)) return applyCardFinishedRules(next as unknown as Card, data.automations as BoardAutomations | undefined) as unknown as BoardCard;
    const { doneAt: _d, returnAt: _r, ...open } = next;
    return { ...open, columnId: to, updatedAt: stamp(), history: said(one, `Moved to ${goal.title}`) } as BoardCard;
  };
  /** Among the cards of its list. All cards share one row of numbers. */
  const insert = (one: BoardCard, where?: number) => {
    const same = cards.filter((other) => other.columnId === one.columnId && !other.archivedAt);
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
          columns.splice(one.at ?? columns.length, 0, shape({ id: listId, title: one.name, order: 0 }, one));
          added.push(listId);
          break;
        }
        case 'change-list': {
          const [old] = columns.splice(list(one.listId), 1) as [BoardColumn];
          columns.splice(one.at ?? data.columns.findIndex(({ id: own }) => own === old.id), 0, shape(old, one));
          break;
        }
        case 'remove-list': {
          const spot = list(one.listId);
          if (columns.length === 1) throw new NotesError('A board keeps at least one list.');
          const held = cards.filter((other) => other.columnId === one.listId);
          const shown = held.filter((other) => !other.archivedAt);
          if (held.length) {
            // What is archived only needs some list to come back to.
            const goal = one.moveCardsTo ?? (shown.length ? undefined : columns[spot ? spot - 1 : 1]!.id);
            if (!goal) throw new NotesError(`"${columns[spot]!.title}" has ${shown.length} cards. Say with moveCardsTo where they go.`);
            if (goal === one.listId) throw new NotesError('The cards can\'t go to the list that is removed.');
            list(goal);
            cards = [...cards.filter((other) => !held.includes(other)), ...held.map((other) => (other.archivedAt ? { ...other, columnId: goal } : arrive(other, goal)))];
          }
          columns.splice(spot, 1);
          break;
        }
        case 'add-card': {
          const made = fill(blank(columns[list(one.listId)]!, one.title), one, labels);
          insert(made, one.at);
          added.push(made.id);
          break;
        }
        case 'change-card': {
          const old = find(one.cardId);
          cards = cards.map((other) => (other === old ? fill(old, one, labels) : other));
          break;
        }
        case 'move-card': {
          list(one.listId);
          const old = find(one.cardId);
          cards = cards.filter((other) => other !== old);
          insert(arrive(old, one.listId), one.at);
          break;
        }
        case 'remove-card': {
          const old = find(one.cardId);
          cards = cards.map((other) => (other === old ? { ...old, archivedAt: stamp(), updatedAt: stamp(), history: said(old, 'Archived') } : other));
          break;
        }
        case 'restore-card': {
          const old = cards.find((other) => other.id === one.cardId && other.archivedAt);
          if (!old) throw new NotesError(`There is no card "${one.cardId}" in the archive of this board.`);
          const { archivedAt: _, ...back } = old;
          cards = cards.map((other) => (other === old ? { ...back, updatedAt: stamp(), history: said(old, 'Brought back from the archive') } : other));
        }
      }
    } catch (error) {
      throw error instanceof NotesError && steps.length > 1 ? new NotesError(`Step ${n + 1} (${one.do}): ${error.message} Nothing was changed.`) : error;
    }
  });
  return { data: { ...data, ...(labels.length && { labels }), columns: columns.map((one, order) => ({ ...one, order })), cards: cards.map((one, order) => ({ ...one, order })) }, added };
}

export const boardTools: NotesTool[] = [{
  name: 'edit_board', writes: true, destructive: true, title: 'Edit a board',
  description: 'Changes the lists and cards of a note that is a board, in order, all or none. Read the note first for the ids. What you leave out of a card stays; null takes it away. Removed cards go to the archive of the board. A board inside a page is a tile: use edit_note for it.',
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
