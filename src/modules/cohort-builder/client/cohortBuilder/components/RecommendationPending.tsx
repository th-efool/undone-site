'use client';
import styles from './RecommendationResults.module.css';

/** Plain props: a running search for `query`, with an optional Cancel. */
export interface RecommendationPendingProps {
  query: string;
  onCancel?: () => void;
}

export function RecommendationPending({ query, onCancel }: RecommendationPendingProps) {
  return (
    <section className={styles.results} aria-label="Find cohort recommendations">
      <header className={styles.heading}>
        <p className={styles.eyebrow}>A little curiosity goes a long way</p>
        <h1>Finding your people…</h1>
        <p className={styles.subtitle}>
          {query ? `Looking for cohorts about “${query}”.` : 'A learning journey starts with your curiosity.'}
        </p>
      </header>
      <div role="status" className={styles.status}>
        <p>Searching for matching cohorts and creators right now…</p>
        {onCancel && (
          <button type="button" className={styles.retry} onClick={onCancel}>
            Cancel
          </button>
        )}
      </div>
    </section>
  );
}
