'use client';

import React, { useRef, useState } from 'react';
import { ArrowDown, ArrowUp, Check, Pencil, Plus, Trash2 } from 'lucide-react';
import type { PersonalTask } from '../../types';
import type { UsePersonalTasksReturn } from '../../hooks/usePersonalTasks';
import ui from '../../components/ui.module.css';
import styles from './SessionPanel.module.css';

export interface TaskListProps {
  tasks: UsePersonalTasksReturn;
}

export function TaskList({ tasks }: TaskListProps) {
  const { tasks: items, draft, setDraft, error, clearError, add, toggle, edit, remove, move, clearCompleted } = tasks;
  const [editing, setEditing] = useState<{ id: string; text: string; error?: string } | null>(null);
  const addInputRef = useRef<HTMLInputElement>(null);
  const doneCount = items.filter((t) => t.done).length;

  const saveEdit = () => {
    if (!editing) return;
    if (!editing.text.trim()) {
      setEditing({ ...editing, error: "A task can't be empty." });
      return;
    }
    edit(editing.id, editing.text);
    setEditing(null);
  };

  const row = (task: PersonalTask, index: number) => {
    if (editing?.id !== task.id) {
      return (
        <div className={styles.task} data-done={task.done || undefined}>
          <label>
            <input type="checkbox" checked={task.done} onChange={() => toggle(task.id)} />
            <span>{task.text}</span>
          </label>
          <button
            type="button"
            className={styles.icon}
            onClick={() => setEditing({ id: task.id, text: task.text })}
            aria-label={`Edit ${task.text}`}
          >
            <Pencil size={17} strokeWidth={1.6} aria-hidden="true" />
          </button>
        </div>
      );
    }
    return (
      <div className={styles.editor}>
        <input
          type="text"
          className={ui.input}
          value={editing.text}
          maxLength={120}
          autoFocus
          onChange={(e) => setEditing({ id: task.id, text: e.target.value })}
          onKeyDown={(e) => {
            if (e.key === 'Enter') saveEdit();
            if (e.key === 'Escape') {
              e.stopPropagation();
              setEditing(null);
            }
          }}
          aria-label="Edit task text"
        />
        {editing.error && (
          <p className={ui.error} role="alert">
            {editing.error}
          </p>
        )}
        <div className={styles.editorActions}>
          <button type="button" className={styles.icon} onClick={() => move(task.id, 'up')} disabled={index === 0} aria-label="Move up">
            <ArrowUp size={18} strokeWidth={1.6} aria-hidden="true" />
          </button>
          <button
            type="button"
            className={styles.icon}
            onClick={() => move(task.id, 'down')}
            disabled={index === items.length - 1}
            aria-label="Move down"
          >
            <ArrowDown size={18} strokeWidth={1.6} aria-hidden="true" />
          </button>
          <button
            type="button"
            className={styles.icon}
            onClick={() => {
              remove(task.id);
              setEditing(null);
              addInputRef.current?.focus();
            }}
            aria-label="Delete task"
          >
            <Trash2 size={18} strokeWidth={1.6} aria-hidden="true" />
          </button>
          <span className={styles.spacer} />
          <button type="button" className={ui.text} onClick={() => setEditing(null)}>
            Cancel
          </button>
          <button type="button" className={styles.save} onClick={saveEdit}>
            Save
          </button>
        </div>
      </div>
    );
  };

  return (
    <section className={ui.section}>
      <div className={styles.headingRow}>
        <h3 className={ui.heading}>This session</h3>
        {items.length > 0 && (
          <span className={ui.rowNote}>
            {doneCount} of {items.length} done
          </span>
        )}
      </div>

      {items.length > 0 && (
        <ul className={ui.rows} aria-label="Session tasks">
          {items.map((task, index) => (
            <li key={task.id}>{row(task, index)}</li>
          ))}
        </ul>
      )}

      <form
        className={styles.add}
        onSubmit={(e) => {
          e.preventDefault();
          if (add()) addInputRef.current?.focus();
        }}
      >
        <input
          ref={addInputRef}
          type="text"
          className={ui.input}
          placeholder={items.length ? 'Add another' : 'What comes first?'}
          maxLength={120}
          value={draft}
          onChange={(e) => {
            setDraft(e.target.value);
            clearError();
          }}
          aria-label="New task"
        />
        <button type="submit" aria-label="Add task">
          <Plus size={20} strokeWidth={1.75} aria-hidden="true" />
        </button>
      </form>
      {error && (
        <p className={ui.error} role="alert">
          {error}
        </p>
      )}
      {doneCount > 0 ? (
        <button type="button" className={`${ui.text} ${styles.clear}`} onClick={clearCompleted}>
          <Check size={16} strokeWidth={1.75} aria-hidden="true" />
          Clear finished tasks
        </button>
      ) : (
        items.length === 0 && <p className={ui.note}>Only you can see your tasks.</p>
      )}
    </section>
  );
}

export default TaskList;
