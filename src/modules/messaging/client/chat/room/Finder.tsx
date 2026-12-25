'use client';

import { useEffect, useRef, useState } from 'react';
import { ArrowDown, ArrowUp, Search, X } from 'lucide-react';
import type { ChatSearch } from '../../../shared/chat';
import { chatApi } from '../api';
import { chatStore } from '../store';
import styles from './Finder.module.css';

/** Search inside one chat: "2 of 14", older with ↑ or Enter, newer with ↓. */
export function Finder({ id, onClose }: { id: string; onClose: () => void }) {
  const field = useRef<HTMLInputElement>(null);
  const [typed, setTyped] = useState('');
  const [found, setFound] = useState<{ query: string; answer: ChatSearch | null } | null>(null);
  const [index, setIndex] = useState(0);
  const query = typed.trim();
  const hits = query && found?.query === query ? found.answer?.messages ?? [] : [];
  const total = query && found?.query === query ? found.answer?.total ?? 0 : 0;

  useEffect(() => { field.current?.focus(); }, []);
  useEffect(() => {
    if (!query) return;
    const asking = new AbortController();
    const timer = setTimeout(() => {
      chatApi.search(query, id, asking.signal).then((answer) => {
        setFound({ query, answer });
        setIndex(0);
        if (answer.messages[0]) void chatStore.jumpTo(answer.messages[0].seq);
      }).catch(() => { if (!asking.signal.aborted) setFound({ query, answer: null }); });
    }, 220);
    return () => { clearTimeout(timer); asking.abort(); };
  }, [query, id]);
  const go = (next: number) => { if (!hits[next]) return; setIndex(next); void chatStore.jumpTo(hits[next].seq); };

  return (
    <div className={styles.finder} role="search">
      <label>
        <Search aria-hidden="true" />
        <input
          ref={field} data-bare-input type="text" inputMode="search" enterKeyHint="search" autoComplete="off" placeholder="Search in this chat" aria-label="Search in this chat" value={typed} onChange={(event) => setTyped(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter' || event.key === 'ArrowUp' || event.key === 'ArrowDown') { event.preventDefault(); go(index + (event.key === 'ArrowDown' || (event.key === 'Enter' && event.shiftKey) ? -1 : 1)); }
          }}
        />
        <small role="status">{query && found?.query === query && (found.answer ? (total ? `${index + 1} of ${total}` : 'Nothing') : 'Search didn’t work')}</small>
      </label>
      <button type="button" aria-label="Older" disabled={index + 1 >= hits.length} onClick={() => go(index + 1)}><ArrowUp aria-hidden="true" /></button>
      <button type="button" aria-label="Newer" disabled={index === 0} onClick={() => go(index - 1)}><ArrowDown aria-hidden="true" /></button>
      <button type="button" aria-label="Close search" onClick={onClose}><X aria-hidden="true" /></button>
    </div>
  );
}
