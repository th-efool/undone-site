/** @vitest-environment jsdom */
import React from 'react';
import { render, screen, fireEvent, cleanup, act, within } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { tasksStorageAdapter } from '@/src/client/repositories/tasksStorageAdapter';
import SessionPanel from '../room/components/SessionPanel';
import { useSessionGoal } from '../hooks/useSessionGoal';
import { usePersonalTasks } from '../hooks/usePersonalTasks';
import type { PersonalTask } from '../types';

function Panel({ initialTasks }: { initialTasks?: PersonalTask[] }) {
  return <SessionPanel goal={useSessionGoal()} tasks={usePersonalTasks(initialTasks)} />;
}

const task = (id: string, text: string): PersonalTask => ({ id, text, done: false, createdAt: 0 });
const press = (name: string | RegExp) => fireEvent.click(screen.getByRole('button', { name }));
const type = (label: string, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });
const sessionTasks = () => within(screen.getByRole('list', { name: 'Session tasks' })).getAllByRole('listitem');

describe('SessionPanel', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'], now: new Date(2026, 9, 20, 10) });
    tasksStorageAdapter.resetToDefault();
  });

  afterEach(() => {
    cleanup();
    vi.useRealTimers();
  });

  it('says who can see the goal, and shares it only when asked', () => {
    render(<Panel />);
    type('Goal', 'Write 500 words');
    fireEvent.blur(screen.getByLabelText('Goal'));
    expect(screen.getByText('Only you can see it.')).toBeTruthy();
    fireEvent.click(screen.getByLabelText(/Show to the room/));
    expect(screen.getByText('Everyone here sees it next to your name.')).toBeTruthy();
  });

  it('adds a trimmed task and refuses an empty one', () => {
    render(<Panel />);
    press('Add task');
    expect(screen.getByRole('alert').textContent).toBe('Write something first.');

    type('New task', '   Review PR feedback   ');
    press('Add task');
    expect(screen.getByRole('checkbox', { name: 'Review PR feedback' })).toBeTruthy();
    expect((screen.getByLabelText('New task') as HTMLInputElement).value).toBe('');
    expect(screen.getByText('0 of 1 done')).toBeTruthy();
  });

  it('finishes tasks and clears the finished ones', () => {
    render(<Panel initialTasks={[task('1', 'One'), task('2', 'Two')]} />);
    expect(screen.queryByRole('button', { name: 'Clear finished tasks' })).toBeNull();
    fireEvent.click(screen.getByRole('checkbox', { name: 'One' }));
    expect(screen.getByText('1 of 2 done')).toBeTruthy();
    press('Clear finished tasks');
    expect(screen.queryByRole('checkbox', { name: 'One' })).toBeNull();
    expect(screen.getByText('0 of 1 done')).toBeTruthy();
  });

  it('edits a task, and cancelling keeps the old text', () => {
    render(<Panel initialTasks={[task('1', 'Original')]} />);
    press('Edit Original');
    type('Edit task text', 'Discarded');
    press('Cancel');
    expect(screen.getByRole('checkbox', { name: 'Original' })).toBeTruthy();

    press('Edit Original');
    type('Edit task text', 'Updated');
    press('Save');
    expect(screen.getByRole('checkbox', { name: 'Updated' })).toBeTruthy();
  });

  it('moves and deletes a task from its editor', () => {
    render(<Panel initialTasks={[task('1', 'One'), task('2', 'Two')]} />);
    press('Edit Two');
    expect((screen.getByRole('button', { name: 'Move down' }) as HTMLButtonElement).disabled).toBe(true);
    press('Move up');
    expect((screen.getByRole('button', { name: 'Move up' }) as HTMLButtonElement).disabled).toBe(true);
    press('Save');
    expect(sessionTasks().map((li) => li.textContent)).toEqual(['Two', 'One']);

    press('Edit Two');
    press('Delete task');
    expect(sessionTasks()).toHaveLength(1);
  });

  describe('planner shared with Home and Notes', () => {
    it('opens on today and moves between days and weeks', () => {
      render(<Panel />);
      expect(screen.getByText('October 2026')).toBeTruthy();
      expect(screen.getByRole('button', { name: 'Tuesday, October 20' }).getAttribute('aria-pressed')).toBe('true');
      expect(screen.getByText('Review system design fundamentals')).toBeTruthy();

      press('Next week');
      expect(screen.getByRole('button', { name: 'Tuesday, October 27' }).getAttribute('aria-pressed')).toBe('true');
      expect(screen.queryByText('Review system design fundamentals')).toBeNull();
    });

    it('brings a planned task into the session once', () => {
      render(<Panel />);
      press('Add "Read 20 pages" to session');
      expect(sessionTasks()).toHaveLength(1);
      expect((screen.getByRole('button', { name: 'Read 20 pages is in this session' }) as HTMLButtonElement).disabled).toBe(true);
    });

    it('saves a planned task to the shared store on the chosen day', () => {
      render(<Panel />);
      press('Plan something for today');
      type('New planned task', 'Sync test');
      press('Save planned task');
      expect(screen.getByText('Sync test')).toBeTruthy();
      expect(tasksStorageAdapter.getTasks().find((t) => t.title === 'Sync test')).toMatchObject({ year: 2026, month: 9, day: 20 });
    });

    it('shows a task added on another screen', () => {
      render(<Panel />);
      act(() => {
        tasksStorageAdapter.addTask({ title: 'Added from Notes', category: 'Notes', year: 2026, month: 9, day: 20, status: 'pending' });
      });
      expect(screen.getByText('Added from Notes')).toBeTruthy();
    });
  });
});
