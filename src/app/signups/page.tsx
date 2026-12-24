import type { Metadata } from 'next';
import { cookies } from 'next/headers';
import { COOKIE, isOpen } from '@/src/modules/landing/server/signupsLock';
import { databases, pickDatabase, readSignups, SHOWN, type List } from '@/src/modules/landing/server/signups';
import styles from './signups.module.css';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Sign-ups', robots: { index: false, follow: false } };

const PROBLEMS: Record<string, string> = {
  wrong: 'Wrong password.',
  unset: 'No password is set on this server yet (SIGNUPS_PASSWORD).',
  wait: 'Too many tries. Wait an hour.',
  down: 'The live database did not answer. Try again in a minute.',
};
const when = new Intl.DateTimeFormat('en-IN', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Kolkata' });

function Table<T extends { id: string }>({ title, list, columns }: { title: string; list: List<T>; columns: [string, (row: T) => string][] }) {
  return (
    <section className={styles.section}>
      <h2>{title} {'total' in list && <b>{list.total}</b>}</h2>
      {'problem' in list ? <p role="alert">{list.problem}</p> : list.total === 0 ? <p>Nobody yet.</p> : (
        <div className={styles.scroll} tabIndex={0} role="region" aria-label={title}>
          <table>
            <thead><tr>{columns.map(([name]) => <th key={name} scope="col">{name}</th>)}</tr></thead>
            <tbody>{list.rows.map((row) => <tr key={row.id}>{columns.map(([name, read]) => <td key={name}>{read(row) || '–'}</td>)}</tr>)}</tbody>
          </table>
        </div>
      )}
      {'total' in list && list.total > SHOWN && <p>Showing the newest {SHOWN}.</p>}
    </section>
  );
}

export default async function SignupsPage({ searchParams }: { searchParams: Promise<{ db?: string; no?: string }> }) {
  const { db, no } = await searchParams;
  if (!isOpen((await cookies()).get(COOKIE)?.value)) {
    return (
      <main className={styles.page}>
        <form className={styles.lock} method="post" action="/api/signups">
          <h1>Sign-ups</h1>
          <label htmlFor="password">Password</label>
          <input id="password" name="password" type="password" autoComplete="current-password" required autoFocus />
          {no && PROBLEMS[no] && <p role="alert">{PROBLEMS[no]}</p>}
          <button>Open</button>
        </form>
      </main>
    );
  }

  const chosen = pickDatabase(db);
  const { waitlist, accounts } = await readSignups(chosen);
  return (
    <main className={styles.page}>
      <header className={styles.header}>
        <h1>Sign-ups</h1>
        <nav aria-label="Database" className={styles.toggle}>
          {databases().map((d) => d.ready
            // A plain link: it always reads the database again.
            ? <a key={d.id} href={`/signups?db=${d.id}`} aria-current={d.id === chosen ? 'page' : undefined}>{d.name}</a>
            : <span key={d.id} title="Set OLD_DATABASE_URL to use it">{d.name} (not connected)</span>)}
        </nav>
        <form method="post" action="/api/signups"><button name="lock" value="1">Lock</button></form>
      </header>
      <Table title="Waitlist" list={waitlist} columns={[
        ['Email', (r) => r.email], ['Number', (r) => r.phone], ['Reach by', (r) => r.channel], ['Signed up (IST)', (r) => when.format(r.at)],
      ]} />
      <Table title="Accounts" list={accounts} columns={[
        ['Email', (r) => r.email ?? ''], ['Name', (r) => r.name ?? ''], ['Username', (r) => r.username ?? ''], ['Signs in with', (r) => r.how], ['Role', (r) => r.role], ['Joined (IST)', (r) => when.format(r.at)],
      ]} />
    </main>
  );
}
