'use client';

import React, { useState } from 'react';
import { Pause, Play, RotateCcw, Settings, SkipForward, Users } from 'lucide-react';
import type { PomodoroPhase } from '../../types';
import type { UsePomodoroReturn } from '../../hooks/usePomodoro';
import type { RoomRoundReturn } from '../../hooks/useRoomRound';
import { formatClock } from '../../utils/formatTime';
import ui from '../../components/ui.module.css';
import { TimerSettingsPanel } from './TimerSettingsPanel';
import { Widget } from './Widget';
import frame from './Widget.module.css';
import styles from './TimerWidget.module.css';

export const PHASES: readonly { id: PomodoroPhase; label: string }[] = [
  { id: 'focus', label: 'Focus' },
  { id: 'shortBreak', label: 'Break' },
  { id: 'longBreak', label: 'Long break' },
];
const DAILY_ROUNDS = 8;
const RING = 2 * Math.PI * 70;

export interface TimerWidgetProps {
  pomodoro: UsePomodoroReturn;
  round: RoomRoundReturn;
  /** Rounds finished today. */
  today: number;
  open: boolean;
  onClose: () => void;
}

/** One clock. It follows the room's round until somebody starts, pauses or skips on their own. */
export function TimerWidget({ pomodoro, round, today, open, onClose }: TimerWidgetProps) {
  const { state } = pomodoro;
  const [settingsOpen, setSettingsOpen] = useState(false);
  const seconds = Math.ceil(state.remainingMs / 1000);
  const total = round.following && round.current ? round.current.endsAt - round.current.startedAt : state.phaseDurationMs;
  const left = Math.min(1, Math.max(0, state.remainingMs / Math.max(1, total)));
  const runsIt = round.following && round.canRun;
  const isRunning = state.status === 'running';
  const phase = PHASES.find(({ id }) => id === state.phase)!.label;

  const verb = isRunning ? 'Pause' : state.status === 'paused' ? 'Resume' : 'Start';

  return (
    <Widget
      title="Pomodoro"
      open={open}
      onClose={onClose}
      action={
        <button type="button" className={frame.icon} aria-label="Timer settings" aria-pressed={settingsOpen} onClick={() => setSettingsOpen(!settingsOpen)}>
          <Settings size={16} strokeWidth={1.8} aria-hidden="true" />
        </button>
      }
    >
      {settingsOpen ? (
        <TimerSettingsPanel settings={state.settings} status={state.status} onChange={pomodoro.updateSettings} onRestoreDefaults={pomodoro.restoreDefaults} />
      ) : (
        <>
          <div className={styles.phases} role="radiogroup" aria-label="Timer phase">
            {PHASES.map(({ id, label }) => (
              <button key={id} type="button" role="radio" aria-checked={state.phase === id} onClick={() => state.phase !== id && round.selectPhase(id)}>
                {label}
              </button>
            ))}
          </div>

          <div className={styles.ring} data-phase={state.phase} data-status={state.status}>
            <svg viewBox="0 0 156 156" aria-hidden="true">
              <circle cx="78" cy="78" r="70" />
              <circle cx="78" cy="78" r="70" strokeDasharray={RING} strokeDashoffset={RING * (1 - left)} />
            </svg>
            <span role="timer" aria-live="off">{formatClock(seconds)}</span>
            <small>{state.status === 'paused' ? 'Paused' : phase}</small>
          </div>

          <div className={styles.controls}>
            <button type="button" className={styles.main} onClick={round.toggle} aria-label={`${verb} timer`}>
              {isRunning ? <Pause size={16} fill="currentColor" strokeWidth={0} aria-hidden="true" /> : <Play size={16} fill="currentColor" strokeWidth={0} aria-hidden="true" />}
              {runsIt ? `${verb} for everyone` : verb}
            </button>
            {!runsIt && (
              <button type="button" className={styles.minor} onClick={round.skip} aria-label={state.phase === 'focus' ? 'Skip to break' : 'Skip to focus'} title="Skip">
                <SkipForward size={17} strokeWidth={1.8} aria-hidden="true" />
              </button>
            )}
            <button
              type="button" className={styles.minor} onClick={round.reset} disabled={state.status === 'idle'}
              aria-label={runsIt ? 'End the round for everyone' : 'Reset timer'} title={runsIt ? 'End it for everyone' : 'Reset'}
            >
              <RotateCcw size={17} strokeWidth={1.8} aria-hidden="true" />
            </button>
          </div>

          {round.current && round.following && !runsIt && (
            <p className={styles.with}><Users size={14} aria-hidden="true" />In step with the room</p>
          )}
          {round.current && !round.following && (
            <button type="button" className={styles.join} onClick={round.join}>
              <Users size={15} aria-hidden="true" />
              Back to the room’s round
              <b>{formatClock(Math.max(0, Math.ceil((round.current.endsAt - round.now) / 1000)))}</b>
            </button>
          )}
          {!round.current && round.canRun && state.status === 'idle' && state.phase === 'focus' && (
            <label className={styles.forAll}>
              <span>Start it for everyone</span>
              <input type="checkbox" className={ui.switch} checked={round.forAll} onChange={(e) => round.setForAll(e.target.checked)} />
            </label>
          )}

          <div className={styles.today}>
            <span>{today === 1 ? '1 round today' : `${today} rounds today`}</span>
            <span>{today}/{DAILY_ROUNDS}</span>
            <progress max={DAILY_ROUNDS} value={Math.min(DAILY_ROUNDS, today)} aria-label="Rounds today" />
          </div>
        </>
      )}
      <p className={ui.srOnly} aria-live="polite">{pomodoro.announcement}</p>
    </Widget>
  );
}
