'use client';

import React, { useEffect, useRef, useState } from 'react';
import { sparks } from '@undone/notes-board/feel';
import { squash } from '@/src/client/feel/bursts';
import { Pause, Play, RotateCcw, Settings, SkipForward, Users } from 'lucide-react';
import type { PomodoroPhase } from '../../types';
import type { UsePomodoroReturn } from '../../hooks/usePomodoro';
import type { RoomRoundReturn } from '../../hooks/useRoomRound';
import { formatClock } from '../../utils/formatTime';
import { SETTING_LIMITS } from '../../utils/pomodoroReducer';
import ui from '../../components/ui.module.css';
import { TimerRing } from './TimerRing';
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
const MINUTES = { focus: 'focusMinutes', shortBreak: 'shortBreakMinutes', longBreak: 'longBreakMinutes' } as const;

export interface TimerWidgetProps {
  pomodoro: UsePomodoroReturn;
  round: RoomRoundReturn;
  /** What I am on. */
  task?: string;
  /** Rounds finished today. */
  today: number;
  open: boolean;
  onClose: () => void;
}

/** One clock. It follows the room's round until somebody starts, pauses or skips on their own. */
export function TimerWidget({ pomodoro, round, task, today, open, onClose }: TimerWidgetProps) {
  const { state } = pomodoro;
  const [settingsOpen, setSettingsOpen] = useState(false);
  const seconds = Math.ceil(state.remainingMs / 1000);
  const total = round.following && round.current ? round.current.endsAt - round.current.startedAt : state.phaseDurationMs;
  const left = Math.min(1, Math.max(0, state.remainingMs / Math.max(1, total)));
  const runsIt = round.following && round.canRun;
  const isRunning = state.status === 'running';
  const phase = PHASES.find(({ id }) => id === state.phase)!.label;

  const setting = MINUTES[state.phase];
  const body = useRef<HTMLDivElement>(null);
  const finished = useRef(state.completionSeq);
  // A finished round is worth a few sparks, also when the clock is put away.
  useEffect(() => {
    if (state.completionSeq === finished.current) return;
    finished.current = state.completionSeq;
    const box = body.current?.offsetParent ? body.current : document.querySelector('[data-dock-for="timer"]');
    if (!box || state.lastCompletedPhase !== 'focus') return;
    squash(box);
    const { left: x, top: y, width, height } = box.getBoundingClientRect();
    for (const [across, wait] of [[0.5, 0], [0.2, 140], [0.8, 260]]) setTimeout(() => sparks(x + width * across, y + height * 0.4, ['#ffb877', '#ffe0b8', '#8fd6b0', '#fff']), wait);
  }, [state.completionSeq, state.lastCompletedPhase]);

  const verb = isRunning ? 'Pause' : state.status === 'paused' ? 'Resume' : 'Start';

  return (
    <Widget
      id="timer"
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

          <div ref={body}>
            <TimerRing
              phase={state.phase} status={state.status} left={left} minutes={state.settings[setting]} max={SETTING_LIMITS[setting].max}
              onMinutes={state.status === 'idle' ? (minutes) => pomodoro.updateSettings({ [setting]: minutes }) : undefined}
            >
              {(turned) => (
                <>
                  <span role="timer" aria-live="off">{formatClock(turned === null ? seconds : turned * 60)}</span>
                  <small>{state.status === 'paused' ? 'Paused' : phase}</small>
                </>
              )}
            </TimerRing>
          </div>
          {task && state.phase === 'focus' && <p className={styles.on} title={task}>{task}</p>}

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
