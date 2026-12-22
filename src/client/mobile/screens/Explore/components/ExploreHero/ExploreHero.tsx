import Image from 'next/image';
import styles from './ExploreHero.module.css';

export function ExploreHero() {
  return (
    <header className={styles.hero}>
      <Image
        src="/images/mobile/explore/explore-hero-dusk.webp"
        alt=""
        fill
        priority
        fetchPriority="high"
        sizes="100vw"
        className={styles.art}
      />
      <div className={styles.bar}>
        <span className={styles.brand}>Undone</span>
        <span className={styles.page}>Explore</span>
      </div>
      <h2 className={styles.headline}>
        Sink down
        <br />
        the rabbit hole
      </h2>
      <p className={styles.sub}>See how far your curiosity takes you.</p>
    </header>
  );
}
