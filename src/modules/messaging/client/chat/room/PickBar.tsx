'use client';

import { Copy, Forward, Trash2, X } from 'lucide-react';
import type { ChatMessage, ChatRow } from '../../../shared/chat';
import { copy, useSay } from '../does';
import { useChatUi } from '../ui';
import styles from './PickBar.module.css';

/** Stands where the writing line was while messages are being picked. */
export function PickBar({ chat, picked }: { chat: ChatRow; picked: ChatMessage[] }) {
  const ui = useChatUi();
  const say = useSay();
  const none = picked.length === 0;
  const inOrder = [...picked].sort((a, b) => a.seq - b.seq);
  const words = inOrder.filter(({ text }) => text).map(({ text }) => text).join('\n');
  return (
    <footer className={styles.bar} role="toolbar" aria-label="Picked messages">
      <button type="button" className={styles.close} aria-label="Stop picking" onClick={() => ui.pick(null)}><X aria-hidden="true" /></button>
      <b role="status">{none ? 'Pick some messages' : `${picked.length} picked`}</b>
      <button type="button" disabled={none || inOrder.some(({ kind }) => kind === 'CARD')} onClick={() => ui.show({ kind: 'forward', messages: inOrder })}><Forward aria-hidden="true" /><span>Forward</span></button>
      <button type="button" disabled={!words} onClick={() => { void copy(words, 'Copied.', say); ui.pick(null); }}><Copy aria-hidden="true" /><span>Copy</span></button>
      <button type="button" data-danger disabled={none} onClick={() => ui.show({ kind: 'delete', chat, messages: inOrder })}><Trash2 aria-hidden="true" /><span>Delete</span></button>
    </footer>
  );
}
