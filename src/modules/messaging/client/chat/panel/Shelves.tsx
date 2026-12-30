'use client';

import { useEffect, useRef, useState } from 'react';
import { ArrowUpRight, Download, File as FileIcon, Link2, Mic, Play } from 'lucide-react';
import type { ChatDetails, Shelf, ShelfPage } from '../../../shared/chat';
import { chatApi } from '../api';
import { day } from '../does';
import { chatStore } from '../store';
import { minutes, size } from '../words';
import styles from './Panel.module.css';

const SHELVES = { media: 'Photos', files: 'Files', links: 'Links', voice: 'Voice' } as const;
const EMPTY: Record<Shelf, string> = { media: 'No photos yet', files: 'No files yet', links: 'No links yet', voice: 'Nobody has said a word yet' };
type Item = ShelfPage['items'][number];
interface Loaded { items: Item[]; more: boolean; state: 'loading' | 'here' | 'failed' }

/** Everything that was ever put into a chat. A shelf is fetched when somebody opens it; tapping a thing shows where it was said. */
export function Shelves({ chatId, counts }: { chatId: string; counts: ChatDetails['counts'] | undefined }) {
  const [picked, setPicked] = useState<Shelf | null>(null);
  const kinds = Object.keys(SHELVES) as Shelf[];
  // Opens on the first one with something on it.
  const shelf = picked ?? (counts && kinds.find((kind) => counts[kind])) ?? 'media';
  return (
    <section className={styles.shelves} aria-label="In this chat">
      <div className={styles.tabsWrap}>
        <div className={styles.tabs} role="tablist" onKeyDown={(event) => {
          const by = { ArrowRight: 1, ArrowLeft: -1 }[event.key];
          if (!by) return;
          const next = kinds[(kinds.indexOf(shelf) + by + kinds.length) % kinds.length];
          setPicked(next);
          event.currentTarget.querySelector<HTMLElement>(`[data-shelf=${next}]`)?.focus();
        }}>
          {kinds.map((kind) => <button key={kind} type="button" role="tab" data-shelf={kind} aria-selected={shelf === kind} tabIndex={shelf === kind ? 0 : -1} title={counts?.[kind] ? String(counts[kind]) : undefined} onClick={() => setPicked(kind)}>{SHELVES[kind]}{!!counts?.[kind] && <b>{counts[kind]}</b>}</button>)}
        </div>
      </div>
      {counts && (counts[shelf] ? <Things key={`${shelf} ${counts[shelf]}`} chatId={chatId} shelf={shelf} /> : <p className={styles.nothing}>{EMPTY[shelf]}</p>)}
    </section>
  );
}

function Things({ chatId, shelf }: { chatId: string; shelf: Shelf }) {
  const [{ items, more, state }, setLoaded] = useState<Loaded>({ items: [], more: true, state: 'here' });
  const end = useRef<HTMLDivElement>(null);
  const load = useRef<() => void>(undefined);
  const before = items.at(-1)?.seq;
  useEffect(() => {
    load.current = () => {
      setLoaded((now) => ({ ...now, state: 'loading' }));
      chatApi.shelf(chatId, shelf, before).then((page) => setLoaded((now) => ({ items: [...now.items, ...page.items], more: page.more, state: 'here' })), () => setLoaded((now) => ({ ...now, state: 'failed' })));
    };
  });
  const wants = more && state === 'here';
  useEffect(() => {
    if (!wants) return;
    const watch = new IntersectionObserver(([entry]) => { if (entry.isIntersecting) load.current?.(); }, { rootMargin: '300px' });
    watch.observe(end.current!);
    return () => watch.disconnect();
  }, [wants, before]);
  const show = (item: Item) => () => void chatStore.jumpTo(item.seq);
  return (
    <div role="tabpanel" aria-label={SHELVES[shelf]} aria-busy={state === 'loading' || undefined}>
      <ul className={shelf === 'media' ? styles.photos : styles.things}>
        {items.map((item, index) => <li key={`${item.messageId} ${index}`}>{shelf === 'media' ? <Photo item={item} onClick={show(item)} /> : <Thing item={item} onClick={show(item)} />}</li>)}
        {shelf === 'media' && state === 'loading' && [0, 1, 2].map((one) => <li key={one} className={styles.bone} />)}
      </ul>
      {state === 'failed' && <p className={styles.nothing}>That didn’t load. <button type="button" onClick={() => load.current?.()}>Try again</button></p>}
      <div ref={end} />
    </div>
  );
}

function Photo({ item: { file, author, at }, onClick }: { item: Item; onClick: () => void }) {
  if (!file) return null;
  const film = file.type.startsWith('video/');
  return (
    <button type="button" aria-label={`${film ? 'Video' : 'Photo'} from ${author.name}, ${day(at)}. Show it in the chat`} onClick={onClick}>
      {/* eslint-disable-next-line @next/next/no-img-element -- a private file, checked on each request */}
      {film ? <><video src={`${file.url}#t=0.1`} muted preload="metadata" /><Play aria-hidden="true" /></> : <img src={file.url} alt="" loading="lazy" />}
    </button>
  );
}

function Thing({ item: { file, link, voice, author, at }, onClick }: { item: Item; onClick: () => void }) {
  const Icon = voice ? Mic : link ? Link2 : FileIcon;
  const line = voice ? `${minutes(voice.seconds)} · ${day(at)}` : link ? link.host : `${size(file?.bytes ?? 0)} · ${day(at)}`;
  return (
    <>
      <button type="button" title="Show it in the chat" onClick={onClick}>
        <i><Icon aria-hidden="true" /></i>
        <span><b>{voice ? author.name : link ? link.text || link.host : file?.name}</b><small>{line}</small></span>
      </button>
      {link && <a href={link.url} target="_blank" rel="noopener noreferrer nofollow" aria-label={`Open ${link.host}`} title="Open"><ArrowUpRight aria-hidden="true" /></a>}
      {file && !voice && <a href={file.url} download={file.name} aria-label={`Download ${file.name}`} title="Download"><Download aria-hidden="true" /></a>}
    </>
  );
}
