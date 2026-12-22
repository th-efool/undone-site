import Link from 'next/link';
import type React from 'react';
import { ArrowRight, ChevronDown, Clock, Gauge, Layers, Users } from 'lucide-react';
import type { RecommendationResult } from '@/src/modules/cohort-builder/shared/cohort-creation/contracts';
import styles from './RecommendationResults.module.css';
import { useState } from 'react';
import { RecommendationCover } from './RecommendationCover';
import { FoundSources, type FoundSource } from './FoundSources';

export function RecommendationResults({
  result,
  onCreateOwn,
  onBuildFrom,
}: {
  result: RecommendationResult;
  onCreateOwn: () => void;
  onBuildFrom?: (items: FoundSource[]) => Promise<boolean>;
}) {

  const [found, setFound] = useState<FoundSource[]>([]);
  const [busy, setBusy] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Only offer an existing cohort when it shares a real word with the goal; an off-topic match is worse than none.
  const goalWords = result.intent.topic.value.toLowerCase().match(/[a-z]{4,}/g) ?? [];
  const top = result.items[0];
  const relevant = top && (goalWords.length === 0 ||
    goalWords.some(word => `${top.cohort.title} ${top.cohort.description ?? ''}`.toLowerCase().includes(word)));
  const best = relevant ? top : undefined;
  const hasItems = Boolean(best);

  // One build action: from the sources we found when there are any, otherwise from the goal alone.
  const build = async () => {
    if (!onBuildFrom || found.length === 0) return onCreateOwn();
    setBusy(true);
    setError(null);
    if (!(await onBuildFrom(found))) {
      setError("We couldn't start building. Please try again.");
      setBusy(false);
    }
  };

  return (
    <section aria-label="Cohort recommendations" className={styles.results}>
      <header className={styles.heading}>
        <p className={styles.eyebrow}>{result.intent.topic.value}</p>
        {hasItems ? (
          <h1>
            We found your <em>way in</em>
          </h1>
        ) : (
          <h1>
            Let&apos;s build your <em>way in</em>
          </h1>
        )}
        <p className={styles.subtitle}>
          {hasItems ? 'Build your own from what we found, or join one people are already learning.' : 'Nobody has started this one yet. We found sources to build it from.'}
        </p>
      </header>

      {result.mode === 'database_fallback' && (
        <p role="status" className={styles.status}>
          Showing database search results. AI assistance is unavailable.
        </p>
      )}

      <div className={styles.layout} data-join={best ? 'true' : undefined}>
        <div className={styles.buildCol}>
          {onBuildFrom && <FoundSources topic={result.intent.topic.value} onFound={setFound} />}
          {error && <p role="alert" className={styles.status}>{error}</p>}
          <div className={styles.primaryRow}>
            <div data-dock="">
              <button
                type="button"
                className={styles.buildBtn}
                onClick={() => void build()}
                disabled={busy}
                aria-label={hasItems ? 'Create my own cohort' : 'Create your own cohort'}
              >
                {busy ? 'Starting…' : 'Build my cohort'} <ArrowRight size={17} aria-hidden="true" />
              </button>
            </div>
            <span className={styles.foundNote} aria-hidden="true">cut into 60–240 s moments</span>
          </div>
        </div>
        {best && (
          <aside className={styles.joinCard} aria-label="Matching cohorts">
            <p className={styles.joinEyebrow}>Or join an existing cohort</p>
            <div className={styles.joinCover}>
              <RecommendationCover src={best.cohort.coverImage} featured title={best.cohort.title} />
            </div>
            <h2 className={styles.joinTitle}>{best.cohort.title}</h2>
            <ul className={styles.joinChips} aria-label="Cohort at a glance">
              <li><Users size={13} aria-hidden="true" /> {best.cohort.memberCount.toLocaleString('en-US')} learning</li>
              <li><Layers size={13} aria-hidden="true" /> {best.cohort.lessonCount} moments</li>
              <li><Gauge size={13} aria-hidden="true" /> {best.cohort.difficulty.charAt(0) + best.cohort.difficulty.slice(1).toLowerCase()}</li>
              {best.cohort.estimatedCompletionTime && <li><Clock size={13} aria-hidden="true" /> {best.cohort.estimatedCompletionTime}</li>}
            </ul>
            {(best.cohort.description || best.reason) && (
              <>
                <button type="button" className={styles.joinMore} aria-expanded={moreOpen} aria-controls="join-more" onClick={() => setMoreOpen(open => !open)}>
                  More <ChevronDown size={14} aria-hidden="true" data-open={moreOpen || undefined} />
                </button>
                <p id="join-more" className={styles.joinDesc} hidden={!moreOpen}>{best.cohort.description || best.reason}</p>
              </>
            )}
            {result.mode !== 'ai' && <p className={styles.joinHint}>First search result</p>}
            <Link className={styles.joinLink} href={`/cohort/${encodeURIComponent(best.cohort.cohortId)}`} aria-label={`Join ${best.cohort.title}`}>
              Join <ArrowRight size={14} aria-hidden="true" />
            </Link>
          </aside>
        )}
      </div>
    </section>
  );
}
