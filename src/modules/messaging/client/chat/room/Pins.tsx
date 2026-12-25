'use client';

import { useState } from 'react';
import { X } from 'lucide-react';
import type { ChatMessage } from '../../../shared/chat';
import { chatStore, useChats } from '../store';
import { messageInShort } from '../words';
import styles from './Pins.module.css';

const NONE: ChatMessage[] = [];
const key = (id: string) => `undone.chat.pins.${id}`;

/** What is pinned, newest first: a tap goes there and brings up the one before it. Closing hides it for me until something new is pinned. */
export function Pins({ id }: { id: string }) {
  const pins = useChats((state) => state.details[id]?.pins ?? NONE);
  const me = useChats((state) => state.me?.id);
  const [step, setStep] = useState(0);
  const [hidden, setHidden] = useState(() => localStorage.getItem(key(id)));
  const newest = [...pins].sort((a, b) => b.seq - a.seq);
  const index = newest.length ? step % newest.length : 0;
  const shown = newest[index];
  if (!shown || hidden === newest[0].id) return null;
  return (
    <div className={styles.pins}>
      <button type="button" className={styles.go} onClick={() => { void chatStore.jumpTo(shown.seq); setStep(index + 1); }}>
        <span className={styles.bars} aria-hidden="true">{newest.map((pin, place) => <i key={pin.id} data-on={place === index || undefined} />).reverse()}</span>
        <span className={styles.words}><b>Pinned{newest.length > 1 && ` ${newest.length - index} of ${newest.length}`}</b><span>{messageInShort(shown, me)}</span></span>
      </button>
      <button type="button" className={styles.close} aria-label="Hide what is pinned" onClick={() => { localStorage.setItem(key(id), newest[0].id); setHidden(newest[0].id); }}><X aria-hidden="true" /></button>
    </div>
  );
}
