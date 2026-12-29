import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { nextDay, repeatLabel } from '../../../notes-board/src/NotesTiles/when';
import { isDue, remember, type Grade } from '../../../notes-board/src/NotesTiles/study';
import { Page } from '../notes/page';
import { NotesError, type NoteRecord, type TaskRecord } from '../storage/types';
import type { View, Workspace } from '../storage/workspace';
import type { NotesTool } from './index';
import { touched } from './common';
import { day, id, priority } from './schemas';

const pad = (n: number) => String(n).padStart(2, '0');
const clock = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'write it like 15:30');
/** `15:30` as the app keeps it: `3:30 PM`. */
const stored = (minutes: number) => { const n = minutes % 1440; const hour = Math.floor(n / 60); return `${hour % 12 || 12}:${pad(n % 60)} ${hour < 12 ? 'AM' : 'PM'}`; };
const inMinutes = (time: string) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3));
const read = (time?: string): number | null => { const m = time?.match(/^(\d{1,2}):(\d{2}) (AM|PM)$/); return m ? ((Number(m[1]) % 12) + (m[3] === 'PM' ? 12 : 0)) * 60 + Number(m[2]) : null; };
const localDay = (text: string) => { const [y, m, d] = text.split('-').map(Number); return new Date(y!, m! - 1, d); };
const dayText = (date: Date) => `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;

const shown = (task: TaskRecord) => {
  const [from, to] = [read(task.startTime), read(task.endTime)];
  const minutes = task.minutes ?? (from !== null && to !== null ? (to - from + 1440) % 1440 : undefined);
  return {
    id: task.id, title: task.title, date: task.date.slice(0, 10), ...(from !== null && { time: `${pad(Math.floor(from / 60))}:${pad(from % 60)}` }), ...(minutes && { minutes }),
    done: task.status === 'completed', ...(task.repeat && { repeat: task.repeat }), ...(task.steps?.length && { steps: task.steps }), ...(task.priority && { priority: task.priority }), ...(task.noteId && { noteId: task.noteId }), ...(task.id.startsWith('page:') && { writtenInNote: true }),
  };
};
const inOrder = (a: TaskRecord, b: TaskRecord) => (a.date.slice(0, 10) < b.date.slice(0, 10) ? -1 : a.date.slice(0, 10) > b.date.slice(0, 10) ? 1 : (read(a.startTime) ?? 1441) - (read(b.startTime) ?? 1441));

const fields = {
  title: z.string().trim().min(1).max(500).optional(), date: day.optional().describe('Like 2027-01-04. Work out words such as "Friday" from the day it is for the person.'),
  time: clock.nullable().optional().describe('Like 15:30.'), minutes: z.number().int().min(1).max(1440).nullable().optional().describe('How long it takes.'),
  repeat: z.string().max(100).nullable().optional().describe('Like "every day", "every Mon, Thu", "every weekday", "every 2 weeks" or "every 3 days after done".'),
  steps: z.array(z.object({ text: z.string().trim().min(1).max(500), done: z.boolean().default(false) })).max(100).optional().describe('Replaces them all.'), priority: priority.nullable().optional(),
};
type Fields = { title?: string; date?: string; time?: string | null; minutes?: number | null; repeat?: string | null; steps?: { text: string; done: boolean }[]; priority?: TaskRecord['priority'] | null };

function fill(task: TaskRecord, { time, minutes, repeat, priority: how, ...plain }: Fields): TaskRecord {
  const next: Record<string, unknown> = { ...task, ...Object.fromEntries(Object.entries(plain).filter(([, value]) => value !== undefined)) };
  if (repeat) {
    const label = repeatLabel(repeat.trim());
    if (!label) throw new NotesError(`"${repeat}" isn't a way to repeat. Write it like "every Mon, Thu", "every 2 weeks" or "every 3 days after done".`);
    next.repeat = label;
  } else if (repeat === null) delete next.repeat;
  if (how !== undefined) next.priority = how ?? undefined;
  if (time !== undefined || minutes !== undefined) {
    const before = shown(task);
    const start = time === undefined ? read(task.startTime) : time === null ? null : inMinutes(time);
    const long = minutes === undefined ? before.minutes : minutes ?? undefined;
    Object.assign(next, { startTime: start === null ? undefined : stored(start), endTime: start === null || !long ? undefined : stored(start + long), minutes: long });
  }
  return Object.fromEntries(Object.entries(next).filter(([, value]) => value !== undefined)) as unknown as TaskRecord;
}

const step = z.discriminatedUnion('do', [
  z.object({ do: z.literal('add'), ...fields, title: z.string().trim().min(1).max(500), date: day, noteId: id.optional().describe('A note it belongs to.') }),
  z.object({ do: z.literal('change'), taskId: id, ...fields }),
  z.object({ do: z.literal('done'), taskId: id }),
  z.object({ do: z.literal('not-done'), taskId: id }),
  z.object({ do: z.literal('remove'), taskId: id }),
]);

/** Ticked the way the app does it: one that repeats leaves its finished turn behind and moves on to its next day. */
function finish(tasks: TaskRecord[], task: TaskRecord): TaskRecord[] {
  const now = Date.now();
  const next = task.repeat ? nextDay(task.repeat, localDay(task.date.slice(0, 10))) : null;
  if (!next) return tasks.map((one) => (one === task ? touched({ ...task, status: 'completed' as const }) : one));
  const { repeat: _r, remind: _m, pageDone: _d, pageDay: _p, ...turn } = task;
  const [y, m, d] = task.date.slice(0, 10).split('-').map(Number);
  const done: TaskRecord = { ...turn, id: `done:${task.id}~${y}-${m}-${d}`, repeatOf: task.id, status: 'completed', doneAt: now, createdAt: new Date(now).toISOString(), updatedAt: new Date(now).toISOString() };
  return [...tasks.filter((one) => one.id !== done.id).map((one) => (one === task ? touched({ ...task, date: dayText(next), ...(task.steps && { steps: task.steps.map((item) => ({ ...item, done: false })) }) }) : one)), done];
}

const pagesOf = async (view: View, only: { noteId?: string; notebookId?: string }): Promise<{ note: NoteRecord; page: Page; exam?: string }[]> => {
  const books = new Map((await view.notebooks()).map((one) => [one.id, one]));
  const notes = only.noteId ? [await view.note(only.noteId)] : (await view.notes()).filter((note) => !note.archived && !note.away && !books.get(note.notebookId)?.archived && !books.get(note.notebookId)?.away && (!only.notebookId || note.notebookId === only.notebookId));
  return notes.filter((note) => note.contentType === 'canvas').flatMap((note) => {
    try {
      const page = new Page(note.canvasData);
      return page.drawing ? [] : [{ note, page, exam: books.get(note.notebookId)?.examOn }];
    } catch {
      return [];
    }
  });
};

export const studyTools: NotesTool[] = [
  {
    name: 'list_tasks', writes: false, title: 'List tasks',
    description: 'Tasks by day and time. Without dates: everything that isn\'t done yet, also what is late.',
    schema: z.object({ from: day.optional(), to: day.optional(), show: z.enum(['open', 'done', 'all']).default('open'), limit: z.number().int().min(1).max(500).default(100) }),
    async run(workspace: Workspace, args: { from?: string; to?: string; show: 'open' | 'done' | 'all'; limit: number }) {
      const view = await workspace.view();
      const found = (await view.tasks()).filter((task) => (args.show === 'all' || (task.status === 'completed') === (args.show === 'done')) && (!args.from || task.date.slice(0, 10) >= args.from) && (!args.to || task.date.slice(0, 10) <= args.to)).sort(inOrder);
      return { tasks: found.slice(0, args.limit).map(shown), total: found.length, ...(view.unreadable.size && { damagedFiles: [...view.unreadable] }) };
    },
  },
  {
    name: 'edit_tasks', writes: true, destructive: true, title: 'Edit tasks',
    description: 'Adds, changes, ticks or removes tasks, in order, all or none. Ticking one that repeats moves it to its next day.',
    schema: z.object({ steps: z.array(step).min(1).max(200) }),
    run: (workspace: Workspace, args: { steps: z.infer<typeof step>[] }) => workspace.change(async (draft) => {
      let tasks = await draft.tasks();
      const changed = new Set<string>();
      for (const one of args.steps) {
        if (one.do === 'add') {
          const { do: _, noteId, ...what } = one;
          if (noteId) await draft.note(noteId);
          const now = new Date().toISOString();
          const made = fill({ id: `task-${randomUUID()}`, title: one.title, date: one.date, status: 'pending', color: '#3b82f6', ...(noteId && { noteId }), createdAt: now, updatedAt: now }, what);
          tasks = [...tasks, made];
          changed.add(made.id);
          draft.say(`add task "${made.title}"`);
          continue;
        }
        const task = tasks.find(({ id: own }) => own === one.taskId);
        if (!task) throw new NotesError(`There is no task "${one.taskId}". Nothing was changed.`);
        const inNote = task.id.startsWith('page:');
        if (one.do === 'done' && task.status !== 'completed') tasks = finish(tasks, task);
        else if (one.do === 'not-done') tasks = tasks.map((other) => (other === task ? touched({ ...task, status: 'pending' as const }) : other));
        else if (one.do === 'remove') {
          if (inNote) throw new NotesError(`"${task.title}" is written in note ${task.noteId}. Change it there with edit_note, or tick it here.`);
          tasks = tasks.filter((other) => other !== task);
        } else if (one.do === 'change') {
          const { do: _, taskId: _t, ...what } = one;
          if (inNote && Object.keys(what).some((key) => key !== 'date' && key !== 'steps')) throw new NotesError(`"${task.title}" is written in note ${task.noteId}. Here only its day and steps can change; the rest with edit_note.`);
          tasks = tasks.map((other) => (other === task ? touched(fill(task, what)) : other));
        }
        changed.add(task.id);
        draft.say(`${one.do} task "${task.title}"`);
      }
      draft.putTasks(tasks);
      return { tasks: tasks.filter((task) => changed.has(task.id)).map(shown) };
    }),
  },
  {
    name: 'list_study_cards', writes: false, title: 'List study cards',
    description: 'Study cards made from `Question :: Answer` lines and ==marked== words on pages, with what is due today first. To quiz somebody: show a question, wait for their answer, then give the right one, and save how it went with grade_study_cards.',
    schema: z.object({ noteId: id.optional(), notebookId: id.optional(), onlyDue: z.boolean().default(true), limit: z.number().int().min(1).max(200).default(30) }),
    async run(workspace: Workspace, args: { noteId?: string; notebookId?: string; onlyDue: boolean; limit: number }) {
      const all = (await pagesOf(await workspace.view(), args)).flatMap(({ note, page }) => page.list().flatMap((tile) => page.cards(tile).map((card) => ({ noteId: note.id, note: note.title, tile: tile.id, card, memory: tile.sr?.[card.key] }))));
      const due = all.filter(({ memory }) => isDue(memory));
      const cards = (args.onlyDue ? due : all).sort((a, b) => Number(!a.memory) - Number(!b.memory) || (a.memory?.step ?? 0) - (b.memory?.step ?? 0));
      return { inAll: all.length, due: due.length, cards: cards.slice(0, args.limit).map(({ card, memory, ...where }) => ({ ...where, key: card.key, question: card.question, answer: card.answer, ...(memory && { due: memory.due }) })) };
    },
  },
  {
    name: 'grade_study_cards', writes: true, title: 'Save how study cards went',
    description: 'Decides when each card comes back. again: wrong, comes back today. good: right. easy: right at once. Only for answers the person really gave.',
    schema: z.object({ grades: z.array(z.object({ noteId: id, tile: id, key: z.string().min(1).max(20_000).describe('From list_study_cards.'), grade: z.enum(['again', 'good', 'easy']) })).min(1).max(200) }),
    run: (workspace: Workspace, args: { grades: { noteId: string; tile: string; key: string; grade: Grade }[] }) => workspace.change(async (draft) => {
      const saved = [];
      for (const noteId of new Set(args.grades.map((one) => one.noteId))) {
        const [found] = await pagesOf(draft, { noteId });
        if (!found) throw new NotesError(`Note "${noteId}" has no study cards.`);
        for (const { tile: which, key, grade } of args.grades.filter((one) => one.noteId === noteId)) {
          const tile = found.page.get(which);
          if (!found.page.cards(tile).some((card) => card.key === key)) throw new NotesError(`There is no card "${key.slice(0, 80)}" in that tile any more.`);
          const memory = remember(tile.sr?.[key], grade, new Date(), found.exam);
          found.page.remember(which, { ...tile.sr, [key]: memory });
          saved.push({ key, due: memory.due });
        }
        draft.putNote(touched({ ...found.note, canvasData: found.page.save() }));
        draft.say(`study "${found.note.title}"`);
      }
      return { saved };
    }),
  },
];
