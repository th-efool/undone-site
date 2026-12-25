'use client';

import React, { useState } from 'react';
import { useFailureToast } from '@/src/client/hooks/useFailureToast';
import type { UseRoomSprintReturn } from '../../hooks/useRoomSprint';
import { timeText } from '@/src/modules/studyroom/shared/events/times';
import { useNow } from '../../hooks/useNow';
import { formatClock } from '../../utils/formatTime';
import ui from '../../components/ui.module.css';
import styles from './SharedSprintWidget.module.css';

export interface SharedSprintWidgetProps {
  sprintHook: UseRoomSprintReturn;
}

const DURATIONS = [15, 25, 45, 60] as const;

export function SharedSprintWidget({ sprintHook }: SharedSprintWidgetProps) {
  const {
    sprint,
    remainingSeconds,
    isJoined,
    canControl,
    actionError,
    startSprint,
    pauseSprint,
    resumeSprint,
    stopSprint,
    joinSprint,
    leaveSprint,
    startsAt,
  } = sprintHook;
  const now = useNow(15_000);
  const [minutes, setMinutes] = useState<number>(25);
  useFailureToast(actionError, 'Could not confirm the sprint action. Check its current state before retrying.', 'RoomSprint');

  const isPaused = sprint?.status === 'PAUSED';

  if (startsAt && Date.parse(startsAt) > now) return <p className={ui.note}>Starts at {timeText(startsAt)}, for everybody here.</p>;

  if (!sprint || (sprint.status !== 'ACTIVE' && !isPaused)) {
    return (
      <div className={ui.section} data-testid="shared-sprint-widget">
        <p className={ui.note}>One countdown for everyone who joins. Your own timer stays as it is.</p>
        {canControl ? (
          <>
            <div className={ui.segments} role="radiogroup" aria-label="Sprint length in minutes">
              {DURATIONS.map((option) => (
                <button
                  key={option}
                  type="button"
                  role="radio"
                  aria-checked={minutes === option}
                  onClick={() => setMinutes(option)}
                >
                  {option} min
                </button>
              ))}
            </div>
            <button type="button" className={`${ui.primary} ${styles.wide}`} onClick={() => void startSprint(minutes)}>
              Start group sprint
            </button>
          </>
        ) : (
          <p className={ui.note}>No sprint is running. A host can start one.</p>
        )}
      </div>
    );
  }

  const count = sprint.participantCount || 0;
  return (
    <div className={ui.section} data-testid="shared-sprint-widget">
      <div className={styles.live}>
        <span className={styles.clock} role="timer">
          {formatClock(remainingSeconds)}
        </span>
        <p className={ui.note}>
          {isPaused ? 'Paused, ' : ''}
          {count === 1 ? '1 person in' : `${count} people in`}
        </p>
      </div>

      <button
        type="button"
        className={`${isJoined ? ui.secondary : ui.primary} ${styles.wide}`}
        onClick={() => void (isJoined ? leaveSprint() : joinSprint())}
      >
        {isJoined ? 'Leave sprint' : 'Join sprint'}
      </button>

      {canControl && (
        <div className={ui.inline}>
          <button
            type="button"
            className={`${ui.secondary} ${styles.half}`}
            onClick={() => void (isPaused ? resumeSprint() : pauseSprint())}
          >
            {isPaused ? 'Resume for all' : 'Pause for all'}
          </button>
          <button type="button" className={`${ui.danger} ${styles.half}`} onClick={() => void stopSprint()}>
            End sprint
          </button>
        </div>
      )}
    </div>
  );
}

export default SharedSprintWidget;
