import { beforeAll, beforeEach, expect, it, vi } from 'vitest';
vi.mock('server-only', () => ({}));
vi.mock('next/server', async (original) => ({ ...(await original<object>()), after: (run: () => unknown) => void run() }));
vi.mock('@/src/server/infrastructure/auth/getUser', () => ({ getUser: vi.fn() }));
/** The bytes, without MongoDB: what matters here is who gets them. */
const store = vi.hoisted(() => new Map<string, Buffer[]>());
const blobs = vi.hoisted(() => ({ made: 0 }));
vi.mock('../blobs', async () => {
  const { Readable } = await import('node:stream');
  const key = (one: string) => one.split(':')[0];
  return {
    PART_BYTES: 4_000_000, newBlob: () => `blob-${++blobs.made}`,
    blobs: {
      putPart: async (one: string, part: number, bytes: Buffer) => { const parts = store.get(one) ?? []; parts[part] = bytes; store.set(one, parts); },
      finish: async (one: string, size: number) => Buffer.concat(store.get(one) ?? []).length === size,
      read: async (one: string, range?: { start: number; end: number }) => { const all = Buffer.concat(store.get(key(one))!); return Readable.from([range ? all.subarray(range.start, range.end + 1) : all]); },
      drop: async () => undefined,
    },
  };
});
import type { ChatMessage, FilePart } from '../../../shared/chat';
import type { Upload } from '../files';
import { openDatabase, somePeople, type People } from './database';

const load = async () => ({
  ...(await import('@/src/server/infrastructure/db/postgres/client')), ...(await import('../open')), ...(await import('../messages')), ...(await import('../actions')), ...(await import('../files')), ...(await import('../shelf')), ...(await import('../groups')), ...(await import('../sync')), ...(await import('../requests')),
});
let chat: Awaited<ReturnType<typeof load>>;
let who: People;
let id: string;
beforeAll(async () => { await openDatabase(); chat = await load(); }, 120_000);
beforeEach(async () => { who = await somePeople(); id = (await chat.openChat(who.maya, { userId: 'sam' })).chat.id; });

const PNG = Buffer.concat([Buffer.from([0x89]), Buffer.from('PNG\r\n\u001a\n', 'latin1'), Buffer.alloc(40)]);
const WAV = Buffer.concat([Buffer.from('RIFF0000WAVEfmt '), Buffer.alloc(40)]);
const file = (bytes: Buffer, more: Partial<Upload> = {}): Upload => ({ bytes, name: 'a.png', type: 'image/png', size: bytes.length, part: 0, parts: 1, ...more });
const up = async (more: Partial<Upload> = {}, bytes = PNG, me = who.maya) => (await chat.receive(me, id, file(bytes, more))) as FilePart;
const get = (me: People['maya'], one: string, range: string | null = null, download = false) => chat.serve(me, one, { range, download });
const no = (work: Promise<unknown>, status: number, words = /./) => expect(work).rejects.toMatchObject({ status, message: expect.stringMatching(words) });

it('shows a file to its sender alone until it is sent, then to the chat and nobody else', async () => {
  const { id: one } = await up({ width: 10, height: 20 });
  expect((await get(who.maya, one)).status).toBe(200);
  await no(get(who.sam, one), 404);
  const sent = (await chat.send(who.maya, id, { clientId: 'picture-1', files: [one] })) as ChatMessage;
  expect(sent).toMatchObject({ kind: 'TEXT', files: [{ id: one, type: 'image/png', width: 10, height: 20 }] });
  const answer = await get(who.sam, one);
  expect(Buffer.from(await answer.arrayBuffer())).toEqual(PNG);
  expect(answer.headers.get('content-disposition')).toMatch(/^inline/);
  expect(answer.headers.get('x-content-type-options')).toBe('nosniff');
  expect(answer.headers.get('cache-control')).toMatch(/^private/);
  await no(get(who.kai, one), 404);
  await no(chat.receive(who.kai, id, file(PNG)), 404);
  // Sent once, it cannot be sent again or taken back, and somebody else’s cannot be sent at all.
  await no(chat.send(who.maya, id, { clientId: 'picture-2', files: [one] }) as Promise<unknown>, 400);
  await chat.dropFile(who.maya, one);
  expect((await get(who.sam, one)).status).toBe(200);
  const { id: other } = await up();
  await no(chat.send(who.sam, id, { clientId: 'picture-3', files: [other] }) as Promise<unknown>, 400);
  expect((await chat.loadShelf(who.sam, id, 'media')).items).toMatchObject([{ messageId: sent.id, file: { id: one } }]);
  await chat.act(who.sam, { action: 'delete', messageIds: [sent.id], everyone: false });
  await no(get(who.sam, one), 404);
  await chat.act(who.maya, { action: 'delete', messageIds: [sent.id], everyone: true });
  await no(get(who.maya, one), 404);
});

it('believes the bytes and not the name', async () => {
  const page = Buffer.from('<html><script>alert(1)</script></html>');
  for (const [name, type] of [['x.html', 'text/html'], ['x.svg', 'image/svg+xml'], ['x.png', 'image/png']]) {
    const answer = await get(who.maya, (await up({ name, type }, page)).id);
    expect([answer.headers.get('content-type'), answer.headers.get('content-disposition')!.split(';')[0]]).toEqual(['application/octet-stream', 'attachment']);
  }
  expect(await up({ name: '../../né"\r\n.png' })).toMatchObject({ type: 'image/png' });
  const odd = await get(who.maya, (await up({ name: 'né"\r\n.png' })).id, null, true);
  expect(odd.headers.get('content-disposition')).toMatch(/^attachment; filename="n_/);
  expect(await up({ type: 'text/html' })).toMatchObject({ type: 'image/png' });
});

it('gives a stretch of a recording', async () => {
  const { id: one } = await up({ type: 'audio/wav', name: 'v.wav', seconds: 3, wave: [1, 50, 100] }, WAV);
  const part = await get(who.maya, one, 'bytes=0-3');
  expect([part.status, part.headers.get('content-range'), await part.text()]).toEqual([206, `bytes 0-3/${WAV.length}`, 'RIFF']);
  expect((await get(who.maya, one, 'bytes=-4')).headers.get('content-range')).toBe(`bytes ${WAV.length - 4}-${WAV.length - 1}/${WAV.length}`);
  expect((await get(who.maya, one, 'bytes=9999-')).status).toBe(416);
  expect(await chat.send(who.maya, id, { clientId: 'voice-one', voice: one })).toMatchObject({ kind: 'VOICE', voice: { seconds: 3, wave: [1, 50, 100] } });
  await no(up({ seconds: 3 }), 400);
});

it('puts a large file together from its parts, and takes no nonsense', async () => {
  const all = Buffer.concat([PNG, Buffer.alloc(5_000_000, 7)]);
  const cut = (part: number, more: Partial<Upload> = {}) => chat.receive(who.maya, id, file(all.subarray(part * 4_000_000, (part + 1) * 4_000_000), { size: all.length, part, parts: 2, ...more }));
  const { id: upload } = await cut(0);
  await no(get(who.maya, upload), 404);
  await no(chat.send(who.maya, id, { clientId: 'half-of-it', files: [upload] }) as Promise<unknown>, 400);
  await no(chat.receive(who.sam, id, file(all.subarray(4_000_000), { size: all.length, part: 1, parts: 2, upload })), 404);
  await no(cut(1), 404);
  expect(await cut(1, { upload })).toMatchObject({ id: upload, bytes: all.length, type: 'image/png' });
  expect(Buffer.from(await (await get(who.maya, upload)).arrayBuffer()).equals(all)).toBe(true);
  await no(up({ size: 11_000_000, parts: 3 }), 413, /Free plan allows files up to 10 MB/);
  await no(up({ size: 0 }, Buffer.alloc(0)), 400, /empty/);
  await no(up({ size: 5 }), 400);
});

it('keeps files out of first messages and out of groups that do not want them', async () => {
  id = (await chat.openChat(who.lena, { userId: 'maya' })).chat.id;
  await no(up({}, PNG, who.lena), 403, /only be words/);
  id = (await chat.newGroup(who.maya, { clientId: 'files-group', title: 'Quiet', people: ['sam'], rules: { media: false } })).chat.id;
  const [{ id: invitation }] = (await chat.home(who.sam)).requests.filter(({ kind }) => kind === 'GROUP');
  await chat.answerRequest(who.sam, invitation, { kind: 'GROUP', answer: 'accept' });
  await no(up({}, PNG, who.sam), 403);
  await up();
});

it('forwards a file without sending it twice, and the copy outlives the first', async () => {
  const { id: one } = await up();
  const sent = (await chat.send(who.maya, id, { clientId: 'forward-me', files: [one] })) as ChatMessage;
  const to = (await chat.openChat(who.maya, { userId: 'kai' })).chat.id;
  const { sent: copies } = await chat.act(who.maya, { action: 'forward', messageIds: [sent.id], chatIds: [to], clientId: 'forward-9' });
  const copy = copies![0].message.files[0].id;
  expect(copy).not.toBe(one);
  await chat.act(who.maya, { action: 'delete', messageIds: [sent.id], everyone: true });
  expect((await get(who.kai, copy)).status).toBe(200);
  await no(get(who.sam, copy), 404);
});
