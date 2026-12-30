'use client';

import Image from 'next/image';
import { useState } from 'react';
import styles from './HowFar.module.css';

const FALLBACK_COVER = '/images/landing/screen.webp';
/** Deep and middle of each colour, as on the notes board. */
export const HUES = [['#98490a', '#f2a02e'], ['#17646b', '#4fafaa'], ['#a92a1c', '#f0826c'], ['#23527a', '#6fa9cf'], ['#4a1636', '#b8577c']] as const;

const PIECE = 8, SINGLE = 14, ON_TOP = 6;

/** How tall the blocks are together. Every piece counts the same at first; later a tower still grows with each one, but a thousand fit on the page. */
export const heightOf = (pieces: number) => (pieces <= SINGLE ? pieces * PIECE : Math.round(SINGLE * PIECE + 26 * Math.log2(pieces / SINGLE)));
/** The height of every block, the top one first: one for each piece, until older ones are pressed together into thick ones. */
export function blocksOf(pieces: number): number[] {
  if (pieces <= SINGLE) return Array.from({ length: pieces }, () => PIECE);
  const old = heightOf(pieces) - ON_TOP * PIECE, thick = Math.round(old / 28);
  return [...Array.from({ length: ON_TOP }, () => PIECE), ...Array.from({ length: thick }, () => old / thick)];
}

const from = (id: string) => [...id].reduce((sum, letter) => (sum * 31 + letter.charCodeAt(0)) >>> 0, 5);
/** Everybody has a colour of their own, unless one of the two before them has it already. */
export function huesOf(ids: string[]) {
  const hues: number[] = [];
  ids.forEach((id, index) => { const own = from(id) % HUES.length; hues.push([own, own + 1, own + 2].map((hue) => hue % HUES.length).find((hue) => hue !== hues[index - 1] && hue !== hues[index - 2])!); });
  return hues;
}

/** What they finished, with the number on top. */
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

/** Every card has the same size and still shows the whole picture: where it does not reach, it goes on out of focus. */
export function Cover({ src }: { src: string }) {
  const [broken, setBroken] = useState(false);
  const picture = { src: !broken && src ? src : FALLBACK_COVER, alt: '', width: 480, height: 600, unoptimized: true, draggable: false };
  return (
    <span className={styles.cover} aria-hidden="true">
      <Image {...picture} alt="" className={styles.around} />
      <Image {...picture} alt="" className={styles.whole} onError={() => setBroken(true)} />
    </span>
  );
}
