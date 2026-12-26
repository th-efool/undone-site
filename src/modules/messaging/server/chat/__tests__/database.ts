import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { PGlite, types } from '@electric-sql/pglite';
import pg from 'pg';

const OIDS = Object.values(types).filter((oid) => typeof oid === 'number') as number[];
type Query = { text: string; values?: unknown[]; types?: { getTypeParser(oid: number, format: string): (text: string) => unknown } };

/** A real Postgres inside this process, behind the real Prisma client: the chat is mostly SQL, and a mocked database would test nothing. One connection, taken in turns. */
class LitePool extends pg.Pool {
  private turn: Promise<unknown> = Promise.resolve();
  constructor(private readonly lite: PGlite) { super({ max: 1 }); }
  private take(): Promise<() => void> {
    let free!: () => void;
    const before = this.turn;
    this.turn = new Promise<void>((resolve) => { free = resolve; });
    return before.then(() => free);
  }
  private async run(query: Query | string, values?: unknown[]) {
    const { text, values: own, types: parse } = typeof query === 'string' ? { text: query, values, types: undefined } : query;
    const { rows, fields, affectedRows } = await this.lite.query(text, own ?? values ?? [], {
      rowMode: parse ? 'array' : 'object', ...(parse && { parsers: Object.fromEntries(OIDS.map((oid) => [oid, parse.getTypeParser(oid, 'text')])) }),
    });
    return { rows, fields, rowCount: affectedRows || rows.length };
  }
  override connect = (async () => {
    const free = await this.take();
    const client = Object.assign(Object.create(null), { query: this.run.bind(this), release: free, on: () => client, once: () => client, removeListener: () => client });
    return client;
  }) as never;
  override query = (async (query: Query | string, values?: unknown[]) => {
    const free = await this.take();
    try { return await this.run(query, values); } finally { free(); }
  }) as never;
}

/** Call before importing anything that imports the Prisma client. */
export async function openDatabase() {
  const lite = new PGlite();
  await lite.exec(execFileSync(process.execPath, [createRequire(import.meta.url).resolve('prisma/build/index.js'), 'migrate', 'diff', '--from-empty', '--to-schema', 'prisma/schema.prisma', '--script'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }));
  (globalThis as unknown as { pool: unknown }).pool = new LitePool(lite);
  return lite;
}

export type People = Record<'maya' | 'sam' | 'kai' | 'nora' | 'tom' | 'lena' | 'arjun', { id: string; guest: boolean }>;
/** Maya, Sam, Kai and Nora are friends of Maya; Tom follows her; Lena is a stranger; Arjun is blocked by her. */
export async function somePeople(): Promise<People> {
  const { prisma } = await import('@/src/server/infrastructure/db/postgres/client');
  const names = ['maya', 'sam', 'kai', 'nora', 'tom', 'lena', 'arjun'] as const;
  await prisma.rateLimitBucket.deleteMany();
  await prisma.conversation.deleteMany();
  await prisma.user.deleteMany();
  await prisma.user.createMany({ data: names.map((id) => ({ id, username: id, email: `${id}@test.dev`, name: `${id[0].toUpperCase()}${id.slice(1)} Test` })) });
  await prisma.socialProfile.createMany({ data: names.map((userId) => ({ userId, friendCode: userId })) });
  const now = new Date(Date.now() - 60_000);
  for (const friend of ['sam', 'kai', 'nora']) {
    const [lowId, highId] = ['maya', friend].sort();
    await prisma.friendship.create({ data: { lowId, highId, requesterId: 'maya', acceptedAt: now } });
    await prisma.follow.createMany({ data: [{ followerId: 'maya', followeeId: friend, acceptedAt: now }, { followerId: friend, followeeId: 'maya', acceptedAt: now }] });
  }
  await prisma.follow.create({ data: { followerId: 'tom', followeeId: 'maya', acceptedAt: now } });
  await prisma.userBlock.create({ data: { blockerId: 'maya', blockedId: 'arjun', createdAt: now } });
  return Object.fromEntries(names.map((id) => [id, { id, guest: false }])) as People;
}
