'use client';

import React, { useState } from 'react';
import { Minus, Plus } from 'lucide-react';
import type { PomodoroPhase, PomodoroSettings, PomodoroStatus } from '../../types';
import { SETTING_LIMITS } from '../../utils/pomodoroReducer';
import { PHASES } from './RoomTimer';
import ui from '../../components/ui.module.css';
import styles from './TimerSettingsPanel.module.css';

export interface TimerSettingsPanelProps {
  phase: PomodoroPhase;
  settings: PomodoroSettings;
  status: PomodoroStatus;
  onSelectPhase: (phase: PomodoroPhase) => void;
  onChange: (patch: Partial<PomodoroSettings>) => void;
  onRestoreDefaults: () => void;
}

type NumericSettingKey = keyof typeof SETTING_LIMITS;

const RHYTHMS = [
  { label: '25 / 5', name: '25 minutes focus, 5 minutes break', focusMinutes: 25, shortBreakMinutes: 5 },
  { label: '50 / 10', name: '50 minutes focus, 10 minutes break', focusMinutes: 50, shortBreakMinutes: 10 },
  { label: '90 / 15', name: '90 minutes focus, 15 minutes break', focusMinutes: 90, shortBreakMinutes: 15 },
] as const;

const FIELDS: readonly { key: NumericSettingKey; label: string; name: string; step: number }[] = [
  { key: 'focusMinutes', label: 'Focus', name: 'Focus (min)', step: 5 },
  { key: 'shortBreakMinutes', label: 'Short break', name: 'Short break (min)', step: 1 },
  { key: 'longBreakMinutes', label: 'Long break', name: 'Long break (min)', step: 5 },
  { key: 'longBreakEvery', label: 'Rounds before long break', name: 'Long break every (sessions)', step: 1 },
];

export function TimerSettingsPanel({
  phase,
  settings,
  status,
  onSelectPhase,
  onChange,
  onRestoreDefaults,
}: TimerSettingsPanelProps) {
  return (
    <>
      <section className={ui.section}>
        <div className={ui.segments} role="radiogroup" aria-label="Timer phase">
          {PHASES.map(({ id, label }) => (
            <button
              key={id}
              type="button"
              role="radio"
              aria-checked={phase === id}
              onClick={() => phase !== id && onSelectPhase(id)}
            >
              {label}
            </button>
          ))}
        </div>
        {status !== 'idle' && <p className={ui.note}>Switching starts the clock over.</p>}
      </section>

      <section className={ui.section}>
        <h3 className={ui.heading}>Rhythm</h3>
        <div className={styles.rhythms}>
          {RHYTHMS.map(({ label, name, focusMinutes, shortBreakMinutes }) => (
            <button
              key={label}
              type="button"
              aria-label={name}
              aria-pressed={settings.focusMinutes === focusMinutes && settings.shortBreakMinutes === shortBreakMinutes}
              onClick={() => onChange({ focusMinutes, shortBreakMinutes })}
            >
              {label}
            </button>
          ))}
        </div>
        <div className={ui.rows}>
          {FIELDS.map(({ key, ...field }) => (
            <SettingStepper key={key} {...field} settingKey={key} value={settings[key]} onChange={onChange} />
          ))}
        </div>
        {status !== 'idle' && (
          <p className={ui.note} role="status">
            New lengths apply from the next round.
          </p>
        )}
      </section>

      <div className={ui.rows}>
        <label className={ui.row}>
          <span className={ui.rowMain}>Start the next round by itself</span>
          <input
            type="checkbox"
            className={ui.switch}
            checked={settings.autoStartNext}
            onChange={(e) => onChange({ autoStartNext: e.target.checked })}
          />
        </label>
        <label className={ui.row}>
          <span className={ui.rowMain}>Chime when time is up</span>
          <input
            type="checkbox"
            className={ui.switch}
            checked={settings.chimeEnabled}
            onChange={(e) => onChange({ chimeEnabled: e.target.checked })}
          />
        </label>
      </div>

      <button type="button" className={ui.text} onClick={onRestoreDefaults}>
        Restore defaults
      </button>
    </>
  );
}

interface SettingStepperProps {
  settingKey: NumericSettingKey;
  label: string;
  name: string;
  step: number;
  value: number;
  onChange: (patch: Partial<PomodoroSettings>) => void;
}

function SettingStepper({ settingKey, label, name, step, value, onChange }: SettingStepperProps) {
  const { min, max } = SETTING_LIMITS[settingKey];
  const [draft, setDraft] = useState(String(value));
  const [error, setError] = useState<string | null>(null);

  const [savedValue, setSavedValue] = useState(value);
  if (savedValue !== value) {
    setSavedValue(value);
    setDraft(String(value));
    setError(null);
  }

  const save = (next: number) => {
    const clamped = Math.max(min, Math.min(max, next));
    if (clamped !== value) onChange({ [settingKey]: clamped });
  };

  const commit = () => {
    const typed = Math.round(Number(draft));
    if (draft.trim() !== '' && typed >= min && typed <= max) {
      setError(null);
      save(typed);
      return;
    }
    // Out of range or not a number: keep the saved value and say what would work.
    setError(`Enter a whole number from ${min} to ${max}.`);
    setDraft(String(value));
  };

  return (
    <div className={`${ui.row} ${styles.field}`}>
      <span className={ui.rowMain}>
        {label}
        {error && (
          <span className={`${ui.error} ${styles.fieldError}`} role="alert">
            {error}
          </span>
        )}
      </span>
      <div className={styles.stepper}>
        <button type="button" aria-label={`Less: ${name}`} disabled={value <= min} onClick={() => save((Math.ceil(value / step) - 1) * step)}>
          <Minus size={18} strokeWidth={1.75} aria-hidden="true" />
        </button>
        <input
          type="text"
          inputMode="numeric"
          aria-label={name}
          aria-invalid={Boolean(error)}
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onBlur={commit}
          onKeyDown={(e) => {
            if (e.key === 'Enter') e.currentTarget.blur();
          }}
        />
        <button type="button" aria-label={`More: ${name}`} disabled={value >= max} onClick={() => save((Math.floor(value / step) + 1) * step)}>
          <Plus size={18} strokeWidth={1.75} aria-hidden="true" />
        </button>
      </div>
    </div>
  );
}

export default TimerSettingsPanel;
