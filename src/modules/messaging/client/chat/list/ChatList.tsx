'use client';

import { useMemo, useRef, useState, type ReactNode, type RefObject } from 'react';
import { useGlide } from '@/src/client/feel/useGlide';
import Link from 'next/link';
import { Archive, ArrowLeft, ChevronRight, Search, SquarePen, X } from 'lucide-react';
import { pictureOf } from '@/src/modules/social/shared/look';
import { Pair } from '../ChatFace';
import { chatStore, useChats } from '../store';
import { useChatUi } from '../ui';
import { FILTERS, isUnread, linesOf, type Filter } from './order';
import { Results } from './Results';
import { FreshRow, Row } from './Row';
import { RowBones } from './Bones';
import styles from './List.module.css';

/** Everybody I talk to. `today` is always the first row. */
export function ChatList({ today, field }: { today: ReactNode; field: RefObject<HTMLInputElement | null> }) {
  const status = useChats((state) => state.status);
  const offline = useChats((state) => state.offline);
  const guest = useChats((state) => state.guest);
  const chats = useChats((state) => state.chats);
  const fresh = useChats((state) => state.fresh);
  const openId = useChats((state) => state.openId);
  const requests = useChats((state) => state.requests);
  const { show } = useChatUi();
  const [filter, setFilter] = useState<Filter>('all');
  const [archived, setArchived] = useState(false);
  const [typed, setTyped] = useState('');
  const keys = useRef<((event: React.KeyboardEvent) => void) | null>(null);
  const list = useRef<HTMLUListElement>(null);

  const all = useMemo(() => Object.values(chats), [chats]);
  const lines = useMemo(() => linesOf({ chats, fresh, openId }, filter, archived), [chats, fresh, openId, filter, archived]);
  // A chat somebody writes in goes up past the others, where one can see it.
  useGlide(list, lines.map(({ id }) => id).join(), `${filter}${archived}`);
  const unread = all.filter((chat) => !chat.archived && isUnread(chat)).length;
  const away = all.filter((chat) => chat.archived);
  const query = typed.trim();
  const stop = lines.some(({ id }) => id === openId) ? openId : lines[0]?.id;
  const nobody = status === 'ready' && !all.some(({ kind }) => kind !== 'SAVED') && !fresh.length;
  const clear = () => { setTyped(''); field.current?.blur(); };

  const move = (event: React.KeyboardEvent) => {
    if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;
    const rows = [...list.current!.querySelectorAll<HTMLElement>('[data-row]')];
    const next = rows[rows.indexOf(document.activeElement as HTMLElement) + (event.key === 'ArrowDown' ? 1 : -1)];
    if (next) { event.preventDefault(); next.focus(); }
  };

  return (
    <section className={styles.list} aria-label="People and groups">
      <header className={styles.head}>
        <h1>Social</h1>
        {!guest && <button type="button" className={styles.write} aria-label="Write to somebody" title="Write to somebody" onClick={() => show({ kind: 'write' })}><SquarePen aria-hidden="true" /></button>}
      </header>
      <label className={styles.search}>
        <Search aria-hidden="true" />
        <input
          ref={field} data-bare-input type="text" inputMode="search" enterKeyHint="search" autoComplete="off" placeholder="Search people and messages" aria-label="Search people and messages" title="Ctrl K"
          role="combobox" aria-expanded={!!query} aria-controls="chat-results" value={typed} onChange={(event) => setTyped(event.target.value)}
          onKeyDown={(event) => { if (event.key === 'Escape') { event.preventDefault(); clear(); } else keys.current?.(event); }}
        />
        {typed && <button type="button" aria-label="Clear" onClick={() => { setTyped(''); field.current?.focus(); }}><X aria-hidden="true" /></button>}
      </label>
      {offline && <p className={styles.offline} role="status">No connection. Trying again…</p>}

      {query ? <Results query={query} keys={keys} onDone={clear} /> : (
        <>
          {archived ? (
            <button type="button" className={styles.back} onClick={() => setArchived(false)}><ArrowLeft aria-hidden="true" />Archived</button>
          ) : (
            <div className={styles.filters} role="group" aria-label="Show">
              {(Object.keys(FILTERS) as Filter[]).map((one) => <button key={one} type="button" aria-pressed={filter === one} onClick={() => setFilter(one)}>{FILTERS[one]}{one === 'unread' && unread > 0 && <b>{unread}</b>}</button>)}
            </div>
          )}
          <div className={styles.scroll}>
            {!archived && filter === 'all' && today}
            {!archived && requests.length > 0 && (
              <button type="button" className={styles.requests} onClick={() => show({ kind: 'requests' })}>
                <Pair people={[...new Map(requests.map(({ person }) => [person.id, person])).values()]} />
                <b>{requests.length === 1 ? requests[0].person.name : `${requests.length} people`} {requests.some(({ kind }) => kind !== 'CHAT') ? (requests.length === 1 ? 'is waiting for you' : 'are waiting for you') : requests.length === 1 ? 'wants to talk to you' : 'want to talk to you'}</b>
                <ChevronRight aria-hidden="true" />
              </button>
            )}
            {status === 'loading' && <RowBones />}
            {status === 'failed' && <p className={styles.nothing} role="alert">Your chats didn’t load. <button type="button" onClick={() => void chatStore.load()}>Try again</button></p>}
            {status === 'ready' && (
              <ul ref={list} className={styles.rows} onKeyDown={move}>
                {lines.map((line) => line.chat ? <Row key={line.id} id={line.id} stop={line.id === stop} /> : <FreshRow key={line.id} friend={line.fresh} stop={line.id === stop} />)}
              </ul>
            )}
            {!archived && filter === 'all' && away.length > 0 && (
              <button type="button" className={styles.archive} onClick={() => setArchived(true)}><span><Archive aria-hidden="true" /></span><b>Archived</b>{away.some(isUnread) && <i role="img" aria-label="Something new in there" />}<small>{away.length}</small></button>
            )}
            {nobody && filter === 'all' && !archived ? (
              <div className={styles.nobody}>
                {/* eslint-disable-next-line @next/next/no-img-element -- a small drawing of the site's own */}
                <img src={pictureOf({ face: 'bun', outfit: 'raincoat' }, true)} alt="" />
                <h2>Nobody here yet</h2>
                <p>It’s better with somebody.</p>
                <Link href="/people">Find somebody</Link>
              </div>
            ) : status === 'ready' && !lines.length && <p className={styles.nothing}>{archived ? 'Nothing archived' : filter === 'unread' ? 'You’ve read everything' : filter === 'groups' ? 'No groups yet' : 'No friends to write to yet'}</p>}
          </div>
        </>
      )}
    </section>
  );
}
