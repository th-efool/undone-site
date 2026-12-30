'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Search, X } from 'lucide-react';
import { useToast } from '@/src/client/hooks/useToast';
import { creationSignInUrl } from '@/src/modules/auth-user/shared/auth/returnTo';
import { pictureOf } from '@/src/modules/social/shared/look';
import type { PeoplePage as Data, PersonRow } from '@/src/modules/social/shared/people';
import { pageOf, peopleApi } from '@/src/modules/social/shared/people-ui/api';
import button from '@/src/modules/social/shared/people-ui/Button.module.css';
import { cheer } from '@/src/client/feel/bursts';
import { PersonLine } from '@/src/modules/social/shared/people-ui/PersonLine';
import type { TieState } from '@/src/modules/social/shared/people-ui/ties';
import { useTie } from '@/src/modules/social/shared/people-ui/useTie';
import { useShareLink } from '@/src/modules/social/shared/useShareLink';
import styles from './PeoplePage.module.css';

const PAUSE_MS = 180;

/** Finding somebody: by name, through somebody you both know, or with a link for whoever is not here yet. */
export function PeoplePage({ initial, start = '' }: { initial?: Data; start?: string }) {
  const { data, error } = useQuery({ queryKey: ['people', 'page'], queryFn: peopleApi.page, initialData: initial, staleTime: 30_000, refetchOnWindowFocus: true, retry: 1 });
  const link = useShareLink(data?.me.friendCode ?? '');
  const share = data?.me.guest ? undefined : link;
  const client = useQueryClient();
  const toast = useToast();
  /** For a link that went too far. */
  const newLink = async () => {
    try {
      const { friendCode } = await peopleApi.save({ newLink: true });
      client.setQueryData<Data>(['people', 'page'], (known) => known && { ...known, me: { ...known.me, friendCode } });
      toast.success('You have a new link. The old one is over.');
    } catch (problem) {
      toast.error((problem as Error).message);
    }
  };
  const router = useRouter();
  const [words, setWords] = useState(start);
  const asked = usePaused(words.trim());
  const list = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const found = useQuery({ queryKey: ['people', 'search', asked], queryFn: ({ signal }) => peopleApi.search(asked, signal), enabled: !!asked, staleTime: 30_000, retry: 1, placeholderData: (before) => (asked ? before : undefined) });
  const searching = !!words.trim();

  /** Arrow keys walk through the people below; Enter in the field opens the first one. */
  const walk = (event: React.KeyboardEvent) => {
    const typing = event.target === input.current;
    if (typing && event.key === 'Enter' && asked === words.trim() && !found.isPlaceholderData && found.data?.[0]) { event.preventDefault(); router.push(pageOf(found.data[0].person)); return; }
    if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;
    const people = [...(list.current?.querySelectorAll<HTMLElement>('a[data-person]') ?? [])];
    const next = people.indexOf((event.target as HTMLElement).closest<HTMLElement>('a[data-person]')!) + (event.key === 'ArrowDown' ? 1 : -1);
    if (!people.length || (typing && event.key === 'ArrowUp')) return;
    event.preventDefault();
    (next < 0 ? input.current : people[Math.min(next, people.length - 1)])?.focus();
  };

  return (
    <main className={styles.page}>
      <div className={styles.board} onKeyDown={walk}>
        <h1>Who are you <em>looking for?</em></h1>
        <div className={styles.columns}>
          <div className={styles.main}>
            <label className={styles.search}>
              <Search aria-hidden="true" />
              <input ref={input} type="search" value={words} onChange={(event) => setWords(event.target.value)} placeholder="A name or @username" aria-label="Search people by name or username" autoComplete="off" spellCheck={false} />
              {words && <button type="button" aria-label="Empty the search" onClick={() => { setWords(''); input.current?.focus(); }}><X aria-hidden="true" /></button>}
            </label>
            <div ref={list} className={styles.main}>
              {searching ? <div className={styles.main} data-old={found.isPlaceholderData || undefined}><Results rows={asked ? found.data : undefined} words={asked} error={found.error} onShare={share} /></div> : (
                <>
                  {!!data?.asking.length && (
                    <section className={styles.group} data-asking aria-labelledby="asking">
                      <h2 id="asking">{data.asking.length === 1 ? 'Somebody is' : `${data.asking.length} people are`} asking for you</h2>
                      <ul>{data.asking.map((row) => <li key={row.person.id}><Asking row={row} /></li>)}</ul>
                    </section>
                  )}
                  {data ? data.friends.length > 0 ? (
                    <section className={styles.group} aria-labelledby="friends"><h2 id="friends">Your friends</h2><ul className={styles.friends}>{data.friends.map((row) => <li key={row.person.id}><PersonLine row={row} size="small" /></li>)}</ul></section>
                  ) : !data.asking.length && <Nobody title="Nobody here yet" onShare={share}>Look somebody up, or send your link to the first one.</Nobody>
                    : error ? <Nobody title="That didn’t load">{error.message}</Nobody> : <Ghosts />}
                </>
              )}
            </div>
          </div>
          <div className={styles.side}>
            <section className={styles.link}>
              {data?.me.guest ? (
                <>
                  <h2>Bring your friends</h2>
                  <p>With an account of your own you can add them and write to them.</p>
                  <Link href={creationSignInUrl('/people')} className={button.button}>Make an account</Link>
                </>
              ) : (
                <>
                  <h2>Not here yet?</h2>
                  <p>Send them your link. When they open it, you get a question and say yes.</p>
                  <button type="button" className={button.button} disabled={!data} onClick={share}>Copy my link</button>
                  <button type="button" className={button.button} data-kind="bare" data-size="small" disabled={!data} onClick={() => void newLink()}>Make a new link</button>
                </>
              )}
            </section>
            {!!data?.suggested.length && (
              <section className={styles.know} aria-labelledby="know">
                <h2 id="know">You might know</h2>
                <ul>{data.suggested.map((row) => <li key={row.person.id}><PersonLine row={row} size="small" /></li>)}</ul>
              </section>
            )}
          </div>
        </div>
      </div>
    </main>
  );
}

/** The value once it has been left alone for a moment. */
function usePaused(value: string) {
  const [paused, setPaused] = useState(value);
  useEffect(() => {
    const timer = window.setTimeout(() => setPaused(value), value ? PAUSE_MS : 0);
    return () => window.clearTimeout(timer);
  }, [value]);
  return paused;
}

/** Whoever has exactly this username first, then friends, people somebody I know knows, and everybody else. */
export function groupsOf(rows: PersonRow[], words: string): [title: string | null, rows: PersonRow[]][] {
  const handle = words.replace(/^@/, '').toLowerCase();
  const groups: [string | null, PersonRow[]][] = [[null, []], ['Your friends', []], ['You have somebody in common', []], ['Everybody else', []]];
  for (const row of rows) groups[row.person.username?.toLowerCase() === handle ? 0 : row.tie === 'friends' ? 1 : row.why ? 2 : 3][1].push(row);
  const filled = groups.filter(([, people]) => people.length);
  return filled.length === 1 ? [[null, filled[0][1]]] : filled;
}

function Results({ rows, words, error, onShare }: { rows?: PersonRow[]; words: string; error: Error | null; onShare?: () => void }) {
  if (error && !rows) return <Nobody title="That didn’t work">{error.message}</Nobody>;
  if (!rows) return <Ghosts />;
  return (
    <>
      <p className={styles.unseen} role="status">{rows.length === 1 ? '1 person' : `${rows.length} people`} found</p>
      {rows.length === 0 && <Nobody title={`Nobody called “${words}”`} onShare={onShare}>Maybe they spell it differently. Or they’re not here yet.</Nobody>}
      {groupsOf(rows, words).map(([title, people]) => (
        <section key={title ?? 'first'} className={styles.group}>
          {title && <h2>{title}</h2>}
          <ul>{people.map((row) => <li key={row.person.id}><PersonLine row={{ ...row, why: row.why ?? (row.tie === 'friends' ? 'You’re friends' : row.followsMe ? 'Follows you' : null) }} /></li>)}</ul>
        </section>
      ))}
    </>
  );
}

/** Somebody who wants to follow me, until I answer. */
function Asking({ row }: { row: PersonRow }) {
  const [answer, setAnswer] = useState<TieState | null>(null);
  const { now: next, act } = useTie(row.person, { tie: row.tie, followsMe: row.followsMe, asksMe: true }, { onChange: setAnswer });
  const now = answer ?? next;
  if (!now.asksMe && !now.followsMe) return <PersonLine row={{ ...row, why: 'We won’t tell them' }}><span /></PersonLine>;
  if (!now.asksMe) return <PersonLine row={{ ...row, tie: now.tie, followsMe: now.followsMe, why: now.tie === 'friends' ? 'You’re friends now' : 'Follows you now' }} />;
  return (
    <PersonLine row={now.tie === 'following' ? { ...row, why: 'You follow them. They want to be friends' } : row}>
      <div className={styles.answers}>
        <button type="button" className={button.button} data-size="small" onClick={(event) => { cheer(event.currentTarget); void act('accept', true); }}>Be friends</button>
        {/* When I follow them already, letting them follow makes us friends: one question, one yes. */}
        {now.tie !== 'following' && <button type="button" className={button.button} data-kind="white" data-size="small" onClick={() => void act('accept')}>Just let them follow</button>}
        <button type="button" className={button.button} data-kind="bare" data-size="small" aria-label={`No to ${row.person.name}`} onClick={() => void act('decline')}>No</button>
      </div>
    </PersonLine>
  );
}

const Ghosts = () => <div className={styles.group} aria-hidden="true"><ul>{[0, 1, 2].map((index) => <li key={index}><div className={styles.ghost}><i /><span /></div></li>)}</ul></div>;

function Nobody({ title, children, onShare }: { title: string; children: React.ReactNode; onShare?: () => void }) {
  return (
    <div className={styles.nobody}>
      {/* eslint-disable-next-line @next/next/no-img-element -- small fixed pictures of the site's own */}
      <span aria-hidden="true"><img src={pictureOf({ face: 'parting', outfit: 'raincoat' }, true)} alt="" /></span>
      <div><h2>{title}</h2><p>{children}</p>{onShare && <button type="button" className={button.button} onClick={onShare}>Send my link</button>}</div>
    </div>
  );
}
