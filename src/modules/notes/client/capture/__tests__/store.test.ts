// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest';
import type { CanvasNoteRecord, NotebookRecord, NoteRecord } from '../../../shared/personal-workspace/contracts';
import { capturesIn, type El } from '../../../shared/capture/arrange';
import { DEFAULT_SETTINGS, type CaptureInput, type LessonPlace } from '../../../shared/capture/contracts';
import { mergeNotes } from '../../../shared/capture/mergeNotes';
import { canvasRepository } from '../../notes/repositories/canvas.repository';
import { LocalWorkspace } from '../../personal-workspace/local/facade';
import { keep, listLesson, moveTo, notebookOf, saveSettings, takeOut, tidyNote } from '../store';

const USER = 'capture-user';
const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
const place = (lesson: number, second = 0, more: Partial<LessonPlace> = {}): LessonPlace => ({
  cohortId: 'nets', cohortTitle: 'Neural nets', seasonId: 's1', seasonTitle: 'Basics', seasonOrder: 1, lessonId: `l${lesson}`,
  lessonTitle: `Lecture ${lesson}`, lessonOrder: lesson, chunkId: `l${lesson}p1`, chunkTitle: 'First piece', chunkOrder: 1, second, ...more,
});
const words = (lesson: number, second = 0, text = 'A thought', more: Partial<LessonPlace> = {}): CaptureInput => ({ kind: 'text', text, place: place(lesson, second, more) });
const picture = (lesson: number): CaptureInput => ({ kind: 'picture', place: place(lesson, 5), file: { dataUrl: PNG, mimeType: 'image/png', width: 16, height: 9 } });

let workspace: LocalWorkspace;
const repo = () => workspace.getRepository();
const notes = () => repo().getAllNotes<NoteRecord>();
const books = () => repo().getAllNotebooks<NotebookRecord>();
const drawing = async (id: string) => (await repo().getNote<CanvasNoteRecord>(id))!;
const lessonsIn = (note: NoteRecord) => {
  const els = (note as CanvasNoteRecord).canvasData.elements as El[];
  const x = (id: string) => els.find((el) => (el.customData?.capture as { id: string })?.id === id)!.x;
  return capturesIn(els).sort((a, b) => x(a.id) - x(b.id)).map(({ lessonOrder }) => lessonOrder);
};

beforeEach(async () => {
  LocalWorkspace.resetAllInstances();
  workspace = LocalWorkspace.getLocalWorkspace(USER, { useMemory: true });
  await workspace.open({ userId: USER });
  await repo().clearAll();
  canvasRepository.setActiveUserId(USER);
});

describe('keeping', () => {
  it('makes the notebook and the note at the first capture, and finds both again under other names', async () => {
    const first = await keep(USER, words(2));
    expect(first).toMatchObject({ noteTitle: '1.2 Lecture 2', notebookTitle: 'Neural nets', made: true });
    const [book] = await books();
    await workspace.saveNotebook({ ...book, title: 'Mine' });
    await workspace.saveCanvasScene(first.noteId, (await drawing(first.noteId)).canvasData, { title: 'Renamed' });
    const second = await keep(USER, words(2, 30));
    expect(second).toMatchObject({ noteId: first.noteId, noteTitle: 'Renamed', notebookTitle: 'Mine', made: false });
    expect(await books()).toHaveLength(1);
  });

  it('starts a new note when the old one is in the trash', async () => {
    const first = await keep(USER, words(1));
    await workspace.saveCanvasScene(first.noteId, (await drawing(first.noteId)).canvasData, { archived: true });
    expect((await keep(USER, words(1))).noteId).toBe(`${first.noteId}-2`);
  });

  it('stores a picture as a file, queued for GitHub with its note and notebook', async () => {
    const kept = await keep(USER, picture(1));
    expect((await repo().getAsset<{ mimeType: string }>(`${kept.id}-file`))?.mimeType).toBe('image/png');
    expect(new Set((await repo().getPendingOutbox()).map(({ entityType }) => entityType))).toEqual(new Set(['notebook', 'note', 'asset']));
    expect((await listLesson(USER, 'l1'))[0].picture).toBe(PNG);
  });

  it('keeps many at once without losing one', async () => {
    await Promise.all(Array.from({ length: 12 }, (_, i) => keep(USER, words(1, i))));
    expect(await listLesson(USER, 'l1')).toHaveLength(12);
    expect(await notes()).toHaveLength(1);
  });

  it('adds to what a closed tab had not saved yet', async () => {
    const kept = await keep(USER, words(1));
    const { canvasData } = await drawing(kept.noteId);
    await new Promise((done) => setTimeout(done, 5));
    workspace.updateCanvasEditorBuffer(kept.noteId, { ...canvasData, elements: [...canvasData.elements, { id: 'mine', type: 'rectangle', x: 900, y: 900, width: 5, height: 5 }] });
    await new Promise((done) => setTimeout(done, 20));
    await keep(USER, words(1, 9));
    const ids = (await drawing(kept.noteId)).canvasData.elements.map(({ id }) => id);
    expect(ids).toContain('mine');
    expect(await listLesson(USER, 'l1')).toHaveLength(2);
  });
});

describe('taking out and moving', () => {
  it('undoes the first capture without leaving an empty note', async () => {
    const kept = await keep(USER, words(1));
    const back = await takeOut(USER, kept.noteId, kept.id, true);
    expect(await notes()).toHaveLength(0);
    await back();
    expect(await listLesson(USER, 'l1')).toHaveLength(1);
  });

  it('moves one thing with its picture, and a whole lesson with what follows', async () => {
    const [one, two] = [await keep(USER, picture(1)), await keep(USER, words(1, 20))];
    const other = await keep(USER, words(2));
    const moved = await moveTo(USER, one, other.noteId, false);
    expect(moved.noteId).toBe(other.noteId);
    expect((await drawing(other.noteId)).canvasData.assetHashes).toHaveProperty(`${one.id}-file`);
    expect((await keep(USER, words(1, 40))).noteId).toBe(two.noteId);
    await moveTo(USER, two, other.noteId, true);
    expect((await keep(USER, words(1, 50))).noteId).toBe(other.noteId);
    expect((await drawing(two.noteId)).archived).toBe(true);
    expect(await listLesson(USER, 'l1')).toHaveLength(4);
  });

  it('makes a new note to move to', async () => {
    const [one] = [await keep(USER, words(1)), await keep(USER, words(1, 9))];
    const moved = await moveTo(USER, one, null, false);
    expect(moved.noteId).not.toBe(one.noteId);
    expect(await notes()).toHaveLength(2);
  });
});

describe('settings', () => {
  const season = { ...DEFAULT_SETTINGS, noteFor: 'season', groupBy: 'lesson' } as const;
  const change = { settings: season, rearrange: true, forNew: false };

  it('puts lecture 3 between 2 and 4 whatever the order it was watched in', async () => {
    const book = await notebookOf(USER, { id: 'nets', title: 'Neural nets' });
    await saveSettings(USER, book, { ...change, rearrange: false });
    const { noteId } = await keep(USER, words(4));
    await keep(USER, words(2));
    await keep(USER, words(3));
    expect(lessonsIn(await drawing(noteId))).toEqual([2, 3, 4]);
    await saveSettings(USER, (await books())[0], { ...change, settings: { ...season, groupOrder: 'watched' } });
    expect(lessonsIn(await drawing(noteId))).toEqual([4, 2, 3]);
  });

  it('brings notes per lesson together, and Undo splits them again', async () => {
    for (const lesson of [4, 2, 3]) await keep(USER, picture(lesson));
    const before = (await notes()).map(({ id }) => id).sort();
    const undo = await saveSettings(USER, (await books())[0], change);
    const live = (await notes()).filter((note) => !note.archived);
    expect(live).toHaveLength(1);
    expect(live[0].title).toBe('Basics');
    expect(lessonsIn(live[0])).toEqual([2, 3, 4]);
    expect(Object.keys((live[0] as CanvasNoteRecord).canvasData.assetHashes!)).toHaveLength(3);
    await undo();
    expect((await notes()).filter((note) => !note.archived).map(({ id }) => id).sort()).toEqual(before);
    expect((await books())[0].capture?.settings.noteFor).toBe('lesson');
  });

  it('splits one note into one per lesson, and leaves what the person drew', async () => {
    await saveSettings(USER, await notebookOf(USER, { id: 'nets', title: 'Neural nets' }), change);
    const { noteId } = await keep(USER, words(1));
    await keep(USER, words(2));
    const { canvasData } = await drawing(noteId);
    await workspace.saveCanvasScene(noteId, { ...canvasData, elements: [...canvasData.elements, { id: 'mine', type: 'ellipse', x: 4000, y: 4000, width: 9, height: 9 }] });
    await saveSettings(USER, (await books())[0], { ...change, settings: DEFAULT_SETTINGS });
    const live = (await notes()).filter((note) => !note.archived);
    expect(live).toHaveLength(3);
    expect((await drawing(noteId)).canvasData.elements.map(({ id }) => id)).toEqual(['mine']);
    expect((await keep(USER, words(3))).noteId).not.toBe(noteId);
  });

  it('leaves old notes alone when not asked to rearrange', async () => {
    const { noteId } = await keep(USER, words(1));
    const before = JSON.stringify((await drawing(noteId)).canvasData.elements);
    await saveSettings(USER, (await books())[0], { ...change, rearrange: false });
    expect(JSON.stringify((await drawing(noteId)).canvasData.elements)).toBe(before);
    expect((await keep(USER, words(1, 9))).noteId).not.toBe(noteId);
  });

  it('starts later cohorts the same way, and can keep two in one notebook', async () => {
    await keep(USER, words(1));
    await saveSettings(USER, (await books())[0], { ...change, forNew: true });
    const other = await notebookOf(USER, { id: 'maths', title: 'Maths' });
    expect(other.capture?.settings).toEqual(season);
    const there = await keep(USER, words(7, 0, 'x', { cohortId: 'maths', cohortTitle: 'Maths' }));
    const maths = (await books()).find(({ title }) => title === 'Maths')!;
    const nets = (await books()).find(({ title }) => title === 'Neural nets')!;
    await saveSettings(USER, maths, { ...change, rearrange: false, keepIn: { maths: nets.id } });
    expect((await drawing(there.noteId)).notebookId).toBe(nets.id);
    expect((await notebookOf(USER, { id: 'maths', title: 'Maths' })).id).toBe(nets.id);
  });

  it('tidies and undoes it', async () => {
    const { noteId, id } = await keep(USER, words(1));
    const { canvasData } = await drawing(noteId);
    const moved = canvasData.elements.map((el) => (el.groupIds as string[])?.includes(id) ? { ...el, x: 700 } : el);
    await workspace.saveCanvasScene(noteId, { ...canvasData, elements: moved });
    const undo = await tidyNote(USER, noteId);
    const x = async () => (await drawing(noteId)).canvasData.elements.find((el) => el.id === `${id}-text`)!.x;
    expect(await x()).toBe(0);
    await undo();
    expect(await x()).toBe(700);
  });
});

describe('two sides', () => {
  it('an editor open meanwhile neither loses nor revives anything when it saves', async () => {
    const [one, two] = [await keep(USER, words(1)), await keep(USER, words(1, 10))];
    const doc = (await canvasRepository.load(one.noteId))!;
    canvasRepository.showCaptures(one.noteId, JSON.parse(doc.scene).elements);
    const three = await keep(USER, words(1, 20));
    await takeOut(USER, two.noteId, two.id);
    await canvasRepository.save(doc);
    expect((await listLesson(USER, 'l1')).map(({ id }) => id)).toEqual([one.id, three.id]);
  });

  it('puts two devices together, and leaves other differences to the person', async () => {
    const one = await keep(USER, words(1));
    const base = await drawing(one.noteId);
    const mine = await keep(USER, words(1, 10)).then(() => drawing(one.noteId));
    await saveNoteBack(base);
    await keep(USER, words(1, 20));
    await takeOut(USER, one.noteId, one.id);
    const theirs = await drawing(one.noteId);
    const merged = mergeNotes(mine, theirs) as CanvasNoteRecord;
    expect(capturesIn(merged.canvasData.elements as El[]).map(({ second }) => second).sort()).toEqual([10, 20]);
    expect(mergeNotes(mine, { ...theirs, title: 'Other' })).toBeNull();
    const drawn = { ...theirs, canvasData: { ...theirs.canvasData, elements: [...theirs.canvasData.elements, { id: 'mine', type: 'line', x: 0, y: 0, width: 1, height: 1 }] } };
    expect(mergeNotes(mine, drawn)).toBeNull();
  });
  const saveNoteBack = (note: CanvasNoteRecord) => repo().saveCanvasNoteAtomic(note, [], 'update');
});
