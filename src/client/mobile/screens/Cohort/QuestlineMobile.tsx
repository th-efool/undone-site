'use client';

import { useState } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import clsx from 'clsx';
import { Check, ChevronDown, ExternalLink, Lock, Play } from 'lucide-react';

import {
  LessonStatus,
  LessonType,
  SeasonStatus,
  type Cohort,
  type Lesson,
  type LessonChunk,
  type Season,
} from '@/src/modules/cohort/client/cohort/models';
import { AssignmentsProjectsFeed } from '@/src/modules/cohort/client/cohort/tabs/questline/components/AssignmentsProjectsFeed/AssignmentsProjectsFeed';

import { useCohortMobile } from './cohortMobileContext';
import { plural } from './format';
import styles from './QuestlineMobile.module.css';

const TYPE_LABEL: Record<LessonType, string> = {
  [LessonType.Video]: 'Video',
  [LessonType.Reading]: 'Guide',
  [LessonType.Assignment]: 'Assignment',
  [LessonType.Project]: 'Project',
  [LessonType.Quiz]: 'Quiz',
  [LessonType.Exercise]: 'Exercise',
};

const STATUS_LABEL: Record<SeasonStatus, string> = {
  [SeasonStatus.InProgress]: 'In stream',
  [SeasonStatus.Completed]: 'Completed',
  [SeasonStatus.Paused]: 'Paused',
  [SeasonStatus.Locked]: 'Locked',
};

/** Titles often repeat the badge: "Season 1: What a network is". */
const seasonName = ({ badge, title }: Season) =>
  [badge, title.replace(/^season \d+\s*[:.-]?\s*/i, '')].filter(Boolean).join(' · ');

export function QuestlineMobile({ cohort }: { cohort: Cohort }) {
  const { isEnrolled, progress } = useCohortMobile();
  const { seasons, assignmentFeed } = cohort.questline;
  const [pickedSeason, setPickedSeason] = useState<string>();
  const [statusChanges, setStatusChanges] = useState<Record<string, SeasonStatus>>({});

  const season = seasons.find(({ id }) => id === (pickedSeason ?? progress?.next?.season.id)) ?? seasons[0];
  if (!season || season.lessons.length === 0) {
    return <p className={styles.empty}>The first lessons of this questline are still being prepared.</p>;
  }

  const statuses = season.lessons.map((lesson) => progress?.statusOf(lesson) ?? restingStatus(lesson));
  const doneCount = statuses.filter((status) => status === LessonStatus.Completed).length;
  const isStarted = statuses.some((status) => status === LessonStatus.Completed || status === LessonStatus.InStream);
  const earnedStatus =
    doneCount === season.lessons.length ? SeasonStatus.Completed : isStarted ? SeasonStatus.InProgress : season.status;
  const seasonStatus = statusChanges[season.id] ?? earnedStatus;
  const isSeasonLocked = seasonStatus === SeasonStatus.Locked;
  const setSeasonStatus = (status: SeasonStatus) => setStatusChanges({ ...statusChanges, [season.id]: status });
  const nextSeason = seasons[seasons.indexOf(season) + 1];

  return (
    <div className={styles.questline}>
      <div className={styles.seasonBar}>
        <label className={styles.seasonPicker}>
          <span>{seasonName(season)}</span>
          <ChevronDown size={20} strokeWidth={2} aria-hidden="true" />
          <select aria-label="Choose season" value={season.id} onChange={(event) => setPickedSeason(event.target.value)}>
            {seasons.map((option) => (
              <option key={option.id} value={option.id}>
                {seasonName(option)}
              </option>
            ))}
          </select>
        </label>
        <p>{isEnrolled && progress ? `${doneCount} of ${season.lessons.length} done` : plural(season.lessons.length, 'lesson')}</p>
      </div>

      {isSeasonLocked && (
        <div className={styles.lockedNotice}>
          <p>This season opens after the one before it. You can also start early.</p>
          <button type="button" onClick={() => setSeasonStatus(SeasonStatus.InProgress)}>
            Unlock
          </button>
        </div>
      )}

      <ol className={styles.path}>
        {season.lessons.map((lesson, index) => (
          <LessonStep
            key={lesson.id}
            lesson={lesson}
            cohortId={cohort.id}
            status={isSeasonLocked ? LessonStatus.Locked : statuses[index]}
            isCurrent={!isSeasonLocked && lesson.id === progress?.next?.lesson.id}
            momentsDone={progress?.momentsDone(lesson) ?? 0}
          />
        ))}
      </ol>

      <div className={styles.seasonFoot}>
        <label className={styles.statusPicker}>
          Season status
          <span>
            {STATUS_LABEL[seasonStatus]}
            <ChevronDown size={18} strokeWidth={2} aria-hidden="true" />
          </span>
          <select value={seasonStatus} onChange={(event) => setSeasonStatus(event.target.value as SeasonStatus)}>
            {Object.entries(STATUS_LABEL).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
        </label>
        {nextSeason && (
          <button
            type="button"
            className={styles.nextSeason}
            onClick={() => {
              setPickedSeason(nextSeason.id);
              window.scrollTo({ top: 0 });
            }}
          >
            <small>Next season</small>
            {seasonName(nextSeason)}
          </button>
        )}
      </div>

      {assignmentFeed.length > 0 && <AssignmentsProjectsFeed questline={cohort.questline} />}
    </div>
  );
}

/** Without saved progress nothing is "in stream": the mapper marks the first lesson for everybody. */
function restingStatus(lesson: Lesson): LessonStatus {
  return lesson.status === LessonStatus.InStream ? LessonStatus.Ready : lesson.status;
}

interface LessonStepProps {
  lesson: Lesson;
  cohortId: string;
  status: LessonStatus;
  isCurrent: boolean;
  momentsDone: number;
}

function LessonStep({ lesson, cohortId, status, isCurrent, momentsDone }: LessonStepProps) {
  const [isOpen, setIsOpen] = useState(false);
  const chunks = lesson.chunks ?? [];
  const isLocked = status === LessonStatus.Locked;
  const isInStream = status === LessonStatus.InStream;
  const playHref = `/play?cohort=${cohortId}&lessonId=${lesson.id}`;
  const source = lesson.videoUrl ?? (lesson.sourceUrl?.startsWith('/cohort/') ? undefined : lesson.sourceUrl);
  // YouTube's hqdefault stills carry black bars; mqdefault is the same frame without them.
  const thumbnail = lesson.thumbnail.replace('/hqdefault.jpg', '/mqdefault.jpg');
  const meta = [TYPE_LABEL[lesson.type], lesson.duration === '0m' ? '' : lesson.duration.replace(/^(\d+)m$/, '$1 min')]
    .filter(Boolean)
    .join(' · ');

  return (
    <li className={clsx(styles.step, isCurrent && styles.current)} data-status={status}>
      <span className={styles.node}>
        <span>
          {status === LessonStatus.Completed ? (
            <Check size={14} strokeWidth={2.75} aria-label="Completed" />
          ) : isLocked ? (
            <Lock size={20} strokeWidth={2} aria-label="Locked" />
          ) : isCurrent ? (
            <Play size={12} fill="currentColor" aria-label="Up next" />
          ) : (
            <span className={styles.srOnly}>{isInStream ? 'In stream' : 'Ready'}</span>
          )}
        </span>
      </span>

      <div className={styles.card}>
        <Image src={thumbnail} alt="" width={90} height={66} unoptimized />
        <div className={styles.text}>
          <div className={styles.titleRow}>
            <h2>{isLocked ? lesson.title : <Link href={playHref}>{lesson.title}</Link>}</h2>
            {isInStream && <span className={styles.pill}>In stream</span>}
          </div>
          {chunks.length > 1 || (isLocked && source) ? (
            <button type="button" className={styles.meta} aria-expanded={isOpen} onClick={() => setIsOpen(!isOpen)}>
              {chunks.length > 1 && !isInStream ? `${meta} · ${plural(chunks.length, 'moment')}` : meta}
              <ChevronDown size={18} strokeWidth={2} aria-hidden="true" />
            </button>
          ) : (
            <p className={styles.meta}>{meta}</p>
          )}
          {isInStream && lesson.totalChunks > 1 && (
            <div className={styles.momentProgress}>
              <span>
                <span style={{ width: `${(momentsDone / lesson.totalChunks) * 100}%` }} />
              </span>
              Moment {momentsDone + 1} of {lesson.totalChunks}
            </div>
          )}
        </div>
      </div>

      {isOpen && (
        <div className={styles.moments}>
          {chunks.length > 1 && (
            <ol>
              {chunks.map((chunk, index) => (
                <MomentRow
                  key={chunk.id}
                  chunk={chunk}
                  index={index}
                  isDone={index < momentsDone}
                  href={isLocked ? undefined : `${playHref}&chunk=${chunk.id}`}
                />
              ))}
            </ol>
          )}
          {isLocked && source && (
            <a href={source} target="_blank" rel="noopener noreferrer">
              {lesson.type === LessonType.Video ? 'Watch the source video' : 'Open the source'}
              <ExternalLink size={16} strokeWidth={1.75} aria-hidden="true" />
            </a>
          )}
        </div>
      )}
    </li>
  );
}

function MomentRow({ chunk, index, isDone, href }: { chunk: LessonChunk; index: number; isDone: boolean; href?: string }) {
  const content = (
    <>
      <span>
        <strong>Moment {index + 1}</strong>
        {/^(part|moment) \d+$/i.test(chunk.title) ? '' : ` ${chunk.title}`}
      </span>
      <small>{chunk.timeRangeLabel || chunk.duration}</small>
      {isDone ? (
        <Check size={16} strokeWidth={2.5} aria-label="Completed" />
      ) : (
        href && <Play size={13} fill="currentColor" aria-hidden="true" />
      )}
    </>
  );
  return <li>{href ? <Link href={href}>{content}</Link> : <span>{content}</span>}</li>;
}
