/** @vitest-environment jsdom */
import React from 'react';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import TimerSettingsPanel, { type TimerSettingsPanelProps } from '../room/components/TimerSettingsPanel';
import { DEFAULT_POMODORO_SETTINGS } from '../utils/pomodoroReducer';

function setup(props: Partial<TimerSettingsPanelProps> = {}) {
  const all = {
    phase: 'focus' as const,
    settings: DEFAULT_POMODORO_SETTINGS,
    status: 'idle' as const,
    onSelectPhase: vi.fn(),
    onChange: vi.fn(),
    onRestoreDefaults: vi.fn(),
    ...props,
  };
  render(<TimerSettingsPanel {...all} />);
  return all;
}

const field = (label: string) => screen.getByLabelText(label) as HTMLInputElement;

describe('TimerSettingsPanel', () => {
  afterEach(cleanup);

  it('shows the current lengths', () => {
    setup();
    expect(field('Focus (min)').value).toBe('25');
    expect(field('Short break (min)').value).toBe('5');
    expect(field('Long break (min)').value).toBe('15');
    expect(field('Long break every (sessions)').value).toBe('4');
    expect(screen.queryByRole('status')).toBeNull();
  });

  it('says when a change takes effect while the timer runs', () => {
    setup({ status: 'running' });
    expect(screen.getByRole('status').textContent).toBe('New lengths apply from the next round.');
  });

  it('saves a typed length on blur', () => {
    const { onChange } = setup();
    fireEvent.change(field('Focus (min)'), { target: { value: '45' } });
    fireEvent.blur(field('Focus (min)'));
    expect(onChange).toHaveBeenCalledWith({ focusMinutes: 45 });
  });

  it.each(['999', '0', '', 'abc'])('keeps the saved length and explains when "%s" is typed', (typed) => {
    const { onChange } = setup();
    fireEvent.change(field('Focus (min)'), { target: { value: typed } });
    fireEvent.blur(field('Focus (min)'));
    expect(onChange).not.toHaveBeenCalled();
    expect(field('Focus (min)').value).toBe('25');
    expect(screen.getByRole('alert').textContent).toMatch(/^Enter a whole number from/);
  });

  it('steps a length up and down', () => {
    const { onChange } = setup();
    fireEvent.click(screen.getByRole('button', { name: 'More: Focus (min)' }));
    expect(onChange).toHaveBeenLastCalledWith({ focusMinutes: 30 });
    fireEvent.click(screen.getByRole('button', { name: 'Less: Short break (min)' }));
    expect(onChange).toHaveBeenLastCalledWith({ shortBreakMinutes: 4 });
  });

  it('sets a rhythm in one tap', () => {
    const { onChange } = setup();
    fireEvent.click(screen.getByRole('button', { name: '50 minutes focus, 10 minutes break' }));
    expect(onChange).toHaveBeenCalledWith({ focusMinutes: 50, shortBreakMinutes: 10 });
  });

  it('switches phase, but not to the one already chosen', () => {
    const { onSelectPhase } = setup();
    fireEvent.click(screen.getByRole('radio', { name: 'Focus' }));
    expect(onSelectPhase).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('radio', { name: 'Long break' }));
    expect(onSelectPhase).toHaveBeenCalledWith('longBreak');
  });

  it('toggles the switches and restores defaults', () => {
    const { onChange, onRestoreDefaults } = setup();
    fireEvent.click(screen.getByLabelText('Start the next round by itself'));
    expect(onChange).toHaveBeenLastCalledWith({ autoStartNext: true });
    fireEvent.click(screen.getByLabelText('Chime when time is up'));
    expect(onChange).toHaveBeenLastCalledWith({ chimeEnabled: false });
    fireEvent.click(screen.getByRole('button', { name: 'Restore defaults' }));
    expect(onRestoreDefaults).toHaveBeenCalledTimes(1);
  });
});
