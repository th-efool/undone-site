// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { runNotesTool, Workspace, type RepoFiles } from '@undone/notes-mcp';
import { SyncCoordinator } from '../coordinator';

/** What the Notes MCP server writes has to pass the same check as what another device wrote: one wrong record stops the sync. */
describe('a workspace written through MCP', () => {
  it('passes the check the app makes before it takes anything over', async () => {
    const files = new Map<string, string>();
    let version = 0;
    const repo: RepoFiles = {
      owner: async () => 'user-1',
      open: async () => ({ id: files.size ? String(version) : null, has: (path) => files.has(path), read: async (paths) => paths.map((path) => files.get(path) ?? null) }),
      commit: async (_, changes) => {
        for (const [path, text] of changes) if (text === null) files.delete(path); else files.set(path, text);
        version += 1;
        return true;
      },
    };
    const workspace = new Workspace(repo);
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const run = (name: string, args: unknown): Promise<any> => runNotesTool(workspace, name, args);
    const json = (path: string) => JSON.parse(files.get(path)!);
    const check = () => {
      const manifest = json('undone/manifest.json');
      const records = (entries: { path: string }[] = []) => entries.map(({ path }) => json(path));
      const body = { ok: true, commitSha: 'c1', manifest, notebooks: records(manifest.notebooks), notes: records(manifest.notes), assets: [], schedules: records(manifest.schedules).flat() };
      return (SyncCoordinator.prototype as unknown as { verifyRemotePullData(data: unknown): { snapshot: { notes: unknown[] } } }).verifyRemotePullData.call({}, body);
    };

    const { notebooks: [book] } = await run('organize_notebooks', { changes: [{ title: 'Biology', examOn: '2027-02-01', color: 'green', favorite: true }] });
    await run('organize_notebooks', { changes: [{ title: 'Inside', insideOf: book.id }] });
    const page = await run('create_note', {
      title: 'Cells', notebookId: book.id, tags: ['bio'], map: 'a', links: [{ from: 'a', to: 'b', label: 'has', arrow: 'both' }],
      tiles: [
        { id: 'a', kind: 'text', markdown: '# Cells\nQ :: A\n- [x] done\n\n$x^2$ and ==marked==' }, { id: 'b', kind: 'table', title: 'T', rows: [['a', 'b'], ['1', '=a*2']], columns: [{ kind: 'number', total: 'sum' }], chart: true },
        { kind: 'board', title: 'B', lists: [{ name: 'Todo', cards: ['one'], color: 'red', limit: 3 }] }, { kind: 'plot', formula: 'sin(x)', joinTo: 'b' }, { kind: 'link', url: 'https://example.com', caption: 'Site' }, { kind: 'area', title: 'Around', around: ['a'] },
      ],
    });
    expect(check().snapshot.notes).toHaveLength(1);
    const { cards } = await run('list_study_cards', { noteId: page.id });
    await run('grade_study_cards', { grades: [{ noteId: page.id, tile: 'a', key: cards[0].key, grade: 'good' }] });
    const board = await run('create_note', { title: 'Board', notebookId: book.id, lists: [{ name: 'Todo', color: 'amber', limit: 3, cards: [{ title: 'c', labels: ['Lab'], minutes: 45, plannedAt: '2027-01-02T09:30', repeat: 'revision', priority: 'low', dueDate: '2027-01-02', description: 'd', steps: [{ text: 's' }] }] }, { name: 'Done' }] });
    const { lists: [list, done] } = await run('read_note', { noteId: board.id });
    await run('edit_board', { noteId: board.id, steps: [{ do: 'change-card', cardId: list.cards[0].id, description: null, dueDate: null }, { do: 'move-card', cardId: list.cards[0].id, listId: done.id }, { do: 'add-card', listId: list.id, title: 'away' }] });
    const { lists: [{ cards: [away] }] } = await run('read_note', { noteId: board.id });
    await run('edit_board', { noteId: board.id, steps: [{ do: 'remove-card', cardId: away.id }] });
    check();
    const { tasks: [task] } = await run('edit_tasks', { steps: [{ do: 'add', title: 'Run', date: '2027-01-04', time: '23:30', minutes: 60, repeat: 'every Mon', steps: [{ text: 'shoes' }], noteId: page.id }] });
    await run('edit_tasks', { steps: [{ do: 'done', taskId: task.id }] });
    await run('organize_notes', { changes: [{ noteId: page.id, copy: true }, { noteId: page.id, place: 'archive' }, { noteId: board.id, place: 'trash' }] });
    expect(check().snapshot.notes).toHaveLength(3);
    await run('edit_tasks', { steps: (await run('list_tasks', { show: 'all' })).tasks.map(({ id }: { id: string }) => ({ do: 'remove', taskId: id })) });
    expect(json('undone/manifest.json').schedules).toEqual([]);
    check();
  });
});
