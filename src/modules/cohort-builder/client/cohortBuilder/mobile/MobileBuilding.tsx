import type { CSSProperties, ReactNode } from 'react';
import { AlertCircle, ArrowRight, Check, Pause } from 'lucide-react';
import type { CohortAction, CohortWorkspace } from '@/src/modules/cohort-builder/shared/cohort-builder/contracts';
import { BUILD_STEP_LABELS } from '@/src/modules/cohort-builder/shared/cohort-builder/creation-view';
import { CREATION_STAGES, type StageProgressDetails, type StageStatus } from '@/src/modules/cohort-builder/shared/cohort-builder/creation-progress';
import type { BuildState, KeyIdea } from '../stages/BuildingStageView';
import { ProcessingFailures } from '../stages/ProcessingFailures';
import { InkUnderline } from '../components/InkUnderline';
import { thumbFor } from '../components/SeasonShelves';
import styles from './MobileBuilding.module.css';

const MAX_IDEAS = 12;

export interface MobileBuildingProps {
  workspace: CohortWorkspace;
  dispatchAction: (action: CohortAction) => Promise<boolean>;
  state: BuildState;
  details: StageProgressDetails;
  percent: number;
  ideas: KeyIdea[];
  title: ReactNode;
  /** Set when something stopped or finished; a running build needs no explanation. */
  subtitle?: string;
  error: string | null;
  staleLessons: boolean;
  statusText: Record<StageStatus['status'], string>;
  sourceStatus: (source: CohortWorkspace['sources'][number]) => string;
}

/** Three notes on torn paper: the latest ideas, or the sources while we are still reading them. */
function Notes({ ideas, workspace, working }: { ideas: KeyIdea[]; workspace: CohortWorkspace; working: boolean }) {
  const titles = ideas.length ? ideas.slice(-3).map(idea => idea.topic) : workspace.sources.slice(0, 3).map(source => source.label);
  return (
    <div className={styles.notes} data-working={working || undefined} aria-hidden="true">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img className={styles.torn} src="/images/mobile/quest-torn-blue.webp" alt="" />
      <svg className={styles.rays} viewBox="0 0 350 40" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round">
        <path d="M18 14l13 10M37 6l3 14M12 31l14 2M314 22l9-13M318 31l15-5" />
      </svg>
      {[1, 0, 2].map(slot => (
        <span key={slot} className={styles.note} data-slot={slot}>
          <b>{titles[slot]}</b>
          {titles[slot] && (
            <span className={styles.ink}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={thumbFor(titles[slot], `${workspace.intent} ${titles[slot]}`)} alt="" />
            </span>
          )}
          <i /><i /><i />
        </span>
      ))}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img className={styles.tape} src="/images/creation/pieces/g-tape-blue.webp" alt="" />
    </div>
  );
}

const STEP_ICON: Partial<Record<StageStatus['status'], ReactNode>> = {
  complete: <Check size={15} strokeWidth={3} />,
  failed: <AlertCircle size={20} />,
  canceled: <Pause size={13} />,
};

export function MobileBuilding({
  workspace, dispatchAction, state, details, percent, ideas, title, subtitle, error, staleLessons, statusText, sourceStatus,
}: MobileBuildingProps) {
  const sources = workspace.sources;
  const act = (type: 'open_materials' | 'cancel_text_processing' | 'retry_processing' | 'open_review') => () => void dispatchAction({ type });
  const primary =
    state === 'complete' && workspace.journey?.step === 'ready'
      ? { label: 'Review my cohort', run: act('open_review') }
      : error
        ? { label: 'Try again', run: act('retry_processing') }
        : state === 'stopped' || state === 'waiting'
          ? { label: 'Continue building', run: act('retry_processing') }
          : null;

  return (
    <section className={styles.view} data-state={state} aria-labelledby="building-title">
      <h1 id="building-title" className={styles.title}>
        {title}
        <InkUnderline className={styles.underline} />
      </h1>
      {subtitle && <p className={styles.subtitle}>{subtitle}</p>}

      <ProcessingFailures workspace={workspace} dispatchAction={dispatchAction} />
      {error && (
        <div role="alert" className={styles.alert}>
          <strong>We couldn’t finish building your cohort.</strong>
          <p>{error}</p>
        </div>
      )}
      {state !== 'failed' && <Notes ideas={ideas} workspace={workspace} working={state === 'running'} />}

      <div className={styles.progress}>
        <div
          className={styles.track}
          role="progressbar"
          aria-label="Overall progress"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={percent}
          style={{ '--p': percent / 100 } as CSSProperties}
        />
        <span aria-hidden="true">{percent}%</span>
      </div>

      <ol className={styles.steps} aria-label="Steps">
        {CREATION_STAGES.map(stage => {
          const item = details[stage];
          const status = state === 'complete' ? 'complete' : item.status;
          return (
            <li key={stage} data-status={status} aria-current={status === 'running' ? 'step' : undefined}>
              <span className={styles.marker} aria-hidden="true">{STEP_ICON[status]}</span>
              <span>{BUILD_STEP_LABELS[stage].long}</span>
              <small>
                {status === 'running' && stage === 'understanding' && sources.length > 1
                  ? `${item.completedCount} of ${sources.length}`
                  : status === 'running' ? 'Now' : statusText[status]}
              </small>
            </li>
          );
        })}
      </ol>

      {staleLessons && (
        <p className={styles.stale} role="status">
          A lesson references changed or removed source text. It will be refreshed when building finishes.
        </p>
      )}

      <section className={styles.ideas} aria-label="Key ideas found so far">
        <h2>Ideas found so far</h2>
        {ideas.length === 0 ? (
          <p role="status">
            {state === 'running' ? 'They will appear here as we read your material.' : 'None yet. They appear once your material has been read.'}
          </p>
        ) : (
          <ul aria-live="polite">
            {ideas.slice(-MAX_IDEAS).reverse().map(idea => <li key={idea.topic}>{idea.topic}</li>)}
            {ideas.length > MAX_IDEAS && <li data-more="">and {ideas.length - MAX_IDEAS} more</li>}
          </ul>
        )}
      </section>

      {state === 'running' && <p className={styles.keepGoing}>Close the tab if you like, we’ll keep going.</p>}

      {sources.length > 0 && (
        <details className={styles.sources}>
          <summary>{sources.length} {sources.length === 1 ? 'source' : 'sources'}</summary>
          <ul>
            {sources.map(source => (
              <li key={source.id}>
                <span>{source.label}</span>
                <small>{sourceStatus(source)}</small>
              </li>
            ))}
          </ul>
        </details>
      )}
      {state !== 'complete' && (
        <div className={styles.quiet}>
          <button type="button" onClick={act('open_materials')}>Add or change sources</button>
          {state === 'running' && <button type="button" onClick={act('cancel_text_processing')}>Stop building</button>}
        </div>
      )}

      {primary && (
        <div data-dock="">
          <button type="button" disabled={sources.length === 0} onClick={primary.run}>
            {primary.label} <ArrowRight size={18} aria-hidden="true" />
          </button>
        </div>
      )}
    </section>
  );
}
