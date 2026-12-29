import type { ReactNode } from 'react';
import Link from 'next/link';
import styles from './PaperCard.module.css';

/** Paper colours of a pile, so neighbours never look the same. */
export const PAPERS = ['navy', 'green', 'red', 'yellow', 'blue'] as const;

interface PaperCardProps {
  title: string;
  /** Where a tap anywhere on the card leads. */
  href: string;
  picture: ReactNode;
  /** Counts up through the pile and picks the colour. */
  index: number;
  /** One line below the title. */
  meta: ReactNode;
  /** Sits right of the words, at the thumb. */
  action?: ReactNode;
  /** 0 to 100. */
  percent?: number;
}

/** A cohort as a card to hold: the whole picture on top, big words on coloured paper below. */
export function PaperCard({ title, href, picture, index, meta, action, percent }: PaperCardProps) {
  return (
    <article className={styles.card} data-paper={PAPERS[index % PAPERS.length]}>
      <div className={styles.cover}>{picture}</div>
      <Link href={href} className={styles.all} aria-label={`Open ${title}`} prefetch={false} draggable={false} />
      <div className={styles.words}>
        <div>
          <h2>{title}</h2>
          <div className={styles.meta}>{meta}</div>
        </div>
        {action}
      </div>
      {percent !== undefined && <span className={styles.bar} role="progressbar" aria-label={`Progress for ${title}`} aria-valuenow={percent} aria-valuemin={0} aria-valuemax={100}><i style={{ width: `${percent}%` }} /></span>}
    </article>
  );
}
