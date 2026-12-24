import 'server-only';
import pg from 'pg';
import { getPostgresPoolConfig } from '@/src/server/infrastructure/db/postgres/client';

/** The newest rows shown; the counts are always of everybody. */
export const SHOWN = 500;

const DATABASES = [
  { id: 'live', name: 'Live', url: () => process.env.DATABASE_URL },
  { id: 'old', name: 'Old', url: () => process.env.OLD_DATABASE_URL },
];

export interface WaitlistRow { id: string; email: string; phone: string; channel: string; at: Date }
export interface AccountRow { id: string; name: string | null; email: string | null; username: string | null; role: string; how: string; at: Date }
export type List<T> = { total: number; rows: T[] } | { problem: string };

/** Which databases can be looked at. Choosing one changes this page only, never what the site itself uses. */
export const databases = () => DATABASES.map(({ id, name, url }) => ({ id, name, ready: Boolean(url()) }));

export function pickDatabase(id: unknown): string {
  return databases().find((d) => d.id === id && d.ready)?.id ?? 'live';
}

function explain(error: unknown): string {
  const code = (error as { code?: string } | null)?.code;
  if (code === '53000') return 'This database has used up its monthly Neon quota and refuses to answer.';
  if (code === '42P01') return 'This database does not have this table.';
  console.error('Reading sign-ups failed:', code ?? 'unknown');
  return `Could not read this database${code ? ` (${code})` : ''}.`;
}

const WAITLIST = `SELECT id, email, phone, channel, "createdAt" AT TIME ZONE 'UTC' AS at, count(*) OVER ()::int AS total
  FROM waitlist_signups ORDER BY "createdAt" DESC LIMIT ${SHOWN}`;

const ACCOUNTS = `SELECT u.id, u.name, u.email, u.username, u.role::text AS role, u."createdAt" AT TIME ZONE 'UTC' AS at, count(*) OVER ()::int AS total,
    concat_ws(', ', (SELECT string_agg(DISTINCT a.provider, ', ') FROM accounts a WHERE a."userId" = u.id),
      CASE WHEN u.password_hash IS NOT NULL THEN 'password' END) AS how
  FROM users u ORDER BY u."createdAt" DESC LIMIT ${SHOWN}`;

export async function readSignups(id: string): Promise<{ waitlist: List<WaitlistRow>; accounts: List<AccountRow> }> {
  const connectionString = DATABASES.find((d) => d.id === id)?.url();
  const pool = new pg.Pool(getPostgresPoolConfig({ connectionString, max: 2 }));
  // An idle connection dropped by the server must not take the process down.
  pool.on('error', () => {});
  const list = async <T>(sql: string): Promise<List<T>> => {
    try {
      const { rows } = await pool.query(sql);
      return { total: rows[0]?.total ?? 0, rows };
    } catch (error) {
      return { problem: explain(error) };
    }
  };
  try {
    const [waitlist, accounts] = await Promise.all([list<WaitlistRow>(WAITLIST), list<AccountRow>(ACCOUNTS)]);
    return { waitlist, accounts };
  } finally {
    await pool.end();
  }
}
