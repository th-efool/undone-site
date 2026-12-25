import styles from '@/src/modules/social/client/people/Profile.module.css';

/** The shape of a profile while it is on its way. */
export default function Loading() {
  return (
    <main className={styles.page} aria-busy="true" aria-label="Opening the profile">
      <div className={styles.board}>
        <div className={styles.card}><div className={styles.scene} /><div className={`${styles.who} ${styles.ghost}`}><i /><i /><i /></div></div>
        <div className={styles.columns}><div><div className={`${styles.block} ${styles.empty}`} /></div><div><div className={`${styles.block} ${styles.empty}`} /></div></div>
      </div>
    </main>
  );
}
