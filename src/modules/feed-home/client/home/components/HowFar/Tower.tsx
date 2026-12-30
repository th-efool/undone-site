'use client';

import Image from 'next/image';
import { useState } from 'react';
import styles from './HowFar.module.css';

const FALLBACK_COVER = '/images/landing/screen.webp';
/** Deep and middle of each colour, as on the notes board. */
export const HUES = [['#98490a', '#f2a02e'], ['#17646b', '#4fafaa'], ['#a92a1c', '#f0826c'], ['#23527a', '#6fa9cf'], ['#4a1636', '#b8577c']] as const;

const PIECE = 8, SINGLE = 14, MOST = 24;

/** How tall the blocks are together. Every piece counts the same at first; after a very busy week a tower still grows with each one, but hardly. */
export const heightOf = (pieces: number) => (pieces <= SINGLE ? pieces * PIECE : Math.round(SINGLE * PIECE + 12 * Math.log2(pieces / SINGLE)));
/** One block for every piece, all equally thick, and slimmer in a busy week. More than these nobody counts: the number is on top. */
export function blocksOf(pieces: number): number[] {
  const blocks = Math.min(pieces, MOST);
  return Array.from({ length: blocks }, () => heightOf(pieces) / blocks);
}

const from = (id: string) => [...id].reduce((sum, letter) => (sum * 31 + letter.charCodeAt(0)) >>> 0, 5);
/** Everybody has a colour of their own, unless one of the two before them has it already. */
export function huesOf(ids: string[]) {
  const hues: number[] = [];
  ids.forEach((id, index) => { const own = from(id) % HUES.length; hues.push([own, own + 1, own + 2].map((hue) => hue % HUES.length).find((hue) => hue !== hues[index - 1] && hue !== hues[index - 2])!); });
  return hues;
}

/** What they finished this week, with the number on top. */
export function Tower({ id, pieces }: { id: string; pieces: number }) {
  const seed = from(id), blocks = blocksOf(pieces), count = blocks.length;
  if (!count) return <span className={styles.blocks}><i className={styles.free} /></span>;
  return (
    <span className={styles.blocks}>
      <i className={styles.count} style={{ '--i': count + 1 } as React.CSSProperties}><b>{pieces.toLocaleString('en-GB')}</b> {pieces === 1 ? 'piece' : 'pieces'}</i>
      {blocks.map((tall, index) => (
        // Nobody stacks perfectly.
        <i key={count - index} className={styles.block} data-light={(count - index) % 2 ? '' : undefined}
          style={{ '--tall': tall, '--off': `${((seed >> (index % 6)) % 3) - 1}px`, '--i': count - index } as React.CSSProperties} />
      ))}
    </span>
  );
}

const AROUND = 2 * Math.PI * 46;
/** A small picture to know it by, and around it how far they are through the season. */
export function Ring({ src, done, says }: { src: string; done: number; says: string }) {
  const [broken, setBroken] = useState(false);
  return (
    <span className={styles.ring} aria-hidden="true">
      <Image src={!broken && src ? src : FALLBACK_COVER} alt="" width={160} height={160} unoptimized draggable={false} onError={() => setBroken(true)} />
      <svg viewBox="0 0 100 100">
        <circle cx="50" cy="50" r="46" />
        {done > 0 && <circle cx="50" cy="50" r="46" data-done="" strokeDasharray={`${Math.max(0.02, done) * AROUND} ${AROUND}`} />}
      </svg>
      <b>{says}</b>
    </span>
  );
}
