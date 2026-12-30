'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowDown, ArrowUp, Search, X } from 'lucide-react';
import type { ChatSearch } from '../../../shared/chat';
import { chatApi } from '../api';
import { chatStore, useChats } from '../store';
import styles from './Finder.module.css';

const FACETS = { all: 'All', links: 'Links', pins: 'Pins', polls: 'Polls', files: 'Files' } as const;
type Facet = keyof typeof FACETS;
const HAS_LINK = /https?:\/\/\S+/i;

/** Search inside one chat: "2 of 14", older with ↑ or Enter, newer with ↓, or jump across Links, Pins, Polls, Files. */
export function Finder({ id, onClose }: { id: string; onClose: () => void }) {
  const field = useRef<HTMLInputElement>(null);
  const [typed, setTyped] = useState('');
  const [facet, setFacet] = useState<Facet>('all');
  const [found, setFound] = useState<{ query: string; answer: ChatSearch | null } | null>(null);
  const [index, setIndex] = useState(0);
  const loaded = useChats((state) => state.rooms[id]?.messages);
  const pins = useChats((state) => state.details[id]?.pins);
  const query = typed.trim();

  useEffect(() => { field.current?.focus(); }, []);
  useEffect(() => {
    if (facet !== 'all' || !query) return;
    const asking = new AbortController();
    const timer = setTimeout(() => {
      chatApi.search(query, id, asking.signal).then((answer) => {
        setFound({ query, answer });
        setIndex(0);
        if (answer.messages[0]) void chatStore.jumpTo(answer.messages[0].seq);
      }).catch(() => { if (!asking.signal.aborted) setFound({ query, answer: null }); });
    }, 220);
    return () => { clearTimeout(timer); asking.abort(); };
  }, [query, id, facet]);

  const facetHits = useMemo(() => {
    if (facet === 'all') return [];
    const source = facet === 'pins' && pins?.length ? pins : (loaded ?? []).slice().reverse();
    const q = query.toLowerCase();
    return source.filter((message) => {
      if (message.gone) return false;
      if (facet === 'links' && !HAS_LINK.test(message.text)) return false;
      if (facet === 'pins' && !message.pinned) return false;
      if (facet === 'polls' && !message.poll) return false;
      if (facet === 'files' && !message.files.length) return false;
      if (!q) return true;
      return message.text.toLowerCase().includes(q) || message.author.name.toLowerCase().includes(q) || message.files.some((file) => file.name.toLowerCase().includes(q));
    });
  }, [facet, loaded, pins, query]);

  const hits = facet === 'all' ? (query && found?.query === query ? found.answer?.messages ?? [] : []) : facetHits;
  const total = facet === 'all' ? (query && found?.query === query ? found.answer?.total ?? 0 : 0) : facetHits.length;
  const go = (next: number) => { if (!hits[next]) return; setIndex(next); void chatStore.jumpTo(hits[next].seq); };
  const pickFacet = (next: Facet) => {
    setFacet(next);
    setIndex(0);
    if (next !== 'all') {
      const source = next === 'pins' && pins?.length ? pins : (loaded ?? []).slice().reverse();
      const first = source.find((m) => !m.gone && (next === 'links' ? HAS_LINK.test(m.text) : next === 'pins' ? m.pinned : next === 'polls' ? !!m.poll : m.files.length > 0));
      if (first) void chatStore.jumpTo(first.seq);
    }
  };

  return (
    <div className={styles.finder} role="search">
      <div className={styles.bar}>
        <label>
          <Search aria-hidden="true" />
          <input
            ref={field} data-bare-input type="text" inputMode="search" enterKeyHint="search" autoComplete="off" placeholder={facet === 'all' ? 'Search in this chat' : `Filter ${FACETS[facet].toLowerCase()}…`} aria-label="Search in this chat" value={typed} onChange={(event) => { setTyped(event.target.value); setIndex(0); }}
            onKeyDown={(event) => {
              if (event.key === 'Enter' || event.key === 'ArrowUp' || event.key === 'ArrowDown') { event.preventDefault(); go(index + (event.key === 'ArrowDown' || (event.key === 'Enter' && event.shiftKey) ? -1 : 1)); }
            }}
          />
          <small role="status">{facet === 'all' ? (query && found?.query === query && (found.answer ? (total ? `${index + 1} of ${total}` : 'Nothing') : 'Search didn’t work')) : (total ? `${index + 1} of ${total}` : 'None')}</small>
        </label>
        <button type="button" aria-label="Older" disabled={index + 1 >= hits.length} onClick={() => go(index + 1)}><ArrowUp aria-hidden="true" /></button>
        <button type="button" aria-label="Newer" disabled={index === 0} onClick={() => go(index - 1)}><ArrowDown aria-hidden="true" /></button>
        <button type="button" aria-label="Close search" onClick={onClose}><X aria-hidden="true" /></button>
      </div>
      <div className={styles.chips} role="group" aria-label="Filter in chat">
        {(Object.keys(FACETS) as Facet[]).map((one) => (
          <button key={one} type="button" aria-pressed={facet === one} onClick={() => pickFacet(one)}>{FACETS[one]}</button>
        ))}
      </div>
    </div>
  );
}
