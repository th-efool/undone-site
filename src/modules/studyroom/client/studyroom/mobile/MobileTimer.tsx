'use client';

import React from 'react';
import { ChevronDown, FastForward, Pause, Play, RotateCcw } from 'lucide-react';
import type { PomodoroPhase, PomodoroState } from '../types';
import type { UsePomodoroReturn } from '../hooks/usePomodoro';
import { formatClock } from '../utils/formatTime';
import styles from './MobileRoom.module.css';

const PHASES: readonly { id: PomodoroPhase; label: string; minutes: keyof PomodoroState['settings'] }[] = [
  { id: 'focus', label: 'Focus', minutes: 'focusMinutes' },
  { id: 'shortBreak', label: 'Short break', minutes: 'shortBreakMinutes' },
  { id: 'longBreak', label: 'Long break', minutes: 'longBreakMinutes' },
];

/** Rounds finished in the current set. A long break closes the set, so it shows all of them. */
function completedRounds({ phase, completedFocusSessions, settings }: PomodoroState): number {
  return phase === 'longBreak' ? settings.longBreakEvery : completedFocusSessions % settings.longBreakEvery;
}

interface MobileTimerProps {
  pomodoro: UsePomodoroReturn;
  onOpenPhases: (trigger: HTMLElement) => void;
}

export function MobileTimer({ pomodoro, onOpenPhases }: MobileTimerProps) {
  const { state } = pomodoro;
  const rounds = state.settings.longBreakEvery;
  const lit = completedRounds(state) + (state.phase === 'focus' ? 1 : 0);

  const [label, icon, onPress] =
    state.status === 'running'
      ? (['Pause', <Pause key="i" size={20} aria-hidden="true" />, pomodoro.pause] as const)
      : ([
          state.status === 'paused' ? 'Resume' : 'Start',
          <Play key="i" size={20} fill="currentColor" aria-hidden="true" />,
          state.status === 'paused' ? pomodoro.resume : pomodoro.start,
        ] as const);

  return (
    <section className={styles.timer} aria-label="Personal Pomodoro Timer" data-phase={state.phase}>
      <span className={styles.clock} role="timer" aria-live="off">
        {formatClock(Math.ceil(state.remainingMs / 1000))}
      </span>
      <button
        type="button"
        className={styles.phaseBtn}
        aria-haspopup="dialog"
        aria-label={`${PHASES.find((p) => p.id === state.phase)?.label}, change phase`}
        onClick={(e) => onOpenPhases(e.currentTarget)}
      >
        <span>{PHASES.find((p) => p.id === state.phase)?.label}</span>
        <ChevronDown size={16} aria-hidden="true" />
      </button>
      <div
        className={styles.rounds}
        role="img"
        aria-label={`${completedRounds(state)} of ${rounds} focus rounds done before the long break`}
      >
        {Array.from({ length: rounds }, (_, i) => (
          <span key={i} className={i < lit ? styles.roundLit : undefined} />
        ))}
      </div>
      <div className={styles.controls}>
        <button
          type="button"
          className={styles.roundBtn}
          onClick={pomodoro.reset}
          disabled={state.status === 'idle'}
          aria-label="Reset timer"
        >
          <RotateCcw size={20} aria-hidden="true" />
        </button>
        <button type="button" className={styles.primaryBtn} onClick={onPress} aria-label={`${label} timer`}>
          {icon}
          <span>{label}</span>
        </button>
        <button type="button" className={styles.roundBtn} onClick={pomodoro.skip} aria-label="Skip phase">
          <FastForward size={20} aria-hidden="true" />
        </button>
      </div>
      <p className={styles.srOnly} aria-live="polite">
        {pomodoro.announcement}
      </p>
    </section>
  );
}

/** Phase choice, one step away from the clock because it resets a running timer. */
export function PhasePicker({ pomodoro, onDone }: { pomodoro: UsePomodoroReturn; onDone: () => void }) {
  const { state } = pomodoro;
  return (
    <div className={styles.menu} role="radiogroup" aria-label="Timer phase">
      {PHASES.map(({ id, label, minutes }) => (
        <button
          key={id}
          type="button"
          role="radio"
          aria-checked={state.phase === id}
          className={styles.menuRow}
          onClick={() => {
            if (state.phase !== id) pomodoro.selectPhase(id);
            onDone();
          }}
        >
          <span className={styles.radio} aria-hidden="true" />
          <span className={styles.menuLabel}>{label}</span>
          <span className={styles.menuNote}>{state.settings[minutes]} min</span>
        </button>
      ))}
    </div>
  );
}
