import styles from './CohortMobileSkeleton.module.css';

/** Static placeholder shaped like the mobile overview. CSS shows it on phones only. */
export function CohortMobileSkeleton() {
  return (
    <div className={styles.skeleton} role="status" aria-label="Loading cohort">
      <span className={styles.wordmark}>Undone</span>
      <span className={styles.cover} />
      <span className={styles.title} />
      <span className={styles.line} />
      <span className={styles.track} />
      <span className={styles.rule} />
      <span className={styles.heading} />
      <span className={styles.line} />
      <span className={styles.line} />
      <span className={styles.line} />
    </div>
  );
}
