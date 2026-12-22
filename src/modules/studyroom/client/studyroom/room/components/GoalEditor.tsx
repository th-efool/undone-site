'use client';

import React from 'react';
import type { UseSessionGoalReturn } from '../../hooks/useSessionGoal';
import ui from '../../components/ui.module.css';

export interface GoalEditorProps {
  goal: UseSessionGoalReturn;
}

export function GoalEditor({ goal }: GoalEditorProps) {
  const { committed, draft, setDraft, commit, setVisibility } = goal;
  const isShared = committed.visibility === 'room';

  return (
    <section className={ui.section}>
      <h3 className={ui.heading}>Goal</h3>
      <input
        type="text"
        className={ui.input}
        placeholder="What will you finish?"
        maxLength={80}
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={() => commit()}
        onKeyDown={(e) => {
          if (e.key === 'Enter') e.currentTarget.blur();
        }}
        aria-label="Goal"
      />
      <label className={ui.row}>
        <span className={ui.rowMain}>
          Show to the room
          <small>{isShared ? 'Everyone here sees it next to your name.' : 'Only you can see it.'}</small>
        </span>
        <input
          type="checkbox"
          className={ui.switch}
          checked={isShared}
          onChange={(e) => setVisibility(e.target.checked ? 'room' : 'private')}
        />
      </label>
    </section>
  );
}

export default GoalEditor;
