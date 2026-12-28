import { memo, useMemo, useState, type ReactNode } from 'react';
import { AlertCircle, Check, ChevronRight, Clock, Cpu, Image as ImageIcon, MessageCircle, Pencil } from 'lucide-react';
import type { CohortChunk, CohortLesson, CohortSource, CohortWorkspace } from '@/src/modules/cohort-builder/shared/cohort-builder/contracts';
import { validateCohortReadiness } from '@/src/modules/cohort-builder/shared/cohort-builder/readiness';
import { PacingChips } from '../components/FeedShape';
import { momentSeconds, thumbFor, totalMinutes } from '../components/SeasonShelves';
import { EvidenceDrawer, type EvidenceDrawerProps } from '../stages/CurriculumStageView';
import styles from './MobileReview.module.css';

export type ReviewTab = 'path' | 'overview' | 'lessons';

const TABS: { id: ReviewTab; label: string }[] = [
  { id: 'path', label: 'Path' },
  { id: 'overview', label: 'Details' },
  { id: 'lessons', label: 'Moments' },
];
/** The path is a preview; the Moments tab has the full list. */
const PATH_CARDS = 8;
const PATH_ROWS = 4;

export interface MobileReviewSeason { key: string; title: string; offset: number; lessons: CohortLesson[] }

export interface MobileReviewProps {
  workspace: CohortWorkspace;
  tab: ReviewTab;
  onTab: (tab: ReviewTab) => void;
  title: string;
  description: string;
  coverImage: string;
  level: ReactNode;
  outcomes: string[];
  requirements: string[];
  seasons: MobileReviewSeason[];
  chunkMap: Map<string, CohortChunk>;
  sourceMap: Map<string, CohortSource>;
  blockedReason: string | null;
  fixAction?: { label: string; run: () => void };
  onEditField: (field: 'title' | 'description' | 'cover' | 'outcomes' | 'requirements') => void;
  onEditSeason: (key: string, title: string) => void;
  onEditLesson: (lesson: CohortLesson) => void;
  onDiscuss: (lesson: CohortLesson) => void;
  onGoLive: () => void;
  onOpenMcp?: () => void;
  onSaveChunkMetrics?: EvidenceDrawerProps['onSaveChunkMetrics'];
}

const lessonElementId = (id: string) => (id.startsWith('lesson-') ? id : `lesson-${id}`);

/** Opens the Moments tab on one element; same event the chat uses to point at a lesson. */
const showInMoments = (targetId: string) =>
  window.dispatchEvent(new CustomEvent('cohort:highlight-entity', { detail: { targetId } }));

/** Thumbnails for neighbours: a repeat of one of the last few is drawn again. */
function lessonArt(lessons: CohortLesson[], topic: string): string[] {
  const picked: string[] = [];
  for (const { title } of lessons) {
    const recent = picked.slice(-3);
    let src = thumbFor(title, `${topic} ${title}`);
    for (let i = 1; i < 6 && recent.includes(src); i++) src = thumbFor(`${title} ${i}`, `${topic} ${title}`);
    picked.push(src);
  }
  return picked;
}

function Minutes({ lesson }: { lesson: CohortLesson & { durationSeconds?: number } }) {
  return (
    <small className={styles.minutes}>
      <Clock size={15} aria-hidden="true" /> {Math.max(1, Math.round(momentSeconds(lesson) / 60))}m
    </small>
  );
}

function Edit({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <button type="button" className={styles.edit} aria-label={`Edit ${label}`} onClick={onClick}>
      <Pencil size={19} strokeWidth={1.75} aria-hidden="true" />
    </button>
  );
}

const Moment = memo(function Moment({ lesson, number, chunkMap, sourceMap, chunkMetrics, onSaveChunkMetrics, onEditLesson, onDiscuss }: {
  lesson: CohortLesson;
  number: number;
  chunkMetrics?: CohortWorkspace['chunkMetrics'];
} & Pick<MobileReviewProps, 'chunkMap' | 'sourceMap' | 'onSaveChunkMetrics' | 'onEditLesson' | 'onDiscuss'>) {
  const [open, setOpen] = useState(false);
  const dimCount = lesson.metrics?.dimensions ? Object.keys(lesson.metrics.dimensions).length : 0;
  return (
    <li
      id={lessonElementId(lesson.id)}
      tabIndex={-1}
      className={styles.moment}
      // Something pointed here (the path, or the chat): show the whole moment.
      onFocus={event => { if (event.target === event.currentTarget) setOpen(true); }}
    >
      <details open={open} onToggle={event => { if (event.target === event.currentTarget) setOpen(event.currentTarget.open); }}>
        <summary>
          <span className={styles.number}>{number}</span>
          <div>
            <strong>{lesson.title}</strong>
            {lesson.metrics && (lesson.metrics.rating !== undefined || lesson.metrics.estimatedMinutes !== undefined || dimCount > 0) && (
              <p className={styles.metricsBadges}>
                {lesson.metrics.rating !== undefined && <span>★ {lesson.metrics.rating.toFixed(1)}/5</span>}
                {lesson.metrics.estimatedMinutes !== undefined && <span>~{lesson.metrics.estimatedMinutes}m</span>}
                {dimCount > 0 && <span>{dimCount}D tuned</span>}
              </p>
            )}
          </div>
        </summary>
        {open && (
          <div className={styles.momentBody}>
            <p>{lesson.objective}</p>
            <EvidenceDrawer
              sourceChunkIds={lesson.sourceChunkIds}
              chunkMap={chunkMap}
              sourceMap={sourceMap}
              chunkMetrics={chunkMetrics}
              onSaveChunkMetrics={onSaveChunkMetrics}
            />
            <div className={styles.momentActions}>
              <button type="button" aria-label={`Edit lesson ${number}`} onClick={() => onEditLesson(lesson)}>
                <Pencil size={16} aria-hidden="true" /> Edit
              </button>
              <button type="button" aria-label={`Discuss lesson ${number}, ${lesson.title}, in chat`} onClick={() => onDiscuss(lesson)}>
                <MessageCircle size={16} aria-hidden="true" /> Discuss
              </button>
            </div>
          </div>
        )}
      </details>
      {lesson.evidenceStatus === 'orphaned' && (
        <p role="alert" className={styles.warning}>
          This lesson references changed or removed source text. Check it before relying on it.
        </p>
      )}
    </li>
  );
});

function Panel({ title, items, edit }: { title: string; items: string[]; edit: ReactNode }) {
  return (
    <section className={styles.panel}>
      <div className={styles.row}><h2>{title}</h2>{edit}</div>
      {items.length > 0
        ? <ul className={styles.list}>{items.map(item => <li key={item}>{item}</li>)}</ul>
        : <p>Nothing added yet.</p>}
    </section>
  );
}

export function MobileReview({
  workspace, tab, onTab, title, description, coverImage, level, outcomes, requirements, seasons, chunkMap, sourceMap,
  blockedReason, fixAction, onEditField, onEditSeason, onEditLesson, onDiscuss, onGoLive, onOpenMcp, onSaveChunkMetrics,
}: MobileReviewProps) {
  const lessonCount = workspace.lessons.length;
  const minutes = totalMinutes(workspace.lessons as { durationSeconds?: number }[]);
  const length = minutes < 60 ? `${minutes}m` : `${Math.floor(minutes / 60)}h ${minutes % 60}m`;
  const blockers = useMemo(() => validateCohortReadiness(workspace, 'private_activation').blockers, [workspace]);
  const problems = blockedReason ? [blockedReason] : blockers;

  return (
    <section className={styles.view} aria-label="Editable cohort preview">
      <div className={styles.headerRow}>
        <h1 className={styles.title}>
          {title}
          <Edit label="cohort title" onClick={() => onEditField('title')} />
        </h1>
        {onOpenMcp && (
          <button
            type="button"
            className={styles.mcpBtn}
            onClick={onOpenMcp}
            title="Edit cohort metrics, descriptions, and settings with your local AI (MCP)"
          >
            <Cpu size={15} aria-hidden="true" /> AI / MCP
          </button>
        )}
      </div>
      <p className={styles.meta}>
        {seasons.length} {seasons.length === 1 ? 'season' : 'seasons'} · {lessonCount} {lessonCount === 1 ? 'moment' : 'moments'}{lessonCount > 0 && ` · about ${length}`}
      </p>

      <nav className={styles.tabs} aria-label="Cohort preview pages">
        {TABS.map(({ id, label }) => (
          <button key={id} type="button" aria-current={tab === id ? 'page' : undefined} onClick={() => onTab(id)}>{label}</button>
        ))}
      </nav>

      {tab === 'path' && seasons.map((season, index) => {
        const shown = season.lessons.slice(0, index === 0 ? PATH_CARDS : PATH_ROWS);
        const seasonId = `season-${season.key}`;
        const more = season.lessons.length - shown.length;
        const art = lessonArt(shown, workspace.intent);
        return (
          <section key={season.key} className={styles.season} aria-labelledby={`path-${seasonId}`}>
            <button type="button" className={styles.seasonLink} onClick={() => showInMoments(seasonId)}>
              <h2 id={`path-${seasonId}`}>Season {index + 1} · {season.title}</h2>
              <ChevronRight size={22} aria-hidden="true" />
            </button>
            <ul className={index === 0 ? styles.cards : styles.rows} data-scroll-x={index === 0 ? '' : undefined}>
              {shown.map((lesson, i) => (
                <li key={lesson.id}>
                  <button type="button" className={styles.lesson} onClick={() => showInMoments(lessonElementId(lesson.id))}>
                    <span className={styles.art}>
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={art[i]} alt="" loading="lazy" />
                    </span>
                    <strong>{lesson.title}</strong>
                    <Minutes lesson={lesson} />
                  </button>
                  {index > 0 && <Edit label={lesson.title} onClick={() => onEditLesson(lesson)} />}
                </li>
              ))}
            </ul>
            {more > 0 && (
              <button type="button" className={styles.more} onClick={() => showInMoments(seasonId)}>
                See all {season.lessons.length} moments
              </button>
            )}
          </section>
        );
      })}

      {tab === 'overview' && (
        <>
          <figure className={styles.cover}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={coverImage} alt="" />
            <button type="button" onClick={() => onEditField('cover')}>
              <ImageIcon size={17} aria-hidden="true" /> Change cover
            </button>
          </figure>
          <section className={styles.panel}>
            <div className={styles.row}>
              <h2>About</h2>
              <Edit label="cohort description" onClick={() => onEditField('description')} />
            </div>
            <p>{description}</p>
            {(workspace.presentation?.categories ?? []).length > 0 && (
              <ul className={styles.tags}>
                {(workspace.presentation?.categories ?? []).map(category => <li key={category}>{category}</li>)}
              </ul>
            )}
            <PacingChips seasons={seasons.length} moments={lessonCount} dailyMinutes={workspace.dailyMinutes} />
            {level}
          </section>
          <Panel title="What you’ll learn" items={outcomes} edit={<Edit label="learning outcomes" onClick={() => onEditField('outcomes')} />} />
          <Panel title="Before you begin" items={requirements} edit={<Edit label="requirements" onClick={() => onEditField('requirements')} />} />
        </>
      )}

      {tab === 'lessons' && seasons.map((season, index) => (
        <section key={season.key} className={styles.season}>
          <div className={styles.row} id={`season-${season.key}`} tabIndex={-1}>
            <h2>Season {index + 1} · {season.title}</h2>
            <Edit label={`season ${index + 1} title`} onClick={() => onEditSeason(season.key, season.title)} />
          </div>
          <ol className={styles.moments}>
            {season.lessons.map((lesson, i) => (
              <Moment
                key={lesson.id}
                lesson={lesson}
                number={season.offset + i + 1}
                chunkMap={chunkMap}
                sourceMap={sourceMap}
                chunkMetrics={workspace.chunkMetrics}
                onSaveChunkMetrics={onSaveChunkMetrics}
                onEditLesson={onEditLesson}
                onDiscuss={onDiscuss}
              />
            ))}
          </ol>
        </section>
      ))}

      <div className={styles.check} data-blocked={problems.length > 0 || undefined} role={problems.length > 0 ? 'alert' : undefined}>
        <span aria-hidden="true">{problems.length > 0 ? <AlertCircle size={22} /> : <Check size={20} strokeWidth={2.6} />}</span>
        <div>
          <strong>{problems.length > 0 ? 'Not ready to go live yet' : 'Everything checks out'}</strong>
          {problems.length > 0 ? problems.map(problem => <p key={problem}>{problem}</p>) : <p>Your cohort is ready to go.</p>}
          {fixAction && <button type="button" onClick={fixAction.run}>{fixAction.label}</button>}
        </div>
      </div>

      <div data-dock="">
        <button type="button" disabled={problems.length > 0} onClick={onGoLive}>Go live</button>
      </div>
    </section>
  );
}
