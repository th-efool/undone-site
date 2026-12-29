import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { Page, SIDES, wordsOf, type Content, type FindPage } from '../notes/page';
import { NotesError, type NotebookRecord, type NoteRecord } from '../storage/types';
import type { View, Workspace } from '../storage/workspace';
import type { NotesTool } from './index';
import { card, content, day, id, markdown, newTile, place, side, title } from './schemas';
import { newBoard } from './boards';
import { checkSeen, KIND, placeOf, put, seenOf, touched, type Place } from './common';

const about = (note: NoteRecord) => ({
  id: note.id, title: note.title, notebookId: note.notebookId, kind: KIND[note.contentType], updatedAt: note.updatedAt,
  ...(note.tags?.length && { tags: note.tags }), ...(note.favorite && { favorite: true }), ...(placeOf(note) !== 'active' && { place: placeOf(note) }), ...(note.capture !== undefined && { collectsFromLessons: true }),
});
const newestFirst = (a: NoteRecord, b: NoteRecord) => (a.updatedAt < b.updatedAt ? 1 : -1);

/** Which note a `[[Name]]` means. Two of the same name mean none. */
export async function pagesByName(view: View, wanted: string): Promise<FindPage> {
  if (!wanted.includes('[[')) return () => null;
  const notes = (await view.notes()).filter((note) => placeOf(note) !== 'trash');
  return (name) => {
    const found = notes.filter((note) => note.title.trim().toLowerCase() === name.trim().toLowerCase());
    return found.length === 1 ? found[0]!.id : null;
  };
}

const damaged = (view: View) => (view.unreadable.size ? { damagedFiles: [...view.unreadable] } : {});

const step = z.discriminatedUnion('do', [
  newTile.extend({ do: z.literal('add') }),
  z.object({ do: z.literal('change'), id, append: markdown.optional().describe('For text: goes at the end instead of replacing it.'), ...content }),
  z.object({ do: z.literal('replace-text'), id, find: z.string().min(1).max(5000).describe('Has to be there exactly once, as plain words.'), replace: z.string().max(5000) }),
  z.object({ do: z.literal('join'), id, to: id, side: side.default('below') }),
  z.object({ do: z.literal('unjoin'), id }),
  z.object({ do: z.literal('link'), id, to: id, label: z.string().max(80).optional(), arrow: z.enum(['none', 'to', 'both']).default('none') }),
  z.object({ do: z.literal('unlink'), id, to: id }),
  z.object({ do: z.literal('remove'), id }),
  z.object({ do: z.literal('tidy') }),
  z.object({ do: z.literal('map'), center: id }),
]);
const listOf = z.object({ name: z.string().trim().min(1).max(200), cards: z.array(z.object({ ...card, title: z.string().trim().min(1).max(500) })).max(500).default([]) });

const readWords = (note: NoteRecord): string => {
  try {
    return wordsOf(note);
  } catch {
    return '';
  }
};

export const noteTools: NotesTool[] = [
  {
    name: 'list_notes', writes: false, title: 'List notebooks and notes',
    description: 'Notebooks, and notes with the last edited first. Start here for the ids. Shows titles only: read_note gives what is in one, search_notes finds words.',
    schema: z.object({
      notebookId: id.optional(), place: place.default('active').describe('archive: put away when finished. trash: thrown away.'), tag: z.string().optional(),
      limit: z.number().int().min(1).max(200).default(50), offset: z.number().int().min(0).default(0),
    }),
    async run(workspace: Workspace, args: { notebookId?: string; place: Place; tag?: string; limit: number; offset: number }) {
      const view = await workspace.view();
      const [notebooks, all] = await Promise.all([view.notebooks(), view.notes()]);
      const hidden = new Map(notebooks.map((one) => [one.id, placeOf(one)]));
      // A note goes where its notebook went.
      const where = (note: NoteRecord): Place => (note.archived || hidden.get(note.notebookId) === 'trash' ? 'trash' : note.away || hidden.get(note.notebookId) === 'archive' ? 'archive' : 'active');
      const shown = all.filter((note) => where(note) === args.place && (!args.notebookId || note.notebookId === args.notebookId) && (!args.tag || note.tags?.includes(args.tag))).sort(newestFirst);
      const next = args.offset + args.limit;
      return {
        notebooks: notebooks.filter((one) => placeOf(one) === args.place || shown.some((note) => note.notebookId === one.id)).sort((a, b) => a.order - b.order).map((one) => ({
          id: one.id, title: one.title, notes: all.filter((note) => note.notebookId === one.id && where(note) === args.place).length,
          ...(one.parentId && { inside: one.parentId }), ...(one.examOn && { examOn: one.examOn }), ...(one.favorite && { favorite: true }), ...(placeOf(one) !== 'active' && { place: placeOf(one) }),
        })),
        notes: shown.slice(args.offset, next).map(about),
        total: shown.length,
        ...(next < shown.length && { nextOffset: next }),
        ...damaged(view),
      };
    },
  },
  {
    name: 'search_notes', writes: false, title: 'Search notes',
    description: 'Finds notes that have all the words: in titles, tags, text, tables, boards, captions and words read from pictures. Shows where they stand.',
    schema: z.object({ query: z.string().trim().min(1).max(200), notebookId: id.optional(), place: place.default('active'), limit: z.number().int().min(1).max(50).default(20) }),
    async run(workspace: Workspace, args: { query: string; notebookId?: string; place: Place; limit: number }) {
      const view = await workspace.view();
      const plain = (text: string) => text.toLowerCase().normalize('NFKD').replace(/\p{M}/gu, '');
      const wanted = [...new Set(plain(args.query).split(/\s+/).filter(Boolean))];
      const books = new Map((await view.notebooks()).map((one) => [one.id, placeOf(one)]));
      const hits = (await view.notes()).flatMap((note) => {
        const where = note.archived || books.get(note.notebookId) === 'trash' ? 'trash' : note.away || books.get(note.notebookId) === 'archive' ? 'archive' : 'active';
        if (where !== args.place || (args.notebookId && note.notebookId !== args.notebookId)) return [];
        const page = note.contentType === 'canvas' ? safely(() => new Page(note.canvasData)) : null;
        const parts = page && !page.drawing
          ? page.list().map((tile) => ({ tile: tile.id, text: page.words(tile) }))
          : [{ tile: undefined, text: readWords(note) }];
        const head = plain(`${note.title} ${(note.tags ?? []).join(' ')}`);
        const whole = `${head}\n${plain(parts.map(({ text }) => text).join('\n'))}`;
        if (!wanted.every((word) => whole.includes(word))) return [];
        const found = parts.map((part) => ({ ...part, plain: plain(part.text) })).map((part) => ({ ...part, count: wanted.filter((word) => part.plain.includes(word)).length })).filter(({ count }) => count).sort((a, b) => b.count - a.count).slice(0, 3);
        const score = wanted.filter((word) => head.includes(word)).length * 10 + (head.includes(plain(args.query)) ? 20 : 0) + (whole.includes(plain(args.query)) ? 5 : 0) + (note.favorite ? 1 : 0);
        return [{ note, score, places: found.map((part) => {
          const at = Math.max(0, Math.min(...wanted.map((word) => part.plain.indexOf(word)).filter((n) => n >= 0)) - 60);
          return { ...(part.tile && { tile: part.tile }), text: `${at ? '…' : ''}${part.text.slice(at, at + 220).replace(/\s+/g, ' ').trim()}${part.text.length > at + 220 ? '…' : ''}` };
        }) }];
      }).sort((a, b) => b.score - a.score || newestFirst(a.note, b.note));
      return { found: hits.length, notes: hits.slice(0, args.limit).map(({ note, places }) => ({ ...about(note), places })), ...damaged(view) };
    },
  },
  {
    name: 'read_note', writes: false, title: 'Read a note',
    description: 'Everything in a note. A page comes as its tiles, each with an id for edit_note; a board as lists with cards for edit_board. `seen` can be sent back with an edit, which is then refused if somebody changed the note meanwhile.',
    schema: z.object({ noteId: id, tiles: z.array(id).max(200).optional().describe('Only these tiles.'), offset: z.number().int().min(0).default(0).describe('Go on from `nextOffset` of the call before.') }),
    async run(workspace: Workspace, args: { noteId: string; tiles?: string[]; offset: number }) {
      const view = await workspace.view();
      const note = await view.note(args.noteId);
      const head = { ...about(note), seen: seenOf(note) };
      if (note.contentType === 'kanban') {
        const { columns = [], cards = [] } = note.kanbanData ?? {};
        const byOrder = (a: { order: number }, b: { order: number }) => a.order - b.order;
        return { ...head, lists: [...columns].sort(byOrder).map(({ order: _, id: listId, title: name, ...more }) => ({ id: listId, name, ...more, cards: cards.filter((one) => one.columnId === listId).sort(byOrder).map(({ columnId: _c, order: _o, updatedAt: _u, attachments, assetFileIds: _a, history: _h, checklists, ...rest }) => ({ ...rest, ...(checklists?.length && { steps: checklists.map(({ text, completed }) => ({ text, done: completed })) }), ...(Array.isArray(attachments) && attachments.length && { files: (attachments as { name?: string }[]).map((file) => file.name) }) })) })) };
      }
      if (note.contentType === 'markdown') return { ...head, markdown: wordsOf(note).slice(args.offset, args.offset + 80_000), ...(wordsOf(note).length > args.offset + 80_000 && { nextOffset: args.offset + 80_000 }) };
      const page = new Page(note.canvasData);
      if (page.drawing) return { ...head, drawing: 'A page from before tiles. It can only be changed in Undone.', markdown: page.markdown().slice(0, 80_000) };
      const all = args.tiles ? args.tiles.map((one) => page.get(one)) : page.list();
      const tiles = [];
      let size = 0;
      let n = args.offset;
      for (; n < all.length; n += 1) {
        const tile = page.describe(all[n]!);
        size += JSON.stringify(tile).length;
        if (tiles.length && size > 80_000) break;
        tiles.push(tile);
      }
      return { ...head, tiles, ...(n < all.length && { nextOffset: n, tilesInAll: all.length }) };
    },
  },
  {
    name: 'create_note', writes: true, title: 'Create a note',
    description: 'A new note: a page from Markdown (each part under a # or ## heading becomes a tile, tables become tables joined to theirs), a page from tiles of any kind, or a board of its own from lists. Without a heading the Markdown stays one tile. Keep tiles short: one idea each.',
    schema: z.object({
      title, notebookId: id.optional().describe('Can be left out when there is only one notebook.'), tags: z.array(z.string().trim().min(1).max(60)).max(30).optional(), favorite: z.boolean().optional(),
      markdown: markdown.optional().describe(content.markdown.description!), oneTile: z.boolean().default(false).describe('Keep the Markdown in one tile.'),
      tiles: z.array(newTile).max(200).optional(), links: z.array(z.object({ from: id, to: id, label: z.string().max(80).optional(), arrow: z.enum(['none', 'to', 'both']).default('none') })).max(300).optional().describe('Lines between tiles, by the ids you gave them.'),
      map: id.optional().describe('Arrange the linked tiles around this one, as a mind map.'),
      lists: z.array(listOf).min(1).max(30).optional().describe('Makes a board instead of a page. The last list is for what is done.'),
    }).refine((args) => !args.lists || (!args.markdown && !args.tiles && !args.links && !args.map), 'lists make a board, which can\'t have markdown, tiles, links or map'),
    run: (workspace: Workspace, args: { title: string; notebookId?: string; tags?: string[]; favorite?: boolean; markdown?: string; oneTile: boolean; tiles?: z.infer<typeof newTile>[]; links?: { from: string; to: string; label?: string; arrow: 'none' | 'to' | 'both' }[]; map?: string; lists?: z.infer<typeof listOf>[] }) => workspace.change(async (draft) => {
      const books = (await draft.notebooks()).filter((one) => placeOf(one) === 'active');
      if (!args.notebookId && books.length > 1) throw new NotesError(`Say which notebook: ${books.map((one) => `${one.title} (${one.id})`).join(', ')}.`);
      const now = new Date().toISOString();
      let notebookId = args.notebookId ?? books[0]?.id;
      if (args.notebookId) await draft.notebook(args.notebookId);
      if (!notebookId) {
        notebookId = `nb-${randomUUID()}`;
        draft.putNotebook({ id: notebookId, title: 'Notes', color: '#4f46e5', favorite: false, archived: false, order: 0, createdAt: now, updatedAt: now });
      }
      const base = {
        id: `note-${randomUUID()}`, notebookId, title: args.title, order: (await draft.notes()).filter((note) => note.notebookId === notebookId).length,
        createdAt: now, updatedAt: now, tags: args.tags ?? [], favorite: args.favorite ?? false, archived: false,
      };
      let note: NoteRecord;
      if (args.lists) note = { ...base, contentType: 'kanban', kanbanData: newBoard(args.lists) };
      else {
        const page = new Page(undefined, await pagesByName(draft, JSON.stringify([args.markdown, args.tiles])));
        if (args.markdown) page.addMarkdown(args.markdown, args.oneTile);
        for (const { id: own, kind, joinTo, side: at, around, ...what } of args.tiles ?? []) page.add(kind, what as Content, { id: own, joinTo, side: at && SIDES[at], around });
        for (const { from, to, ...how } of args.links ?? []) page.link(from, to, how);
        if (args.map) page.map(args.map);
        note = { ...base, contentType: 'canvas', canvasData: page.save() };
      }
      draft.putNote(note);
      draft.say(`create "${note.title}"`);
      return { ...about(note), seen: seenOf(note), ...(note.contentType === 'canvas' && { tiles: new Page(note.canvasData).list().map((tile) => tile.id) }) };
    }),
  },
  {
    name: 'edit_note', writes: true, destructive: true, title: 'Edit a page',
    description: [
      'Changes the tiles of a page, in order, all or none. Read the note first. Everything you don\'t name stays exactly as it is.',
      'add: a new tile. change: other content or colour (what is left out stays). replace-text: a few words. join / unjoin: stick to another tile or take off. link / unlink: a line between tiles. remove. tidy: whole shapes side by side. map: linked tiles around one, as a mind map.',
      'For small corrections use replace-text, for additions `append` or `add`: replacing the whole text of a tile loses what Markdown can\'t say, such as underlines.',
    ].join('\n'),
    schema: z.object({ noteId: id, seen: z.string().optional().describe('From read_note.'), steps: z.array(step).min(1).max(200), addMarkdown: markdown.optional().describe('Adds this as new tiles after the steps, split like in create_note.') }).or(
      z.object({ noteId: id, seen: z.string().optional(), addMarkdown: markdown, steps: z.array(step).max(0).optional() })),
    run: (workspace: Workspace, args: { noteId: string; seen?: string; steps?: z.infer<typeof step>[]; addMarkdown?: string }) => workspace.change(async (draft) => {
      const note = await draft.note(args.noteId);
      checkSeen(note, args.seen);
      if (note.contentType !== 'canvas') throw new NotesError('That note is a board. Use edit_board.');
      const page = new Page(note.canvasData, await pagesByName(draft, JSON.stringify(args)));
      if (page.drawing) page.save();
      const added: string[] = [];
      (args.steps ?? []).forEach((one, n) => {
        try {
          switch (one.do) {
            case 'add': {
              const { do: _, id: own, kind, joinTo, side: at, around, ...what } = one;
              added.push(page.add(kind, what as Content, { id: own, joinTo, side: at && SIDES[at], around }).id);
              break;
            }
            case 'change': {
              const { do: _, id: which, append, ...what } = one;
              page.update(which, what as Content, append);
              break;
            }
            case 'replace-text': page.replaceText(one.id, one.find, one.replace); break;
            case 'join': page.join(one.id, one.to, SIDES[one.side]); break;
            case 'unjoin': page.unjoin(one.id); break;
            case 'link': page.link(one.id, one.to, one); break;
            case 'unlink': page.link(one.id, one.to, null); break;
            case 'remove': page.remove(one.id); break;
            case 'tidy': page.tidy(); break;
            case 'map': page.map(one.center); break;
          }
        } catch (error) {
          throw error instanceof NotesError && args.steps!.length > 1 ? new NotesError(`Step ${n + 1} (${one.do}): ${error.message} Nothing was changed.`) : error;
        }
      });
      if (args.addMarkdown) added.push(...page.addMarkdown(args.addMarkdown));
      const next = touched({ ...note, canvasData: page.save() });
      draft.putNote(next);
      draft.say(`edit "${note.title}"`);
      return { ok: true, noteId: note.id, seen: seenOf(next), ...(added.length && { added }) };
    }),
  },
  {
    name: 'organize_notes', writes: true, title: 'Organize notes',
    description: 'Renames, moves, tags, stars, archives, throws away, brings back or copies up to 200 notes at once, all or none. Nothing is deleted for good: that only a person can do, in the Trash.',
    schema: z.object({ changes: z.array(z.object({
      noteId: id, title: title.optional(), notebookId: id.optional(), tags: z.array(z.string().trim().min(1).max(60)).max(30).optional().describe('Replaces them all.'), favorite: z.boolean().optional(),
      place: place.optional(), copy: z.boolean().optional().describe('Leave the note and do this to a copy of it.'),
    })).min(1).max(200) }),
    run: (workspace: Workspace, args: { changes: { noteId: string; title?: string; notebookId?: string; tags?: string[]; favorite?: boolean; place?: Place; copy?: boolean }[] }) => workspace.change(async (draft) => {
      const out = [];
      for (const { noteId, copy, place: where, notebookId, ...what } of args.changes) {
        const note = await draft.note(noteId);
        if (notebookId && placeOf(await draft.notebook(notebookId)) === 'trash') throw new NotesError('That notebook is in the Trash.');
        const given = Object.fromEntries(Object.entries({ ...what, notebookId }).filter(([, value]) => value !== undefined));
        const now = new Date().toISOString();
        const { capture: _, ...plain } = note;
        const next = put(copy ? { ...structuredClone(plain), id: `note-${randomUUID()}`, title: `${note.title} copy`.slice(0, 200), createdAt: now, updatedAt: now, ...given } : touched({ ...note, ...given }), where);
        draft.putNote(next as NoteRecord);
        draft.say(`${copy ? 'copy' : where && where !== placeOf(note) ? { active: 'bring back', archive: 'archive', trash: 'throw away' }[where] : 'organize'} "${note.title}"`);
        out.push(about(next as NoteRecord));
      }
      return { notes: out };
    }),
  },
  {
    name: 'organize_notebooks', writes: true, title: 'Organize notebooks',
    description: 'Makes notebooks (leave notebookId out) or changes them: name, colour, the day of an exam, which notebook they are inside, archive, trash. A notebook takes its notes along to the archive or the trash.',
    schema: z.object({ changes: z.array(z.object({
      notebookId: id.optional(), title: title.optional(), color: z.enum(['blue', 'amber', 'green', 'red', 'violet']).optional(), favorite: z.boolean().optional(),
      examOn: day.nullable().optional().describe('Study cards come back in time for this day.'), insideOf: id.nullable().optional().describe('A notebook to put it in. One level only. Null takes it out.'), place: place.optional(),
    })).min(1).max(50) }),
    run: (workspace: Workspace, args: { changes: { notebookId?: string; title?: string; color?: keyof typeof BOOK_COLORS; favorite?: boolean; examOn?: string | null; insideOf?: string | null; place?: Place }[] }) => workspace.change(async (draft) => {
      const out = [];
      for (const { notebookId, title: name, color, favorite, examOn, insideOf, place: where } of args.changes) {
        const all = await draft.notebooks();
        const now = new Date().toISOString();
        if (!notebookId && !name) throw new NotesError('A new notebook needs a title.');
        const before: NotebookRecord = notebookId ? await draft.notebook(notebookId) : { id: `nb-${randomUUID()}`, title: name!, color: '#4f46e5', favorite: false, archived: false, order: Math.max(-1, ...all.map((one) => one.order)) + 1, createdAt: now, updatedAt: now };
        if (insideOf) {
          const outer = await draft.notebook(insideOf);
          if (outer.id === before.id || outer.parentId || all.some((one) => one.parentId === before.id)) throw new NotesError('Notebooks go one level deep: neither may a notebook inside another hold more, nor one that holds others go inside.');
        }
        const next = put({ ...before, ...(name && { title: name }), ...(color && { color: BOOK_COLORS[color] }), ...(favorite !== undefined && { favorite }), ...(examOn !== undefined && { examOn: examOn ?? undefined }), ...(insideOf !== undefined && { parentId: insideOf ?? undefined }) }, where);
        const clean = Object.fromEntries(Object.entries(notebookId ? touched(next) : next).filter(([, value]) => value !== undefined)) as unknown as NotebookRecord;
        draft.putNotebook(clean);
        draft.say(`${notebookId ? 'change' : 'create'} notebook "${clean.title}"`);
        out.push({ id: clean.id, title: clean.title, place: placeOf(clean) });
      }
      return { notebooks: out };
    }),
  },
];

/** The five colours the app offers for notebooks. */
const BOOK_COLORS = { blue: '#4f46e5', amber: '#f59e0b', green: '#10b981', red: '#ef4444', violet: '#8b5cf6' } as const;

function safely<T>(run: () => T): T | null {
  try {
    return run();
  } catch {
    return null;
  }
}

