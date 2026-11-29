'use client';
import type { useCreation } from '../hooks/useCreation';
import styles from './RecommendationResults.module.css';

/** Plain props: a running search for `query`, with an optional Cancel. */
export interface RecommendationPendingProps {
  query: string;
  onCancel?: () => void;
}

/**
 * @deprecated Legacy shape driven by the retired `useCreation` hook. Still used by
 * CohortIntakeScreen and CreationExperience until they move to `{ query, onCancel }`.
 */
interface LegacyRecommendationPendingProps {
  creation: ReturnType<typeof useCreation>;
  initialQuery?: string;
}

function isLegacy(props: RecommendationPendingProps | LegacyRecommendationPendingProps): props is LegacyRecommendationPendingProps {
  return 'creation' in props && props.creation !== undefined;
}

export function RecommendationPending(props: RecommendationPendingProps | LegacyRecommendationPendingProps) {
  if (!isLegacy(props)) {
    return <PendingSearch query={props.query} onCancel={props.onCancel} />;
  }
  const { creation, initialQuery = '' } = props;
  const { snapshot } = creation;
  if (snapshot.status === 'running') {
    return <PendingSearch query={snapshot.query || initialQuery} onCancel={creation.cancel} error={snapshot.error?.message} />;
  }
  return (
    <section className={styles.results} aria-label="Find cohort recommendations">
      <header className={styles.heading}>
        <p className={styles.eyebrow}>A little curiosity goes a long way</p>
        <h1>What will you learn?</h1>
        <p className={styles.subtitle}>A learning journey starts with your curiosity.</p>
      </header>
      {snapshot.error && (
        <div className={styles.status} role="alert">
          <p>{snapshot.error.message}</p>
        </div>
      )}
      <form
        className={styles.queryForm}
        onSubmit={event => {
          event.preventDefault();
          const query = new FormData(event.currentTarget).get('query');
          if (typeof query === 'string') void creation.runQuery(query);
        }}
      >
        {snapshot.status === 'canceled' && <p role="status">Generation stopped. Your query is still here.</p>}
        <label htmlFor="learning-query">Your learning query</label>
        <textarea
          id="learning-query"
          name="query"
          defaultValue={snapshot.query || initialQuery}
          minLength={3}
          maxLength={2000}
          required
          rows={3}
        />
        <button className={styles.retry} type="submit" disabled={creation.queryPending}>
          {snapshot.status === 'canceled' || snapshot.error?.retryable ? 'Retry' : 'Find cohorts'}
        </button>
      </form>
    </section>
  );
}

function PendingSearch({ query, onCancel, error }: { query: string; onCancel?: () => void; error?: string }) {
  return (
    <section className={styles.results} aria-label="Find cohort recommendations">
      <header className={styles.heading}>
        <p className={styles.eyebrow}>A little curiosity goes a long way</p>
        <h1>Finding your people…</h1>
        <p className={styles.subtitle}>{query ? `Looking for cohorts about “${query}”.` : 'A learning journey starts with your curiosity.'}</p>
      </header>
      {error && (
        <div className={styles.status} role="alert">
          <p>{error}</p>
        </div>
      )}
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
