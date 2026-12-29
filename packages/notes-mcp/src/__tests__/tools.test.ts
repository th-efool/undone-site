import { beforeEach, describe, expect, it } from 'vitest';
import './useDom';
import { canonical, sha256 } from '../storage/types';
import { Workspace } from '../storage/workspace';
import { runNotesTool } from '../tools/index';
import { MemoryFiles } from './memory';

let files: MemoryFiles;
let workspace: Workspace;
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const run = (name: string, args: unknown = {}): Promise<any> => runNotesTool(workspace, name, args);
const make = (args: object) => run('create_note', { title: 'Page', ...args });
const read = async (noteId: string) => (await run('read_note', { noteId })).tiles;

beforeEach(() => {
  files = new MemoryFiles();
  workspace = new Workspace(files);
});

describe('pages', () => {
  it('turns Markdown into tiles, with tables joined to their part', async () => {
    const note = await make({ title: 'Cells', markdown: '# Cells\nThe unit of life.\n\n| Part | Job |\n| --- | --- |\n| Ribosome | Protein |\n\nAfter the table.\n\n## Energy\n- ATP\n- [ ] Read chapter 7' });
    const tiles = await read(note.id);
    expect(tiles.map((tile: { kind: string }) => tile.kind)).toEqual(['text', 'table', 'text', 'text']);
    expect(tiles[1]).toMatchObject({ joinedTo: tiles[0].id, side: 'below', rows: [['Part', 'Job'], ['Ribosome', 'Protein']], color: tiles[0].color });
    expect(tiles[3].joinedTo).toBeUndefined();
    expect(tiles[3].markdown).toMatch(/Energy[\s\S]*ATP[\s\S]*\[ \] Read chapter 7/);
  });

  it('gives a table the heading right above it', async () => {
    const note = await make({ markdown: '## Parts\n| a |\n| - |\n| 1 |' });
    expect(await read(note.id)).toMatchObject([{ kind: 'table', title: 'Parts' }]);
  });

  it('keeps # and | inside code in its tile', async () => {
    const note = await make({ markdown: '```\n# not a heading\n| a | b |\n| - | - |\n```' });
    expect(await read(note.id)).toHaveLength(1);
  });

  it('adds, changes, joins, links and removes, and leaves the rest alone', async () => {
    const note = await make({ tiles: [{ id: 'a', kind: 'text', markdown: 'One <b>x</b> & two' }, { id: 'b', kind: 'text', markdown: '- first', joinTo: 'a', side: 'right' }, { id: 'c', kind: 'text', markdown: 'far' }] });
    const before = files.json(`undone/notes/${note.id}.json`).canvasData.doc.objects;
    await run('edit_note', { noteId: note.id, steps: [{ do: 'change', id: 'b', append: '- second' }, { do: 'link', id: 'c', to: 'a', label: 'because', arrow: 'to' }, { do: 'add', id: 'd', kind: 'plot', formula: 'x^2', joinTo: 'c' }] });
    const tiles = await read(note.id);
    expect(tiles.find((t: { id: string }) => t.id === 'b')).toMatchObject({ markdown: '- first\n- second', joinedTo: 'a', side: 'right' });
    expect(tiles.find((t: { id: string }) => t.id === 'c').links).toEqual([{ to: 'a', label: 'because', arrow: 'to' }]);
    expect(files.json(`undone/notes/${note.id}.json`).canvasData.doc.objects.a).toEqual(before.a);
    await run('edit_note', { noteId: note.id, steps: [{ do: 'remove', id: 'a' }] });
    const left = await read(note.id);
    expect(left.map((t: { id: string }) => t.id).sort()).toEqual(['b', 'c', 'd']);
    expect(left.every((t: { joinedTo?: string; links?: unknown }) => t.joinedTo !== 'a' && !t.links)).toBe(true);
  });

  it('replaces words without touching the marks around them', async () => {
    const note = await make({ tiles: [{ id: 'a', kind: 'text', markdown: 'Water boils at **90** degrees. Water is wet.' }] });
    await run('edit_note', { noteId: note.id, steps: [{ do: 'replace-text', id: 'a', find: '90', replace: '100' }] });
    expect((await read(note.id))[0].markdown).toBe('Water boils at **100** degrees. Water is wet.');
    await expect(run('edit_note', { noteId: note.id, steps: [{ do: 'replace-text', id: 'a', find: 'Water', replace: 'Ice' }] })).rejects.toThrow('2 times');
  });

  it('does all steps or none', async () => {
    const note = await make({ tiles: [{ id: 'a', kind: 'text', markdown: 'one' }] });
    await expect(run('edit_note', { noteId: note.id, steps: [{ do: 'change', id: 'a', markdown: 'two' }, { do: 'remove', id: 'nope' }] })).rejects.toThrow('Step 2 (remove)');
    expect((await read(note.id))[0].markdown).toBe('one');
  });

  it('puts nothing on top of something else, joined or not', async () => {
    const tiles = Array.from({ length: 12 }, (_, n) => ({ id: `t${n}`, kind: 'text', markdown: `Tile ${n} ${'word '.repeat(n * 6)}`, ...(n % 3 && { joinTo: `t${n - (n % 3)}`, side: 'right' }) }));
    const note = await make({ tiles, links: [{ from: 't0', to: 't3' }, { from: 't0', to: 't6' }, { from: 't6', to: 't9' }] });
    const clash = () => {
      const all = Object.values(files.json(`undone/notes/${note.id}.json`).canvasData.doc.objects) as { x: number; y: number; w: number; h: number }[];
      return all.flatMap((a, n) => all.slice(n + 1).filter((b) => a.x < b.x + b.w - 1 && b.x < a.x + a.w - 1 && a.y < b.y + b.h - 1 && b.y < a.y + a.h - 1)).length;
    };
    expect(clash()).toBe(0);
    for (const step of [{ do: 'tidy' }, { do: 'map', center: 't0' }, { do: 'unjoin', id: 't4' }]) {
      await run('edit_note', { noteId: note.id, steps: [step] });
      expect(clash()).toBe(0);
    }
  });

  it('refuses to join in a circle, change a locked tile or put a script in a link', async () => {
    const note = await make({ tiles: [{ id: 'a', kind: 'text', markdown: 'a' }, { id: 'b', kind: 'text', markdown: 'b', joinTo: 'a' }] });
    await expect(run('edit_note', { noteId: note.id, steps: [{ do: 'join', id: 'a', to: 'b' }] })).rejects.toThrow('other way round');
    await expect(make({ tiles: [{ kind: 'link', url: 'javascript:alert(1)' }] })).rejects.toThrow('https://');
    const page = await make({ markdown: '<script>alert(1)</script><img src=x onerror=alert(1)> [x](javascript:alert(1))' });
    const [tile] = Object.values(files.json(`undone/notes/${page.id}.json`).canvasData.doc.objects) as { props: { tile: { html: string } } }[];
    expect(tile!.props.tile.html).not.toMatch(/<script|<img|href="javascript/);
    const path = `undone/notes/${note.id}.json`;
    const stored = files.json(path);
    stored.canvasData.doc.objects.a.props.tile.lock = true;
    files.put(path, stored);
    await expect(run('edit_note', { noteId: note.id, steps: [{ do: 'change', id: 'a', markdown: 'x' }] })).rejects.toThrow('locked');
  });

  it('links [[names]] to the one note that has it', async () => {
    const target = await make({ title: 'Osmosis', markdown: 'water' });
    const note = await make({ title: 'Other', markdown: 'See [[osmosis]] and [[Nothing]].' });
    expect(files.files.get(`undone/notes/${note.id}.json`)).toContain(`undone:page/${target.id}`);
    expect(files.files.get(`undone/notes/${note.id}.json`)).toContain('[[Nothing]]');
  });

  it('reads an old drawing and never changes it', async () => {
    const note = await make({ markdown: 'x' });
    const path = `undone/notes/${note.id}.json`;
    files.put(path, { ...files.json(path), canvasData: { elements: [{ id: 'r', type: 'text', text: 'old words', x: 0, y: 0, width: 80, height: 20 }], appState: {} } });
    const old = await run('read_note', { noteId: note.id });
    expect(old.drawing).toBeTruthy();
    expect(old.markdown).toContain('old words');
    await expect(run('edit_note', { noteId: note.id, addMarkdown: 'new' })).rejects.toThrow('before tiles');
  });

  it('refuses an edit of something that was changed since', async () => {
    const note = await make({ markdown: 'x' });
    await run('edit_note', { noteId: note.id, seen: note.seen, addMarkdown: 'y' });
    await expect(run('edit_note', { noteId: note.id, seen: note.seen, addMarkdown: 'z' })).rejects.toThrow('Read it again');
  });
});

describe('boards', () => {
  it('keeps what it does not know, and never leaves a card without a list', async () => {
    const { id: noteId } = await make({ lists: [{ name: 'Todo', cards: [{ title: 'A', dueDate: '2027-01-04', steps: [{ text: 's', done: true }] }, { title: 'B' }] }, { name: 'Done' }] });
    const path = `undone/notes/${noteId}.json`;
    const stored = files.json(path);
    stored.kanbanData.view = 'week';
    stored.kanbanData.cards[0].labels = ['x'];
    files.put(path, stored);
    const [todo, done] = (await run('read_note', { noteId })).lists;
    await expect(run('edit_board', { noteId, steps: [{ do: 'remove-list', listId: todo.id }] })).rejects.toThrow('2 cards');
    await run('edit_board', { noteId, steps: [
      { do: 'change-card', cardId: todo.cards[0].id, dueDate: null, priority: 'high' }, { do: 'move-card', cardId: todo.cards[0].id, listId: done.id, at: 0 }, { do: 'add-card', listId: todo.id, title: 'First', at: 0 },
    ] });
    const now = files.json(path).kanbanData;
    expect(now.view).toBe('week');
    expect(now.cards.find((card: { title: string }) => card.title === 'A')).toMatchObject({ labels: ['x'], priority: 'high', columnId: done.id });
    expect(now.cards.find((card: { title: string }) => card.title === 'A').dueDate).toBeUndefined();
    const lists = (await run('read_note', { noteId })).lists;
    expect(lists[0].cards.map((card: { title: string }) => card.title)).toEqual(['First', 'B']);
    await run('edit_board', { noteId, steps: [{ do: 'remove-list', listId: todo.id, moveCardsTo: done.id }] });
    expect((await run('read_note', { noteId })).lists[0].cards).toHaveLength(3);
  });

  it('finishes, labels and archives cards as the app does', async () => {
    const { id: noteId } = await make({ lists: [{ name: 'Todo', limit: 4, color: 'blue', cards: [{ title: 'Read', labels: ['Exam'], minutes: 30, repeat: 'weekly', steps: [{ text: 's', done: false }] }, { title: 'Old' }] }, { name: 'Ready', finishes: true }] });
    const path = `undone/notes/${noteId}.json`;
    const stored = files.json(path);
    stored.kanbanData = { ...stored.kanbanData, automations: { tickStepsOnDone: true }, background: '#efe6da' };
    files.put(path, stored);
    const [todo, ready] = (await run('read_note', { noteId })).lists;
    expect(todo).toMatchObject({ limit: 4, color: 'blue', cards: [{ labels: ['Exam'], minutes: 30 }, {}] });
    const [read, old] = todo.cards;
    await run('edit_board', { noteId, steps: [{ do: 'move-card', cardId: read.id, listId: ready.id }, { do: 'change-card', cardId: read.id, labels: ['exam', 'Lab'] }, { do: 'remove-card', cardId: old.id }] });
    let now = files.json(path).kanbanData;
    const card = (title: string) => now.cards.find((one: { title: string }) => one.title === title);
    expect(card('Read')).toMatchObject({ doneAt: expect.any(String), returnAt: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/), checklists: [{ completed: true }] });
    expect(now).toMatchObject({ background: '#efe6da', labels: [{ name: 'Exam' }, { name: 'Lab' }] });
    expect(card('Old').archivedAt).toBeTruthy();
    const seen = await run('read_note', { noteId });
    expect(seen.lists[0].cards).toEqual([]);
    expect(seen.archived).toEqual([{ id: old.id, title: 'Old' }]);
    await expect(run('edit_board', { noteId, steps: [{ do: 'change-card', cardId: old.id, title: 'x' }] })).rejects.toThrow('no card');
    await run('edit_board', { noteId, steps: [{ do: 'restore-card', cardId: old.id }, { do: 'move-card', cardId: read.id, listId: todo.id, at: 0 }] });
    now = files.json(path).kanbanData;
    expect(card('Read').doneAt ?? card('Read').returnAt ?? card('Old').archivedAt).toBeUndefined();
    expect((await run('read_note', { noteId })).lists[0].cards.map((one: { title: string }) => one.title)).toEqual(['Read', 'Old']);
  });
});

describe('tasks', () => {
  it('keeps all tasks in the one file the app reads', async () => {
    const { tasks: [task] } = await run('edit_tasks', { steps: [{ do: 'add', title: 'Read', date: '2027-01-04', time: '15:30', minutes: 45, priority: 'high' }, { do: 'add', title: 'Early', date: '2027-01-04', time: '00:05' }] });
    const manifest = files.json('undone/manifest.json');
    expect(manifest.schedules).toEqual([{ id: 'tasks', path: 'undone/schedules/tasks.json', hash: sha256(canonical(files.json('undone/schedules/tasks.json'))) }]);
    expect(files.json('undone/schedules/tasks.json')[0]).toMatchObject({ startTime: '3:30 PM', endTime: '4:15 PM', status: 'pending' });
    expect((await run('list_tasks')).tasks.map((one: { title: string; time: string }) => [one.title, one.time])).toEqual([['Early', '00:05'], ['Read', '15:30']]);
    await run('edit_tasks', { steps: [{ do: 'change', taskId: task.id, time: '16:00' }] });
    expect((await run('list_tasks')).tasks[1]).toMatchObject({ time: '16:00', minutes: 45 });
  });

  it('moves a repeating task on when it is ticked, and keeps the finished turn', async () => {
    const { tasks: [task] } = await run('edit_tasks', { steps: [{ do: 'add', title: 'Run', date: '2027-01-04', repeat: 'every day' }] });
    await run('edit_tasks', { steps: [{ do: 'done', taskId: task.id }] });
    const all = (await run('list_tasks', { show: 'all' })).tasks;
    expect(all.find((one: { done: boolean }) => one.done)).toMatchObject({ date: '2027-01-04', id: `done:${task.id}~2027-1-4` });
    expect(all.find((one: { done: boolean }) => !one.done).date > '2027-01-04').toBe(true);
  });

  it('gathers what older versions wrote one by one, and clears it up', async () => {
    await run('organize_notebooks', { changes: [{ title: 'N' }] });
    const old = { id: 'task-1', title: 'Old', date: '2027-01-01', status: 'pending', createdAt: 'x', updatedAt: 'x' };
    files.put('undone/schedules/task-1.json', old);
    files.put('undone/manifest.json', { ...files.json('undone/manifest.json'), schedules: [{ id: 'task-1', path: 'undone/schedules/task-1.json', hash: 'h' }] });
    await run('organize_notebooks', { changes: [{ title: 'M' }] });
    expect(files.json('undone/schedules/tasks.json')).toEqual([old]);
    expect(files.files.has('undone/schedules/task-1.json')).toBe(false);
  });
});

describe('study cards', () => {
  it('asks what is due and remembers the answer', async () => {
    const note = await make({ markdown: 'What makes ATP? :: Mitochondria\n\nThe ==ribosome== makes protein.' });
    const { cards, due } = await run('list_study_cards', { noteId: note.id });
    expect(due).toBe(2);
    await run('grade_study_cards', { grades: [{ noteId: note.id, tile: cards[0].tile, key: cards[0].key, grade: 'easy' }] });
    expect((await run('list_study_cards', { noteId: note.id })).due).toBe(1);
    await expect(run('grade_study_cards', { grades: [{ noteId: note.id, tile: cards[0].tile, key: 'none', grade: 'good' }] })).rejects.toThrow('no card');
  });
});

describe('finding and organizing', () => {
  it('finds words wherever they stand and shows them', async () => {
    await make({ title: 'Plan', tiles: [{ kind: 'board', title: 'Week', lists: [{ name: 'Todo', cards: ['Buy Crème'] }] }, { kind: 'table', rows: [['Name'], ['Zebra']] }] });
    expect((await run('search_notes', { query: 'creme zebra' })).notes[0].places.map((one: { text: string }) => one.text).join(' ')).toMatch(/Crème[\s\S]*Zebra|Zebra[\s\S]*Crème/);
    expect((await run('search_notes', { query: 'zebra lion' })).found).toBe(0);
  });

  it('throws away, brings back, copies and hides what is in a thrown-away notebook', async () => {
    const note = await make({ markdown: 'x' });
    await run('organize_notes', { changes: [{ noteId: note.id, place: 'trash' }, { noteId: note.id, copy: true, title: 'Two', place: 'active' }] });
    expect((await run('list_notes', { place: 'trash' })).notes.map((one: { title: string }) => one.title)).toEqual(['Page']);
    const { notes: [copy] } = await run('list_notes');
    expect(copy.title).toBe('Two');
    await run('organize_notebooks', { changes: [{ notebookId: copy.notebookId, place: 'archive' }] });
    expect((await run('list_notes')).total).toBe(0);
    expect((await run('list_notes', { place: 'archive' })).total).toBe(1);
  });

  it('asks which notebook when there are several', async () => {
    await run('organize_notebooks', { changes: [{ title: 'A' }, { title: 'B' }] });
    await expect(make({ markdown: 'x' })).rejects.toThrow('A (nb-');
  });
});

describe('storage', () => {
  it('makes the change again when somebody else was faster', async () => {
    const note = await make({ markdown: 'mine' });
    const other = new Workspace(files);
    files.meanwhile = async () => { await runNotesTool(other, 'edit_note', { noteId: note.id, addMarkdown: 'theirs' }); };
    await run('edit_note', { noteId: note.id, addMarkdown: 'later' });
    expect((await read(note.id)).map((one: { markdown: string }) => one.markdown).sort()).toEqual(['later', 'mine', 'theirs']);
  });

  it('does calls that come together one after another', async () => {
    const note = await make({ markdown: 'x' });
    await Promise.all(Array.from({ length: 8 }, (_, n) => run('edit_note', { noteId: note.id, addMarkdown: `n${n}` })));
    expect(await read(note.id)).toHaveLength(9);
  });

  it('keeps and names a damaged file, and stops at a damaged manifest', async () => {
    const [bad, good] = [await make({ title: 'Bad', markdown: 'x' }), await make({ title: 'Good', markdown: 'y' })];
    files.put(`undone/notes/${bad.id}.json`, '{"id":');
    const listed = await run('list_notes');
    expect(listed.notes.map((one: { title: string }) => one.title)).toEqual(['Good']);
    expect(listed.damagedFiles).toEqual([`undone/notes/${bad.id}.json`]);
    await run('organize_notes', { changes: [{ noteId: good.id, title: 'Better' }] });
    expect(files.json('undone/manifest.json').notes.map((one: { id: string }) => one.id)).toContain(bad.id);
    files.put('undone/manifest.json', '{');
    await expect(make({ markdown: 'z' })).rejects.toThrow('damaged');
  });

  it('never reads a path that leaves the notes, nor the notes of somebody else', async () => {
    await make({ markdown: 'x' });
    const manifest = files.json('undone/manifest.json');
    files.put('undone/notes/../../secret.json', { id: 's', title: 'Secret' });
    files.put('undone/manifest.json', { ...manifest, notes: [...manifest.notes, { id: 's', path: 'undone/notes/../../secret.json', hash: 'h', contentType: 'canvas' }] });
    await expect(run('read_note', { noteId: 's' })).rejects.toThrow('damaged');
    files.put('undone/manifest.json', { ...manifest, workspaceId: 'user-2' });
    await expect(run('list_notes')).rejects.toThrow('another Undone account');
  });

  it('changes nothing with a key that may only read', async () => {
    await expect(runNotesTool(workspace, 'create_note', { title: 'x' }, false)).rejects.toThrow('not change');
  });
});
