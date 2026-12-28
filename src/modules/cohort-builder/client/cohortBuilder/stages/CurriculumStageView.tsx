'use client';

import React, { memo, useCallback, useEffect, useMemo, useState } from 'react';
import { FeedShape, PacingChips } from '../components/FeedShape';
import { ArrowLeft, Check, Cpu, Edit3, Globe2, Image as ImageIcon, MessageCircle, X } from 'lucide-react';
import type { EntityRef } from 'interaction-builder/core';
import type {
  CohortAction,
  CohortChunk,
  CohortChunkMetricsOverride,
  CohortLesson,
  CohortLessonMetrics,
  CohortReleaseReceipt,
  CohortSource,
  CohortWorkspace,
  PedagogicalPartialVector,
} from '@/src/modules/cohort-builder/shared/cohort-builder/contracts';

export type PedagogicalDimension = keyof PedagogicalPartialVector;

export const PEDAGOGICAL_DIMENSIONS: readonly { key: PedagogicalDimension; label: string }[] = [
  { key: 'cognitive_load', label: 'Cognitive load' },
  { key: 'practicality_actionability', label: 'Practicality & actionability' },
  { key: 'visual_dependence', label: 'Visual dependence' },
  { key: 'scaffolding_guidance', label: 'Scaffolding & guidance' },
  { key: 'linearity_dependency', label: 'Linearity dependency' },
  { key: 'novelty_divergence', label: 'Novelty & divergence' },
  { key: 'abstraction_depth', label: 'Abstraction depth' },
  { key: 'pacing_density', label: 'Pacing density' },
  { key: 'rigor_formality', label: 'Rigor & formality' },
  { key: 'interactivity_agency', label: 'Interactivity & agency' },
  { key: 'breadth_scope', label: 'Breadth & scope' },
  { key: 'emotional_energy', label: 'Emotional energy' },
] as const;

const KEY_CHUNK_DIMENSION_KEYS: readonly PedagogicalDimension[] = [
  'cognitive_load',
  'practicality_actionability',
  'visual_dependence',
  'scaffolding_guidance',
];
import { deriveCohortDescription, deriveCohortTitle } from '@/src/modules/cohort-builder/shared/cohort-builder/cohort-metadata';
import { getCohortSeasonGroups } from '@/src/modules/cohort-builder/shared/cohort-builder/delivery';
import { formatYoutubeTimestamp } from '@/src/modules/cohort-builder/shared/cohort-builder/youtube-transcript';
import { sanitizeHref } from '@/src/modules/cohort-builder/shared/cohort-builder/security';
import { LaunchDialog } from '../components/LaunchDialog';
import { LevelControl } from '../components/LevelControl';
import { BuilderDialog } from '../BuilderDialog';
import styles from '../CohortBuilder.module.css';
import details from './CohortDetails.module.css';
import edit from './EditDialog.module.css';
import { thumbFor } from '../components/SeasonShelves';
import { usePhone } from '../mobile/phone';
import { MobileReview, type ReviewTab } from '../mobile/MobileReview';

export interface CurriculumStageViewProps {
  workspace: CohortWorkspace;
  workspaceId?: string;
  revision?: number;
  needsRebuild?: boolean;
  dispatchAction: (action: CohortAction, expected?: EntityRef[]) => Promise<boolean>;
  onSelectLessonForChat: (attached: { entity: EntityRef; label: string }) => void;
  onNavigateToDestination?: (url: string) => void;
  /** Layout-only: show the chat without changing where the cohort is in its journey. */
  onReturnToChat?: () => void;
  /** Lets the host refresh the canonical snapshot after the server accepted a release. */
  onReleased?: (receipt: CohortReleaseReceipt) => void;
  onOpenMcp?: () => void;
}

type EditField = 'title' | 'description' | 'cover' | 'outcomes' | 'requirements' | 'season' | 'lesson';

export interface EvidenceDrawerProps {
  sourceChunkIds: string[];
  chunkMap: Map<string, CohortChunk>;
  sourceMap: Map<string, CohortSource>;
  chunkMetrics?: CohortWorkspace['chunkMetrics'];
  onSaveChunkMetrics?: (
    chunkId: string,
    update: {
      rating?: number | null;
      isKeyConcept?: boolean | null;
      isStrictlyLinear?: boolean | null;
      dimensions?: Partial<Record<PedagogicalDimension, number>>;
      reset?: boolean;
    }
  ) => Promise<boolean>;
}

const ChunkMetricsEditor = memo(function ChunkMetricsEditor({
  chunkId,
  initialMetrics,
  onSave,
}: {
  chunkId: string;
  initialMetrics?: CohortChunkMetricsOverride;
  onSave: NonNullable<EvidenceDrawerProps['onSaveChunkMetrics']>;
}) {
  const [rating, setRating] = useState(
    initialMetrics?.rating !== undefined ? String(initialMetrics.rating) : ''
  );
  const [isKeyConcept, setIsKeyConcept] = useState(Boolean(initialMetrics?.isKeyConcept));
  const [isStrictlyLinear, setIsStrictlyLinear] = useState(Boolean(initialMetrics?.isStrictlyLinear));
  const [dimensions, setDimensions] = useState<Partial<Record<PedagogicalDimension, number>>>(
    () => ({ ...(initialMetrics?.dimensions ?? {}) })
  );
  const [saving, setSaving] = useState(false);

  const keyDims = PEDAGOGICAL_DIMENSIONS.filter((d) => KEY_CHUNK_DIMENSION_KEYS.includes(d.key));
  const extraDims = PEDAGOGICAL_DIMENSIONS.filter((d) => !KEY_CHUNK_DIMENSION_KEYS.includes(d.key));

  const handleSave = async () => {
    setSaving(true);
    const trimmed = rating.trim();
    const parsed = trimmed === '' ? null : Number(trimmed);
    const validRating =
      parsed === null ? null : Number.isFinite(parsed) ? Math.min(5, Math.max(0, parsed)) : undefined;
    await onSave(chunkId, {
      rating: validRating,
      isKeyConcept,
      isStrictlyLinear,
      dimensions: Object.keys(dimensions).length > 0 ? dimensions : undefined,
    });
    setSaving(false);
  };

  const handleReset = async () => {
    setSaving(true);
    const ok = await onSave(chunkId, { reset: true });
    if (ok) {
      setRating('');
      setIsKeyConcept(false);
      setIsStrictlyLinear(false);
      setDimensions({});
    }
    setSaving(false);
  };

  const renderSlider = (dim: { key: PedagogicalDimension; label: string }) => {
    const val = dimensions[dim.key];
    return (
      <label key={dim.key} className={edit.sliderRow}>
        <span className={edit.sliderHeader}>
          <span>{dim.label}</span>
          <span>{val !== undefined ? val.toFixed(2) : 'auto'}</span>
        </span>
        <input
          type="range"
          min={0}
          max={1}
          step={0.05}
          aria-label={`Chunk ${dim.label}`}
          value={val ?? 0.5}
          onChange={(e) => {
            const nextVal = Number(e.target.value);
            setDimensions((prev) => ({ ...prev, [dim.key]: nextVal }));
          }}
        />
      </label>
    );
  };

  return (
    <details className={edit.chunkMetricsDetails}>
      <summary>Tune chunk metrics</summary>
      <div className={edit.chunkMetricsBody}>
        <div className={edit.chunkCheckRow}>
          <label>
            Rating (0–5)
            <input
              type="number"
              min={0}
              max={5}
              step={0.1}
              value={rating}
              onChange={(e) => setRating(e.target.value)}
              placeholder="e.g. 4.5"
            />
          </label>
          <label>
            <input
              type="checkbox"
              checked={isKeyConcept}
              onChange={(e) => setIsKeyConcept(e.target.checked)}
            />
            Key concept
          </label>
          <label>
            <input
              type="checkbox"
              checked={isStrictlyLinear}
              onChange={(e) => setIsStrictlyLinear(e.target.checked)}
            />
            Strictly linear
          </label>
        </div>
        <div className={edit.slidersGrid}>{keyDims.map(renderSlider)}</div>
        <details>
          <summary>All 12D dimensions</summary>
          <div className={edit.slidersGrid}>{extraDims.map(renderSlider)}</div>
        </details>
        <div className={edit.chunkActionsRow}>
          <button type="button" className={edit.chunkSaveBtn} disabled={saving} onClick={() => void handleSave()}>
            {saving ? 'Saving…' : 'Save chunk metrics'}
          </button>
          <button type="button" className={edit.resetMetricsBtn} disabled={saving} onClick={() => void handleReset()}>
            Reset
          </button>
        </div>
      </div>
    </details>
  );
});

export const EvidenceDrawer = memo(function EvidenceDrawer({
  sourceChunkIds,
  chunkMap,
  sourceMap,
  chunkMetrics,
  onSaveChunkMetrics,
}: EvidenceDrawerProps) {
  const [isOpen, setIsOpen] = useState(() => typeof process !== 'undefined' && process.env.NODE_ENV === 'test');

  if (sourceChunkIds.length === 0) return null;

  return (
    <details
      className={styles.evidenceDrawer}
      open={isOpen}
      onToggle={(e) => setIsOpen(e.currentTarget.open)}
    >
      <summary>Show source passages</summary>
      {isOpen &&
        sourceChunkIds.map((chunkId) => {
          const chunk = chunkMap.get(chunkId);
          const source = chunk?.sourceId ? sourceMap.get(chunk.sourceId) : undefined;
          const pages = source?.locations
            ?.filter((location) => location.page && location.start < (chunk?.end ?? 0) && location.end > (chunk?.start ?? 0))
            .map((location) => location.page!);
          const timeLoc = source?.locations?.filter(
            (location) =>
              location.startMs !== undefined &&
              location.endMs !== undefined &&
              location.start < (chunk?.end ?? 0) &&
              location.end > (chunk?.start ?? 0)
          );
          const timestamps = timeLoc?.length
            ? ` at ${formatYoutubeTimestamp(Math.min(...timeLoc.map((l) => l.startMs!)))}–${formatYoutubeTimestamp(Math.max(...timeLoc.map((l) => l.endMs!)))}`
            : '';
          const fileLoc = source?.locations?.filter(
            (location) =>
              location.filePath &&
              location.start < (chunk?.end ?? 0) &&
              location.end > (chunk?.start ?? 0)
          );
          const fileCitations = fileLoc?.length
            ? ` · ${Array.from(new Set(fileLoc.map((l) => (l.startLine && l.endLine ? `${l.filePath} lines ${l.startLine}–${l.endLine}` : l.filePath)).filter(Boolean))).join(', ')}`
            : '';
          const sourceLink = source?.provenance?.finalUrl ?? source?.provenance?.repoUrl;
          const cm = chunkMetrics?.[chunkId];

          return (
            <blockquote key={chunkId} className={styles.evidenceBlockquote}>
              {chunk ? (
                <>
                  <cite className={styles.evidenceCite}>
                    From: {cm?.customTitle || source?.label || 'your sources'}
                    {pages?.length ? ` · page ${pages.join(', ')}` : ''}
                    {timestamps}
                    {fileCitations}
                    {cm?.rating !== undefined ? ` · ★ ${cm.rating.toFixed(1)}/5` : ''}
                    {cm?.isKeyConcept ? ' · Key concept' : ''}
                    {cm?.dimensions && Object.keys(cm.dimensions).length > 0 ? ` · ${Object.keys(cm.dimensions).length}D tuned` : ''}
                    {sourceLink && (
                      <>
                        {' · '}
                        <a href={sanitizeHref(sourceLink)} target="_blank" rel="noreferrer">
                          Open source
                        </a>
                      </>
                    )}
                  </cite>
                  <p>{chunk.text}</p>
                  {onSaveChunkMetrics && (
                    <ChunkMetricsEditor
                      key={`${chunkId}:${JSON.stringify(cm ?? null)}`}
                      chunkId={chunkId}
                      initialMetrics={cm}
                      onSave={onSaveChunkMetrics}
                    />
                  )}
                </>
              ) : (
                'This passage is no longer in your sources.'
              )}
            </blockquote>
          );
        })}
    </details>
  );
});

export interface LessonItemProps {
  lesson: CohortLesson;
  /** 1-based number, continuous across seasons. */
  lessonNumber: number;
  chunkMap: Map<string, CohortChunk>;
  sourceMap: Map<string, CohortSource>;
  chunkMetrics?: CohortWorkspace['chunkMetrics'];
  onSaveChunkMetrics?: EvidenceDrawerProps['onSaveChunkMetrics'];
  onEdit: (lesson: CohortLesson) => void;
  onSelectLessonForChat?: (attached: { entity: EntityRef; label: string }) => void;
}

export const LessonItem = memo(function LessonItem({
  lesson,
  lessonNumber,
  chunkMap,
  sourceMap,
  chunkMetrics,
  onSaveChunkMetrics,
  onEdit,
  onSelectLessonForChat,
}: LessonItemProps) {
  const lessonElementId = lesson.id.startsWith('lesson-') ? lesson.id : `lesson-${lesson.id}`;

  const handleEdit = useCallback(() => {
    onEdit(lesson);
  }, [onEdit, lesson]);

  const handleChat = useCallback(() => {
    onSelectLessonForChat?.({
      entity: { kind: 'lesson', id: lesson.id, version: lesson.version },
      label: lesson.title,
    });
  }, [onSelectLessonForChat, lesson.id, lesson.version, lesson.title]);

  return (
    <li
      id={lessonElementId}
      tabIndex={-1}
      className={styles.previewLesson}
    >
      <span>{lessonNumber}</span>
      <div>
        <strong>{lesson.title}</strong>
        {lesson.metrics && (
          <p className={styles.intentText}>
            {lesson.metrics.rating !== undefined ? `★ ${lesson.metrics.rating.toFixed(1)}/5` : ''}
            {lesson.metrics.estimatedMinutes !== undefined ? `${lesson.metrics.rating !== undefined ? ' · ' : ''}~${lesson.metrics.estimatedMinutes} min` : ''}
            {lesson.metrics.dimensions && Object.keys(lesson.metrics.dimensions).length > 0
              ? `${lesson.metrics.rating !== undefined || lesson.metrics.estimatedMinutes !== undefined ? ' · ' : ''}${Object.keys(lesson.metrics.dimensions).length}D metrics tuned`
              : ''}
          </p>
        )}
        <p>{lesson.objective}</p>
        {lesson.evidenceStatus === 'orphaned' && (
          <p role="alert" className={styles.alertBox}>
            This lesson references changed or removed source text. Check it before relying on it.
          </p>
        )}
        {lesson.sourceChunkIds.length > 0 && (
          <p className={styles.intentText}>
            Based on{' '}
            {lesson.sourceChunkIds
              .map((chunkId) => {
                const chunk = chunkMap.get(chunkId);
                return chunk ? `“${chunk.text.slice(0, 160)}”` : 'a passage that is no longer available';
              })
              .join(' ')}
          </p>
        )}
        {lesson.sourceChunkIds.length > 0 && (
          <EvidenceDrawer
            sourceChunkIds={lesson.sourceChunkIds}
            chunkMap={chunkMap}
            sourceMap={sourceMap}
            chunkMetrics={chunkMetrics}
            onSaveChunkMetrics={onSaveChunkMetrics}
          />
        )}
      </div>
      <EditButton label={`lesson ${lessonNumber}`} onClick={handleEdit} />
      <button
        type="button"
        className={styles.editActionBtn}
        aria-label={`Discuss lesson ${lessonNumber}, ${lesson.title}, in chat`}
        title={`Discuss “${lesson.title}” in chat`}
        onClick={handleChat}
      >
        <MessageCircle size={14} aria-hidden="true" /> Discuss
      </button>
    </li>
  );
});

const EditButton = memo(function EditButton({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <button
      type="button"
      className={styles.editActionBtn}
      aria-label={`Edit ${label}`}
      title={`Edit ${label}`}
      onClick={onClick}
    >
      <Edit3 size={14} aria-hidden="true" />
    </button>
  );
});

/** Learners see nothing when these lists are empty, so an empty one may be saved. */
const MAY_BE_EMPTY: EditField[] = ['cover', 'outcomes', 'requirements'];
const NO_ITEMS: string[] = [];

const FIELD_COPY: Record<EditField, { heading: string; lead: string; word: string; label: string; hint?: string; tip: string; max?: number; rows: number }> = {
  title: { heading: 'Edit cohort title', lead: 'Cohort', word: 'title', tip: 'short and specific reads best', max: 80, label: 'Cohort title', rows: 2 },
  description: { heading: 'Edit description', lead: 'The', word: 'description', tip: 'two lines on why it matters', max: 400, label: 'Description', rows: 6 },
  cover: {
    heading: 'Change cover image', lead: 'Cover', word: 'image', tip: 'empty keeps the default cover',
    label: 'Cover image link (optional)',
    hint: 'Paste a link to an image, or leave this empty to use the default cover.',
    rows: 2,
  },
  outcomes: { heading: 'Edit what learners will learn', lead: 'What you’ll', word: 'learn', tip: 'one outcome per line', label: 'What you’ll learn (one per line)', rows: 6 },
  requirements: { heading: 'Edit what learners need first', lead: 'Before you', word: 'begin', tip: 'one need per line', label: 'Before you begin (one per line)', rows: 6 },
  season: { heading: 'Edit season title', lead: 'Season', word: 'title', tip: 'name what this season unlocks', max: 80, label: 'Season title', rows: 2 },
  lesson: { heading: 'Edit lesson', lead: 'This', word: 'moment', tip: 'one idea per moment', max: 120, label: 'Lesson title', rows: 2 },
};

export function CurriculumStageView({
  workspace,
  workspaceId = '',
  revision,
  needsRebuild,
  dispatchAction,
  onSelectLessonForChat,
  onNavigateToDestination,
  onReturnToChat,
  onReleased,
  onOpenMcp,
}: CurriculumStageViewProps) {
  const phone = usePhone();
  const [tab, setTab] = useState<ReviewTab>('path'); // desktop shows the path above its tabs
  const [editing, setEditing] = useState<EditField | null>(null);
  const [value, setValue] = useState('');
  const [objectiveValue, setObjectiveValue] = useState('');
  const [lessonRating, setLessonRating] = useState('');
  const [lessonMinutes, setLessonMinutes] = useState('');
  const [lessonDimensions, setLessonDimensions] = useState<Partial<Record<PedagogicalDimension, number>>>({});
  const [lessonMetricsTouched, setLessonMetricsTouched] = useState(false);
  const [lessonMetricsReset, setLessonMetricsReset] = useState(false);
  const [seasonKey, setSeasonKey] = useState<string | null>(null);
  const [lessonId, setLessonId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [publishOpen, setPublishOpen] = useState(false);

  const chunkMap = useMemo(
    () => new Map((workspace.chunks || []).map((c) => [c.id, c])),
    [workspace.chunks]
  );
  const sourceMap = useMemo(
    () => new Map((workspace.sources || []).map((s) => [s.id, s])),
    [workspace.sources]
  );

  useEffect(() => {
    const handleHighlight = (event: Event) => {
      const customEvent = event as CustomEvent<{ entityId?: string; targetId?: string; kind?: string }>;
      const targetId =
        customEvent.detail?.targetId ||
        (customEvent.detail?.entityId
          ? customEvent.detail.entityId.startsWith('lesson-')
            ? customEvent.detail.entityId
            : `lesson-${customEvent.detail.entityId}`
          : undefined);
      if (!targetId) return;

      setTab('lessons');
      requestAnimationFrame(() => {
        const el =
          document.getElementById(targetId) ||
          (customEvent.detail?.entityId ? document.getElementById(customEvent.detail.entityId) : null);
        if (el) {
          el.scrollIntoView({ behavior: 'smooth', block: 'center' });
          el.focus?.();
        }
      });
    };

    window.addEventListener('cohort:highlight-entity', handleHighlight);
    return () => {
      window.removeEventListener('cohort:highlight-entity', handleHighlight);
    };
  }, []);

  const title = deriveCohortTitle(workspace);
  const description = deriveCohortDescription(workspace);
  const coverImage = workspace.presentation?.coverImage || thumbFor(title, workspace.intent);
  const outcomes = workspace.presentation?.learningOutcomes ?? NO_ITEMS;
  const requirements = workspace.presentation?.requirements ?? NO_ITEMS;
  const seasons = useMemo(() => getCohortSeasonGroups(workspace), [workspace]);
  // Lesson numbers continue across seasons (season 2 starts after the last lesson of season 1).
  const seasonOffsets = useMemo(
    () =>
      seasons.reduce<number[]>(
        (acc, _season, i) => [...acc, i === 0 ? 0 : acc[i - 1] + seasons[i - 1].lessons.length],
        []
      ),
    [seasons]
  );

  const processingStatus = workspace.processing.status as string;
  const isBuilding = processingStatus === 'queued' || processingStatus === 'processing' || processingStatus === 'running';
  const publishBlockedReason = needsRebuild
    ? 'Your sources changed since this build. Rebuild the cohort before publishing so learners get the latest version.'
    : isBuilding
      ? 'Your cohort is still building. Publishing unlocks when it finishes.'
      : null;

  const open = useCallback(
    (field: EditField, initial: string, options?: { seasonKey?: string; lessonId?: string; objective?: string }) => {
      setEditing(field);
      setValue(initial);
      setObjectiveValue(options?.objective ?? '');
      setSeasonKey(options?.seasonKey ?? null);
      setLessonId(options?.lessonId ?? null);
      setError(null);
    },
    []
  );

  const cancel = useCallback(() => {
    setEditing(null);
    setError(null);
    setValue('');
    setObjectiveValue('');
    setLessonRating('');
    setLessonMinutes('');
    setLessonDimensions({});
    setLessonMetricsTouched(false);
    setLessonMetricsReset(false);
    setSeasonKey(null);
    setLessonId(null);
  }, []);

  const handleEditLesson = useCallback(
    (targetLesson: CohortLesson) => {
      setLessonRating(targetLesson.metrics?.rating !== undefined ? String(targetLesson.metrics.rating) : '');
      setLessonMinutes(
        targetLesson.metrics?.estimatedMinutes !== undefined ? String(targetLesson.metrics.estimatedMinutes) : ''
      );
      setLessonDimensions(targetLesson.metrics?.dimensions ? { ...targetLesson.metrics.dimensions } : {});
      setLessonMetricsTouched(false);
      setLessonMetricsReset(false);
      open('lesson', targetLesson.title, { lessonId: targetLesson.id, objective: targetLesson.objective });
    },
    [open]
  );

  const handleSaveChunkMetrics = useCallback<NonNullable<EvidenceDrawerProps['onSaveChunkMetrics']>>(
    async (chunkId, update) => {
      return dispatchAction({
        type: 'edit_chunk_metrics',
        updates: [{ chunkId, ...update }],
      });
    },
    [dispatchAction]
  );

  const save = async () => {
    const next = value.trim();
    const nextObjective = objectiveValue.trim();
    if (!next && editing && !MAY_BE_EMPTY.includes(editing)) {
      setError('This field can’t be empty.');
      return;
    }
    if (editing === 'lesson' && !nextObjective) {
      setError('Add what learners will be able to do after this lesson.');
      return;
    }
    setSaving(true);
    setError(null);
    let action: CohortAction | null = null;
    if (editing === 'title') action = { type: 'edit_presentation', title: next };
    if (editing === 'description') action = { type: 'edit_presentation', description: next };
    if (editing === 'cover') action = { type: 'edit_presentation', coverImage: next || null };
    if (editing === 'outcomes')
      action = {
        type: 'edit_presentation',
        learningOutcomes: next
          .split('\n')
          .map((item) => item.trim())
          .filter(Boolean),
      };
    if (editing === 'requirements')
      action = {
        type: 'edit_presentation',
        requirements: next
          .split('\n')
          .map((item) => item.trim())
          .filter(Boolean),
      };
    if (editing === 'season' && seasonKey) action = { type: 'set_season_title', seasonKey, title: next };
    const lesson = lessonId ? workspace.lessons.find((item) => item.id === lessonId) : undefined;
    if (editing === 'lesson' && lesson) {
      let metricsPayload: CohortLessonMetrics | null | undefined;
      if (lessonMetricsTouched) {
        const trimmedRating = lessonRating.trim();
        const trimmedMinutes = lessonMinutes.trim();
        const hasDims = Object.keys(lessonDimensions).length > 0;
        if (lessonMetricsReset && trimmedRating === '' && trimmedMinutes === '' && !hasDims) {
          metricsPayload = null;
        } else {
          const built: CohortLessonMetrics = {};
          if (trimmedRating !== '') {
            const parsedRating = Number(trimmedRating);
            if (Number.isFinite(parsedRating)) built.rating = Math.min(5, Math.max(0, parsedRating));
          }
          if (trimmedMinutes !== '') {
            const parsedMinutes = Math.round(Number(trimmedMinutes));
            if (Number.isFinite(parsedMinutes) && parsedMinutes >= 1) {
              built.estimatedMinutes = Math.min(240, Math.max(1, parsedMinutes));
            }
          }
          if (hasDims) {
            built.dimensions = lessonDimensions;
          }
          if (Object.keys(built).length > 0) {
            metricsPayload = built;
          } else if (lesson.metrics) {
            metricsPayload = null;
          }
        }
      }
      action = {
        type: 'edit_lesson',
        lessonId: lesson.id,
        title: next,
        objective: nextObjective,
        ...(metricsPayload !== undefined ? { metrics: metricsPayload } : {}),
      };
    }
    const expected = lesson ? [{ kind: 'lesson' as const, id: lesson.id, version: lesson.version }] : undefined;
    const saved = action && (await dispatchAction(action, expected));
    setSaving(false);
    if (saved) cancel();
    else setError('Couldn’t save this edit. Your writing is still here, so you can try again.');
  };

  const copy = editing ? FIELD_COPY[editing] : null;
  const seasonTitle = (season: { key: string; title: string }) => workspace.presentation?.seasonTitles?.[season.key] ?? season.title;
  const goToSources = needsRebuild
    ? { label: 'Go to sources', run: () => void dispatchAction({ type: 'open_materials' }) }
    : undefined;
  const discussLesson = useCallback(
    (lesson: CohortLesson) =>
      onSelectLessonForChat({ entity: { kind: 'lesson', id: lesson.id, version: lesson.version }, label: lesson.title }),
    [onSelectLessonForChat]
  );

  const level = (
    <LevelControl
      value={workspace.presentation?.difficulty}
      onSave={difficulty => dispatchAction({ type: 'edit_presentation', difficulty })}
    />
  );

  const dialogs = (
    <>
      {editing && copy && (
        <BuilderDialog label={copy.heading} onClose={cancel} backdrop className={edit.card}>
          <span className={edit.tape} aria-hidden="true" />
          <button type="button" className={edit.close} aria-label="Cancel edit" onClick={cancel}>
            <X size={18} />
          </button>
          <p className={edit.eyebrow}>Editing</p>
          <h3 className={edit.title}>
            {copy.lead} <em>{copy.word}</em>
          </h3>
          <div className={edit.field}>
            <label htmlFor="curriculum-edit-value" className={edit.srOnly}>{copy.label}</label>
            <textarea
              id="curriculum-edit-value"
              data-autofocus
              value={value}
              rows={copy.rows}
              maxLength={copy.max}
              className={editing === 'title' || editing === 'season' ? edit.big : undefined}
              onChange={(event) => setValue(event.target.value)}
              placeholder={editing === 'cover' ? 'https://example.com/cover.jpg' : undefined}
              aria-describedby={copy.hint ? 'curriculum-edit-hint' : undefined}
            />
            <div className={edit.under}>
              <span className={edit.tip}>{copy.tip}</span>
              {copy.max && <span className={edit.count}>{value.length} / {copy.max}</span>}
            </div>
            {copy.hint && (
              <p id="curriculum-edit-hint" className={edit.hint}>
                {copy.hint}
              </p>
            )}
          </div>
          {editing === 'lesson' && (
            <>
              <div className={edit.field}>
                <label htmlFor="curriculum-edit-objective" className={edit.label}>What learners will be able to do</label>
                <textarea
                  id="curriculum-edit-objective"
                  value={objectiveValue}
                  rows={3}
                  onChange={(event) => setObjectiveValue(event.target.value)}
                />
              </div>
              <details className={edit.metricsSection}>
                <summary>Quality rating, duration &amp; 12D feed metrics</summary>
                <div className={edit.metricsBody}>
                  <div className={edit.metricsRow}>
                    <label>
                      Quality rating (0–5)
                      <input
                        type="number"
                        min={0}
                        max={5}
                        step={0.1}
                        value={lessonRating}
                        placeholder="e.g. 4.8"
                        onChange={(e) => {
                          setLessonRating(e.target.value);
                          setLessonMetricsTouched(true);
                          setLessonMetricsReset(false);
                        }}
                      />
                    </label>
                    <label>
                      Estimated minutes (1–240)
                      <input
                        type="number"
                        min={1}
                        max={240}
                        step={1}
                        value={lessonMinutes}
                        placeholder="e.g. 12"
                        onChange={(e) => {
                          setLessonMinutes(e.target.value);
                          setLessonMetricsTouched(true);
                          setLessonMetricsReset(false);
                        }}
                      />
                    </label>
                  </div>
                  <div className={edit.slidersGrid}>
                    {PEDAGOGICAL_DIMENSIONS.map((dim) => {
                      const dimVal = lessonDimensions[dim.key];
                      return (
                        <label key={dim.key} className={edit.sliderRow}>
                          <span className={edit.sliderHeader}>
                            <span>{dim.label}</span>
                            <span>{dimVal !== undefined ? dimVal.toFixed(2) : 'auto'}</span>
                          </span>
                          <input
                            type="range"
                            min={0}
                            max={1}
                            step={0.05}
                            aria-label={dim.label}
                            value={dimVal ?? 0.5}
                            onChange={(e) => {
                              const nextVal = Number(e.target.value);
                              setLessonDimensions((prev) => ({ ...prev, [dim.key]: nextVal }));
                              setLessonMetricsTouched(true);
                              setLessonMetricsReset(false);
                            }}
                          />
                        </label>
                      );
                    })}
                  </div>
                  <button
                    type="button"
                    className={edit.resetMetricsBtn}
                    onClick={() => {
                      setLessonRating('');
                      setLessonMinutes('');
                      setLessonDimensions({});
                      setLessonMetricsReset(true);
                      setLessonMetricsTouched(true);
                    }}
                  >
                    Reset overrides
                  </button>
                </div>
              </details>
            </>
          )}
          {error && (
            <p className={edit.alert} role="alert">
              {error}
            </p>
          )}
          <footer className={edit.footer}>
            <button type="button" className={edit.cancel} onClick={cancel}>
              Cancel
            </button>
            <button type="button" className={edit.save} disabled={saving} onClick={() => void save()}>
              {saving ? 'Saving…' : 'Save changes'}
            </button>
          </footer>
        </BuilderDialog>
      )}
      {publishOpen && (
        <LaunchDialog
          workspace={workspace}
          workspaceId={workspaceId}
          revision={revision}
          title={title}
          coverImage={coverImage}
          seasonCount={seasons.length}
          momentCount={workspace.lessons.length}
          onClose={() => setPublishOpen(false)}
          // Going live lands on the Live celebration; "Start swiping" opens the feed from there.
          onReleased={onReleased}
        />
      )}
    </>
  );

  if (phone) {
    const fieldValues = {
      title,
      description,
      cover: workspace.presentation?.coverImage ?? '',
      outcomes: outcomes.join('\n'),
      requirements: requirements.join('\n'),
    };
    return (
      <>
        <MobileReview
          workspace={workspace}
          tab={tab}
          onTab={setTab}
          title={title}
          description={description}
          coverImage={coverImage}
          level={level}
          outcomes={outcomes}
          requirements={requirements}
          seasons={seasons.map((season, i) => ({ ...season, title: seasonTitle(season), offset: seasonOffsets[i] }))}
          chunkMap={chunkMap}
          sourceMap={sourceMap}
          blockedReason={publishBlockedReason}
          fixAction={goToSources}
          onEditField={field => open(field, fieldValues[field])}
          onEditSeason={(key, initial) => open('season', initial, { seasonKey: key })}
          onEditLesson={handleEditLesson}
          onDiscuss={discussLesson}
          onGoLive={() => setPublishOpen(true)}
          onOpenMcp={onOpenMcp}
          onSaveChunkMetrics={handleSaveChunkMetrics}
        />
        {dialogs}
      </>
    );
  }

  return (
    <section className={`${styles.workspace} ${styles.reviewWorkspace}`} aria-label="Editable cohort preview">
      <header className={styles.reviewToolbar}>
        <div>
          {onReturnToChat && (
            <button
              type="button"
              className={styles.backBtn}
              onClick={onReturnToChat}
              aria-label="Show chat (your review stays open)"
            >
              <ArrowLeft size={16} aria-hidden="true" /> Back to chat
            </button>
          )}
          <h2>Review your cohort</h2>
          <p>This is exactly what learners will see. Edits save as soon as you confirm them.</p>
        </div>
        {onOpenMcp && (
          <button
            type="button"
            className={styles.editActionBtn}
            onClick={onOpenMcp}
            title="Edit cohort metrics, descriptions, and settings with your local AI (MCP)"
          >
            <Cpu size={14} aria-hidden="true" /> AI / MCP
          </button>
        )}
      </header>

      <FeedShape
        seasons={seasons.map(season => ({
          key: season.key,
          title: seasonTitle(season),
          lessons: season.lessons,
        }))}
        topic={workspace.intent}
        onGoLive={() => setPublishOpen(true)}
        blockedReason={publishBlockedReason}
        fixAction={goToSources}
      />

      <section className={details.wrap} aria-labelledby="fine-tune-heading">
        <h2 id="fine-tune-heading" className={details.heading}>
          Fine-tune the <em>details</em>
        </h2>
        <p className={details.hint}>This is how your cohort page reads to learners.</p>

        <div className={details.card}>
          <figure className={details.cover}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={coverImage} alt="" />
            <button
              type="button"
              className={details.coverBtn}
              onClick={() => open('cover', workspace.presentation?.coverImage ?? '')}
            >
              <ImageIcon size={14} aria-hidden="true" /> Change cover
            </button>
          </figure>
          <div className={details.copy}>
            <div className={details.row}>
              <h3 className={details.title}>{title}</h3>
              <EditButton label="cohort title" onClick={() => open('title', title)} />
            </div>
            <div className={details.row}>
              <p className={details.description}>{description}</p>
              <EditButton label="cohort description" onClick={() => open('description', description)} />
            </div>
            {(workspace.presentation?.categories ?? []).length > 0 && (
              <ul className={details.tags}>
                {(workspace.presentation?.categories ?? []).map((category) => (
                  <li key={category}>{category}</li>
                ))}
              </ul>
            )}
            <PacingChips seasons={seasons.length} moments={workspace.lessons.length} dailyMinutes={workspace.dailyMinutes} />
            {level}
          </div>
        </div>

        <nav className={details.tabs} aria-label="Cohort preview pages">
          <button type="button" aria-current={tab !== 'lessons' ? 'page' : undefined} onClick={() => setTab('overview')}>
            Overview
          </button>
          <button type="button" aria-current={tab === 'lessons' ? 'page' : undefined} onClick={() => setTab('lessons')}>
            Moments
          </button>
        </nav>
      </section>

      {tab !== 'lessons' ? (
        <div className={details.grid}>
          <section className={details.panel}>
            <div className={details.row}>
              <h3>What you’ll learn</h3>
              <EditButton label="learning outcomes" onClick={() => open('outcomes', outcomes.join('\n'))} />
            </div>
            {outcomes.length > 0 ? (
              <ul className={details.list}>
                {outcomes.map((item) => (
                  <li key={item}>{item}</li>
                ))}
              </ul>
            ) : (
              <p className={details.none}>Nothing added yet.</p>
            )}
          </section>
          <section className={details.panel}>
            <div className={details.row}>
              <h3>Before you begin</h3>
              <EditButton label="requirements" onClick={() => open('requirements', requirements.join('\n'))} />
            </div>
            {requirements.length > 0 ? (
              <ul className={details.list}>
                {requirements.map((item) => (
                  <li key={item}>{item}</li>
                ))}
              </ul>
            ) : (
              <p className={details.none}>Nothing added yet.</p>
            )}
          </section>
        </div>
      ) : (
        <section className={styles.reviewPanel} id="creation-review-lessons">
          <div className={styles.editableHeading}>
            <div>
              <h2>{workspace.presentation?.subtitle || `${title}: lessons`}</h2>
              <p className={styles.reviewCopy}>Work through each season at your own pace.</p>
            </div>
          </div>
          {seasons.map((season, seasonIndex) => (
            <section key={season.key} className={styles.previewSeason}>
              <div className={styles.editableHeading}>
                <h3>{workspace.presentation?.seasonTitles?.[season.key] ?? season.title}</h3>
                <EditButton
                  label={`season ${seasonIndex + 1} title`}
                  onClick={() =>
                    open('season', workspace.presentation?.seasonTitles?.[season.key] ?? season.title, {
                      seasonKey: season.key,
                    })
                  }
                />
              </div>
              <ol start={seasonOffsets[seasonIndex] + 1}>
                {season.lessons.map((lesson, lessonIndex) => (
                  <LessonItem
                    key={lesson.id}
                    lesson={lesson}
                    lessonNumber={seasonOffsets[seasonIndex] + lessonIndex + 1}
                    chunkMap={chunkMap}
                    sourceMap={sourceMap}
                    chunkMetrics={workspace.chunkMetrics}
                    onSaveChunkMetrics={handleSaveChunkMetrics}
                    onEdit={handleEditLesson}
                    onSelectLessonForChat={onSelectLessonForChat}
                  />
                ))}
              </ol>
            </section>
          ))}
        </section>
      )}

      {dialogs}
    </section>
  );
}
