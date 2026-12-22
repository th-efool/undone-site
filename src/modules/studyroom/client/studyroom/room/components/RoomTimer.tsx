'use client';

import React, { useState, type ReactNode } from 'react';
import { ChevronDown, Pause, Play, RotateCcw, SkipForward } from 'lucide-react';
import type { PomodoroPhase, PomodoroState } from '../../types';
import type { UsePomodoroReturn } from '../../hooks/usePomodoro';
import { formatClock } from '../../utils/formatTime';
import ui from '../../components/ui.module.css';
import styles from './RoomTimer.module.css';

export const PHASES: readonly {
  id: PomodoroPhase;
  label: string;
  minutes: 'focusMinutes' | 'shortBreakMinutes' | 'longBreakMinutes';
}[] = [
  { id: 'focus', label: 'Focus', minutes: 'focusMinutes' },
  { id: 'shortBreak', label: 'Short break', minutes: 'shortBreakMinutes' },
  { id: 'longBreak', label: 'Long break', minutes: 'longBreakMinutes' },
];

/** Rounds finished in the current set. A long break closes the set, so it shows all of them. */
function completedRounds({ phase, completedFocusSessions, settings }: PomodoroState): number {
  return phase === 'longBreak' ? settings.longBreakEvery : completedFocusSessions % settings.longBreakEvery;
}

export interface RoomTimerProps {
  pomodoro: UsePomodoroReturn;
  settingsOpen: boolean;
  onOpenSettings: (trigger: HTMLElement) => void;
  /** Sits right under the clock: what this time is for. */
  children?: ReactNode;
}

export function RoomTimer({ pomodoro, settingsOpen, onOpenSettings, children }: RoomTimerProps) {
  const { state } = pomodoro;
  const [seenCompletion, setSeenCompletion] = useState(state.completionSeq);
  const rounds = state.settings.longBreakEvery;
  const done = completedRounds(state);
  const isBreak = state.phase !== 'focus';
  const phaseLabel = PHASES.find((p) => p.id === state.phase)!.label;

  // A phase ran out and the next one is waiting to be started.
  const hasFinished =
    state.status === 'idle' &&
    state.completionSeq !== seenCompletion &&
    isBreak === (state.lastCompletedPhase === 'focus');

  const acknowledge = (action: () => void) => () => {
    setSeenCompletion(state.completionSeq);
    action();
  };

  const [verb, onPress] =
    state.status === 'running'
      ? (['Pause', pomodoro.pause] as const)
      : state.status === 'paused'
      ? (['Resume', pomodoro.resume] as const)
      : (['Start', acknowledge(pomodoro.start)] as const);

  return (
    <section className={styles.timer} aria-label="Your timer" data-phase={state.phase} data-status={state.status}>
      {hasFinished ? (
        <p className={styles.finished}>{isBreak ? 'Well done. Time for a break.' : 'Break over. Ready when you are.'}</p>
      ) : (
        <button
          type="button"
          className={styles.phase}
          aria-expanded={settingsOpen}
          aria-label={`${phaseLabel}, change the timer`}
          onClick={(e) => onOpenSettings(e.currentTarget)}
        >
          <span>{state.status === 'paused' ? 'Paused' : phaseLabel}</span>
          <ChevronDown size={18} strokeWidth={1.75} aria-hidden="true" />
        </button>
      )}

      <span className={styles.clock} role="timer" aria-live="off">
        {formatClock(Math.ceil(state.remainingMs / 1000))}
      </span>

      <div className={styles.rounds} role="img" aria-label={`${done} of ${rounds} focus rounds done before the long break`}>
        {Array.from({ length: rounds }, (_, i) => (
          <span key={i} data-state={i < done ? 'done' : i === done && !isBreak ? 'current' : undefined} />
        ))}
      </div>

      {children}

      <div className={styles.controls}>
        <button
          type="button"
          className={styles.minor}
          onClick={pomodoro.reset}
          disabled={state.status === 'idle'}
          aria-label="Reset timer"
          title="Reset"
        >
          <RotateCcw size={22} strokeWidth={1.6} aria-hidden="true" />
        </button>
        <button
          type="button"
          className={`${styles.main} ${hasFinished ? styles.wide : ''}`}
          onClick={onPress}
          aria-label={hasFinished ? undefined : `${verb} timer`}
        >
          {hasFinished ? (
            isBreak ? 'Start break' : 'Start focus'
          ) : state.status === 'running' ? (
            <Pause size={28} fill="currentColor" strokeWidth={0} aria-hidden="true" />
          ) : (
            <Play size={28} fill="currentColor" strokeWidth={0} aria-hidden="true" className={styles.playIcon} />
          )}
        </button>
        <button
          type="button"
          className={styles.minor}
          onClick={acknowledge(pomodoro.skip)}
          aria-label={isBreak ? 'Skip to focus' : 'Skip to break'}
          title={isBreak ? 'Skip to focus' : 'Skip to break'}
        >
          <SkipForward size={22} strokeWidth={1.6} aria-hidden="true" />
        </button>
      </div>

      <p className={ui.srOnly} aria-live="polite">
        {pomodoro.announcement}
      </p>
    </section>
  );
}

export default RoomTimer;
