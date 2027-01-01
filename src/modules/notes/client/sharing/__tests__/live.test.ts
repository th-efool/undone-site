// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { markOf, toParts, type LiveAnswer, type LiveInput, type Parts } from '@/src/modules/notes/shared/live';
import { sharedBodySchema, type SharedBody } from '@/src/modules/notes/shared/sharing';
import type { KanbanNoteData } from '@/src/modules/notes/shared/personal-workspace/contracts';

const api = vi.hoisted(() => ({ live: vi.fn(), sendPicture: vi.fn() }));
vi.mock('../api', async (original) => ({ ...(await original<object>()), shareApi: api }));
import { Pictures, boardCopy, pageCopy, patchBoard } from '../copies';
import { ShareError } from '../api';
import { LiveLoop, LiveNote, partsOf, type LiveView } from '../live';

type El = Record<string, unknown> & { id: string };
const note = (id: string, html: string, more: object = {}): El => ({ id, type: 'rectangle', x: 0, y: 0, width: 300, height: 100, version: 1, tile: { k: 'text', html, hue: 1, ...more } });
const bodyOf = (elements: object[]) => sharedBodySchema.parse({ kind: 'canvas', elements, files: {}, background: '' });

/** The note as the server keeps it: every part with the version it was last changed in. */
let parts: Parts;
let changed: Map<string, number>;
let gone: Map<string, number>;
let version: number;
function serve(body: SharedBody) {
  [parts, changed, gone, version] = [toParts(JSON.parse(JSON.stringify(body))), new Map(), new Map(), 1];
}
const answer = async (_id: string, { version: since, puts = {}, dels = [] }: LiveInput): Promise<LiveAnswer> => {
  const own = new Set<string>();
  const late = (key: string) => (changed.get(key) ?? gone.get(key) ?? 0) > since;
  const next = version + 1;
  for (const [key, value] of Object.entries(JSON.parse(JSON.stringify(puts)))) if (!late(key) || markOf(parts.get(key)) === markOf(value)) { own.add(key); parts.set(key, value); changed.set(key, next); gone.delete(key); }
  for (const key of dels) if (!late(key)) { own.add(key); parts.delete(key); gone.set(key, next); changed.delete(key); }
  if (own.size) version = next;
  return {
    version, people: [], canEdit: true,
    puts: Object.fromEntries([...changed].filter(([key, at]) => at > since && !own.has(key)).map(([key]) => [key, parts.get(key)])),
    dels: [...gone].filter(([key, at]) => at > since && !own.has(key)).map(([key]) => key),
  };
};

/** Somebody with the page open. */
function person(elements: El[]) {
  const me = { elements: structuredClone(elements) };
  const copy = pageCopy(new Pictures((hash) => `/pictures/${hash}`), () => ({ elements: me.elements, files: {}, appState: {} }) as never, async (patch) => {
    const { puts, dels } = patch(me.elements);
    const news = new Map((puts as El[]).map((one) => [one.id, one]));
    me.elements = [...me.elements.filter(({ id }) => !dels.includes(id)).map((one) => news.get(one.id) ?? one), ...[...news.values()].filter(({ id }) => !me.elements.some((one) => one.id === id))];
  });
  const live = new LiveNote('abc', copy);
  live.begin(version, partsOf(bodyOf(elements)));
  const sync = async () => { for (let n = 0; n < 6 && (await live.turn(undefined, true))?.again; n += 1); };
  return { ...me, get elements() { return me.elements; }, set elements(next) { me.elements = next; }, sync, tile: (id: string) => me.elements.find((one) => one.id === id)?.tile as Record<string, unknown> };
}
const edit = (who: ReturnType<typeof person>, id: string, tile: object, element: object = {}) => { who.elements = who.elements.map((one) => (one.id === id ? { ...one, ...element, tile: { ...(one.tile as object), ...tile } } : one)); };

beforeEach(() => { api.live.mockReset().mockImplementation(answer); localStorage.clear(); });
afterEach(() => vi.useRealTimers());

it('puts what two people wrote in the same note together, on both sides', async () => {
  const start = [note('a', '<div>One</div><div>Two</div>'), note('b', '<div>Other</div>')];
  serve(bodyOf(start));
  const [maya, sam] = [person(start), person(start)];
  edit(maya, 'a', { html: '<div>One by Maya</div><div>Two</div>' });
  edit(sam, 'a', { html: '<div>One</div><div>Two</div><div>Three by Sam</div>' }, { x: 80 });
  sam.elements = [...sam.elements.filter(({ id }) => id !== 'b'), note('c', '<div>New</div>')];
  await maya.sync();
  await sam.sync();
  await maya.sync();
  for (const who of [maya, sam]) {
    expect(who.tile('a').html).toBe('<div>One by Maya</div><div>Two</div><div>Three by Sam</div>');
    expect(who.elements.map(({ id }) => id).sort()).toEqual(['a', 'c']);
    expect(who.elements.find(({ id }) => id === 'a')!.x).toBe(80);
  }
});

it('sends nothing when nothing changed, and only what did', async () => {
  const start = [note('a', '<div>One</div>'), note('b', '<div>Two</div>')];
  serve(bodyOf(start));
  const maya = person(start);
  await maya.sync();
  expect(Object.keys(api.live.mock.lastCall![1].puts)).toEqual([]);
  edit(maya, 'b', { hue: 3 });
  await maya.sync();
  expect(api.live.mock.calls.flatMap(([, { puts }]) => Object.keys(puts))).toEqual(['e/b']);
});

it('ends with the same page for everybody, whatever order things happen in', async () => {
  const random = ((seed) => () => (seed = (seed * 16807) % 2147483647) / 2147483647)(11);
  const start = Array.from({ length: 5 }, (_, n) => note(`n${n}`, `<div>${n}</div>`));
  serve(bodyOf(start));
  const people = [person(start), person(start), person(start)];
  const wrote: string[] = [];
  for (let step = 0; step < 150; step += 1) {
    const who = people[Math.floor(random() * 3)];
    const one = who.elements[Math.floor(random() * who.elements.length)];
    const dice = random();
    if (dice < 0.35) await who.sync();
    else if (dice < 0.7 && one) { const words = `<div>w${step}</div>`; wrote.push(words); edit(who, one.id, { html: `${(one.tile as { html: string }).html}${words}` }); }
    else if (dice < 0.9 && one) edit(who, one.id, { hue: step % 5 }, { x: step });
    else who.elements = [...who.elements, note(`x${step}`, '<div>new</div>')];
  }
  for (let n = 0; n < 4; n += 1) for (const who of people) await who.sync();
  const seen = people.map((who) => [...partsOf(bodyOf(who.elements))].map(([key, value]) => `${key} ${markOf(value)}`).sort());
  expect(seen[1]).toEqual(seen[0]);
  expect(seen[2]).toEqual(seen[0]);
  const all = JSON.stringify(people[0].elements);
  for (const words of wrote) expect(all).toContain(words);
});

it('keeps a note that one deletes while another writes in it', async () => {
  const start = [note('a', '<div>One</div>')];
  serve(bodyOf(start));
  const [maya, sam] = [person(start), person(start)];
  maya.elements = [];
  edit(sam, 'a', { html: '<div>One</div><div>Important</div>' });
  await maya.sync();
  await sam.sync();
  await maya.sync();
  expect(maya.tile('a')?.html).toContain('Important');
});

it('archives a card on its owner’s board that somebody else removed, and keeps the picture of a card', async () => {
  const HASH = 'a'.repeat(64);
  const data = { columns: [{ id: 'todo', title: 'To do', order: 0 }], cards: [{ id: '1', columnId: 'todo', title: 'Read', order: 0, cover: `asset://${HASH}` }, { id: '2', columnId: 'todo', title: 'Write', order: 1 }] } as KanbanNoteData;
  expect(patchBoard(data, [{ key: 'k/2', theirs: undefined, settle: () => undefined }], true).cards[1].archivedAt).toBeTruthy();
  expect(patchBoard(data, [{ key: 'k/2', theirs: undefined, settle: () => undefined }], false).cards).toHaveLength(1);

  serve(sharedBodySchema.parse({ kind: 'kanban', ...data }));
  const board = (start: KanbanNoteData) => {
    const me = { data: start };
    const live = new LiveNote('abc', boardCopy(new Pictures((hash) => `/pictures/${hash}`), () => me.data, (change) => { me.data = change(me.data); }));
    live.begin(version, partsOf({ kind: 'kanban', ...start }));
    return Object.assign(me, { sync: async () => { for (let n = 0; n < 6 && (await live.turn(undefined, true))?.again; n += 1); } });
  };
  const [maya, sam] = [board(data), board(data)];
  maya.data = { ...maya.data, cards: maya.data.cards.map((card) => (card.id === '1' ? { ...card, title: 'Read it' } : card)) };
  sam.data = { ...sam.data, cards: sam.data.cards.map((card) => (card.id === '1' ? { ...card, priority: 'high' } : card)) };
  await maya.sync();
  await sam.sync();
  await maya.sync();
  for (const who of [maya, sam]) expect(who.data.cards[0]).toMatchObject({ title: 'Read it', priority: 'high', cover: `asset://${HASH}` });
});

it('asks often with others there, seldom alone, and says so when it may only read or the note is gone', async () => {
  vi.useFakeTimers();
  const start = [note('a', '<div>One</div>')];
  serve(bodyOf(start));
  const views: LiveView[] = [];
  const live = new LiveNote('abc', pageCopy(new Pictures(String), () => ({ elements: start, files: {}, appState: {} }) as never, async () => undefined));
  live.begin(1, partsOf(bodyOf(start)));
  const loop = new LiveLoop(live, (view) => views.push(view), { dirty: false });
  loop.open();
  await vi.advanceTimersByTimeAsync(60_000);
  expect(api.live.mock.calls.length).toBeLessThanOrEqual(5);
  api.live.mockClear();
  const sam = { id: 'sam', name: 'Sam', image: null, at: 'a', writing: true };
  api.live.mockImplementation(async (id, input) => ({ ...(await answer(id, input)), people: [sam] }));
  await vi.advanceTimersByTimeAsync(35_000);
  expect(api.live.mock.calls.length).toBeGreaterThan(8);
  expect(views.at(-1)?.people).toEqual([sam]);
  api.live.mockRejectedValue(new ShareError('You can read this note, not change it.', 403));
  await vi.advanceTimersByTimeAsync(5_000);
  expect(views.at(-1)?.canEdit).toBe(false);
  api.live.mockRejectedValue(new ShareError('Gone', 404));
  await vi.advanceTimersByTimeAsync(90_000);
  expect(views.at(-1)?.gone).toBe(true);
  api.live.mockClear();
  await vi.advanceTimersByTimeAsync(300_000);
  expect(api.live).not.toHaveBeenCalled();
  loop.end();
});
