/** @vitest-environment jsdom */
import React from 'react';
import { render, screen, fireEvent, cleanup, act } from '@testing-library/react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { RoomTimer } from '../room/components/RoomTimer';
import { useQuietStage } from '../hooks/useQuietStage';
import { DEFAULT_POMODORO_SETTINGS } from '../utils/pomodoroReducer';
import type { UsePomodoroReturn } from '../hooks/usePomodoro';
import type { PomodoroState } from '../types';

function pomodoro(state: Partial<PomodoroState> = {}): UsePomodoroReturn {
  return {
    state: {
      phase: 'focus',
      status: 'idle',
      settings: DEFAULT_POMODORO_SETTINGS,
      remainingMs: 25 * 60_000,
      completedFocusSessions: 0,
      completionSeq: 0,
      lastCompletedPhase: null,
      ...state,
    } as PomodoroState,
    announcement: '',
    start: vi.fn(),
    pause: vi.fn(),
    resume: vi.fn(),
    reset: vi.fn(),
    skip: vi.fn(),
  } as unknown as UsePomodoroReturn;
}

const view = (value: UsePomodoroReturn, onOpenSettings = vi.fn()) => (
  <RoomTimer pomodoro={value} settingsOpen={false} onOpenSettings={onOpenSettings} />
);

afterEach(cleanup);

describe('RoomTimer', () => {
  it.each([
    ['idle', 'Start timer', 'start'],
    ['running', 'Pause timer', 'pause'],
    ['paused', 'Resume timer', 'resume'],
  ] as const)('has one main button while %s', (status, label, action) => {
    const value = pomodoro({ status });
    render(view(value));
    fireEvent.click(screen.getByRole('button', { name: label }));
    expect(value[action]).toHaveBeenCalledTimes(1);
  });

  it('shows the time and the rounds done, and can reset and skip', () => {
    const value = pomodoro({ status: 'running', remainingMs: 61_500, completedFocusSessions: 2 });
    render(view(value));
    expect(screen.getByRole('timer').textContent).toBe('01:02');
    expect(screen.getByRole('img', { name: '2 of 4 focus rounds done before the long break' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Reset timer' }));
    fireEvent.click(screen.getByRole('button', { name: 'Skip to break' }));
    expect(value.reset).toHaveBeenCalled();
    expect(value.skip).toHaveBeenCalled();
  });

  it('opens the timer settings from the phase name', () => {
    const onOpen = vi.fn();
    render(view(pomodoro(), onOpen));
    const trigger = screen.getByRole('button', { name: 'Focus, change the timer' });
    fireEvent.click(trigger);
    expect(onOpen).toHaveBeenCalledWith(trigger);
  });

  it('marks a finished round and offers the break, but not for a round finished before mounting', () => {
    const { rerender } = render(view(pomodoro({ status: 'running' })));
    const finished = pomodoro({ phase: 'shortBreak', completionSeq: 1, lastCompletedPhase: 'focus', completedFocusSessions: 1 });
    rerender(view(finished));
    expect(screen.getByText('Well done. Time for a break.')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Start break' }));
    expect(finished.start).toHaveBeenCalled();
    cleanup();

    render(view(finished));
    expect(screen.queryByText('Well done. Time for a break.')).toBeNull();
  });
});

describe('useQuietStage', () => {
  function Probe({ active }: { active: boolean }) {
    return <output>{String(useQuietStage(active))}</output>;
  }

  it('goes quiet after a while, wakes on any input, and never while inactive', () => {
    vi.useFakeTimers();
    const wait = () => act(() => void vi.advanceTimersByTime(4000));
    const { rerender } = render(<Probe active={false} />);
    const isQuiet = () => screen.getByRole('status').textContent;
    wait();
    expect(isQuiet()).toBe('false');
    rerender(<Probe active />);
    wait();
    expect(isQuiet()).toBe('true');
    fireEvent.keyDown(window, { key: 'Tab' });
    expect(isQuiet()).toBe('false');
    wait();
    expect(isQuiet()).toBe('true');
    rerender(<Probe active={false} />);
    expect(isQuiet()).toBe('false');
    vi.useRealTimers();
  });
});
