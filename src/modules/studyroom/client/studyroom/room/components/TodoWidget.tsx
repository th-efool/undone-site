'use client';

import React, { useState } from 'react';
import { Check, Plus, Timer, X } from 'lucide-react';
import type { Todo } from '../../hooks/useTodo';
import ui from '../../components/ui.module.css';
import { Widget } from './Widget';
import frame from './Widget.module.css';
import styles from './TodoWidget.module.css';

export function AddTask({ label, onAdd }: { label: string; onAdd: (title: string) => void }) {
  const [draft, setDraft] = useState('');
  return (
    <form
      className={styles.add}
      onSubmit={(e) => {
        e.preventDefault();
        if (!draft.trim()) return;
        onAdd(draft.trim());
        setDraft('');
      }}
    >
      <input type="text" className={ui.input} placeholder={label} aria-label={label} maxLength={120} value={draft} onChange={(e) => setDraft(e.target.value)} autoComplete="off" />
      <button type="submit" aria-label="Add" disabled={!draft.trim()}><Plus size={18} strokeWidth={2} aria-hidden="true" /></button>
    </form>
  );
}

export interface TodoWidgetProps {
  todo: Todo;
  open: boolean;
  onClose: () => void;
  /** Absent for guests: nobody sees what a guest is on. */
  shared?: { on: boolean; onChange: (on: boolean) => void };
}

export function TodoWidget({ todo, open, onClose, shared }: TodoWidgetProps) {
  const done = todo.list.filter(({ status }) => status === 'completed').length;
  return (
    <Widget
      title="To-do" open={open} onClose={onClose}
      action={<span className={frame.count} aria-label={`${done} of ${todo.list.length} done`}>{done}/{todo.list.length}</span>}
      footer={<AddTask label="Add a task" onAdd={todo.add} />}
    >
      {todo.list.length === 0 ? (
        <p className={ui.note}>Add what you’re working on. Finished rounds count for the task you pick.</p>
      ) : (
        <ul className={styles.list}>
          {todo.list.map((task) => {
            const isDone = task.status === 'completed';
            const isOn = todo.focused?.id === task.id;
            return (
              <li key={task.id} data-done={isDone || undefined} data-on={isOn || undefined}>
                <button type="button" role="checkbox" aria-checked={isDone} aria-label={`Done: ${task.title}`} className={styles.check} onClick={() => todo.toggle(task.id)}>
                  {isDone && <Check size={13} strokeWidth={3} aria-hidden="true" />}
                </button>
                <button type="button" className={styles.title} aria-pressed={isOn} disabled={isDone} onClick={() => todo.focus(task.id)}>{task.title}</button>
                {task.rounds ? <span className={styles.rounds} title="Rounds spent on it"><Timer size={13} aria-hidden="true" />{task.rounds}</span> : null}
                <button type="button" className={styles.remove} aria-label={`Remove ${task.title}`} onClick={() => todo.remove(task.id)}><X size={14} aria-hidden="true" /></button>
              </li>
            );
          })}
        </ul>
      )}
      {shared && todo.focused && (
        <label className={styles.shared}>
          <span>Show the room what I’m on</span>
          <input type="checkbox" className={ui.switch} checked={shared.on} onChange={(e) => shared.onChange(e.target.checked)} />
        </label>
      )}
    </Widget>
  );
}
