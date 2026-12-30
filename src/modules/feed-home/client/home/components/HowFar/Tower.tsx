'use client';

import Image from 'next/image';
import { useState } from 'react';
import { COLOUR_NAMES, COLOURS } from '@/src/modules/social/shared/look';
import styles from './HowFar.module.css';

const FALLBACK_COVER = '/images/landing/screen.webp';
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

/** A cohort: its picture is the ground floor, what they finished stands on it. */
export function Tower({ id, cover, pieces, asleep }: { id: string; cover: string; pieces: number; asleep?: boolean }) {
  const [broken, setBroken] = useState(false);
  const src = !broken && cover ? cover : FALLBACK_COVER;
  const seed = from(id);
  const blocks = blocksOf(pieces), count = blocks.length;
  return (
    <span className={styles.blocks} data-asleep={asleep || undefined} style={{ '--colour': COLOURS[COLOUR_NAMES[seed % COLOUR_NAMES.length]] } as React.CSSProperties}>
      {count === 0 && <i className={styles.free} />}
      {blocks.map((tall, index) => (
        // Nobody stacks perfectly.
        <i key={count - index} className={styles.block} data-light={(count - index) % 2 ? '' : undefined}
          style={{ '--tall': tall, '--off': `${((seed >> (index % 6)) % 5) - 2}px`, '--i': count - index } as React.CSSProperties} />
      ))}
      <Image src={src} alt="" width={480} height={600} unoptimized draggable={false} onError={() => setBroken(true)} className={styles.cover} data-lying={/ytimg\.com|unsplash/.test(src) || undefined} />
    </span>
  );
}
