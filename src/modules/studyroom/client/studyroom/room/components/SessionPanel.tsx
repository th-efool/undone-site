'use client';

import React from 'react';
import type { UseSessionGoalReturn } from '../../hooks/useSessionGoal';
import type { UsePersonalTasksReturn } from '../../hooks/usePersonalTasks';
import { GoalEditor } from './GoalEditor';
import { TaskList } from './TaskList';
import { PlannerTasks } from './PlannerTasks';

export interface SessionPanelProps {
  goal: UseSessionGoalReturn;
  tasks: UsePersonalTasksReturn;
}

export function SessionPanel({ goal, tasks }: SessionPanelProps) {
  return (
    <>
      <GoalEditor goal={goal} />
      <TaskList tasks={tasks} />
      <PlannerTasks tasks={tasks} />
    </>
  );
}

export default SessionPanel;
