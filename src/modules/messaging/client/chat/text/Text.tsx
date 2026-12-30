'use client';

import { memo, useState, type ReactNode } from 'react';
import Link from 'next/link';
import type { ChatMessage } from '../../../shared/chat';
import { onlyEmoji, parse, type Piece } from './format';
import styles from './Text.module.css';

function Spoiler({ children }: { children: ReactNode }) {
  const [shown, setShown] = useState(false);
  return shown ? <span className={styles.shown}>{children}</span> : (
    <button type="button" className={styles.spoiler} aria-label="Hidden words. Show them" onClick={(event) => { event.stopPropagation(); setShown(true); }}><span aria-hidden="true">{children}</span></button>
  );
}

/** The words of a message. `me` is my username: people who mention me see my name, I see "@you". */
export const Text = memo(function Text({ text, mentions, me }: { text: string; mentions?: ChatMessage['mentions']; me?: string | null }) {
  const draw = (pieces: Piece[]): ReactNode[] => pieces.map((piece, index) => {
    if (typeof piece === 'string') return piece;
    switch (piece.type) {
      case 'bold': return <strong key={index}>{draw(piece.inside)}</strong>;
      case 'italic': return <em key={index}>{draw(piece.inside)}</em>;
      case 'struck': return <s key={index}>{draw(piece.inside)}</s>;
      case 'spoiler': return <Spoiler key={index}>{draw(piece.inside)}</Spoiler>;
      case 'code': return <code key={index} className={styles.code}>{piece.text}</code>;
      case 'block': return <pre key={index} className={styles.block} tabIndex={0}><code>{piece.text}</code></pre>;
      case 'link': return piece.href.startsWith(`${window.location.origin}/`)
        ? <Link key={index} href={piece.href.slice(window.location.origin.length)}>{piece.text}</Link>
        : <a key={index} href={piece.href} target="_blank" rel="noopener noreferrer nofollow">{piece.text}</a>;
      case 'name': {
        const { username } = piece;
        const same = (other?: string | null) => other?.toLowerCase() === username.toLowerCase();
        return mentions?.some((one) => same(one.username)) ? <Link key={index} className={styles.name} href={`/u/${username}`}>@{same(me) ? 'you' : username}</Link> : `@${username}`;
      }
    }
  });
  return <span className={styles.text} data-text data-big={onlyEmoji(text) || undefined}>{draw(parse(text))}</span>;
});
