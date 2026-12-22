import Link from 'next/link';
import type { ExploreItem } from '../../exploreItems';
import { ExploreCover } from '../ExploreCover/ExploreCover';
import styles from './ExploreCards.module.css';

/** Large cover with the title on the image. */
export function QuestCard({ item, compact = false }: { item: ExploreItem; compact?: boolean }) {
  return (
    <Link href={item.href} className={compact ? styles.questCompact : styles.quest}>
      <ExploreCover
        id={item.id}
        src={item.cover}
        sizes={compact ? '50vw' : '82vw'}
        className={styles.cover}
      />
      <div className={styles.questText}>
        <h3 className={styles.questTitle}>{item.title}</h3>
        {item.meta && <span className={styles.questMeta}>{item.meta}</span>}
      </div>
    </Link>
  );
}

/** Small cover with the title below it, or beside it when `wide`. */
export function DiscoveryCard({ item, wide = false }: { item: ExploreItem; wide?: boolean }) {
  return (
    <Link href={item.href} className={wide ? styles.discoveryWide : styles.discovery}>
      <div className={styles.thumb}>
        <ExploreCover id={item.id} src={item.cover} sizes="34vw" className={styles.cover} />
      </div>
      <div className={styles.discoveryText}>
        <h3 className={styles.discoveryTitle}>{item.title}</h3>
        {item.author && <span className={styles.discoveryMeta}>By {item.author}</span>}
        {(wide || !item.author) && item.meta && (
          <span className={styles.discoveryMeta}>{item.meta}</span>
        )}
      </div>
    </Link>
  );
}
