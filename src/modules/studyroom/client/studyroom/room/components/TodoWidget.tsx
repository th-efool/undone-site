'use client';

import React, { useRef, useState } from 'react';
import { Check, Plus, Timer, X } from 'lucide-react';
import { sparks } from '@undone/notes-board/feel';
import { carryFrom } from '@/src/client/feel/carry';
import { useGlide } from '@/src/client/feel/useGlide';
import { useSideSwipe } from '@/src/client/feel/useSideSwipe';
import type { Todo } from '../../hooks/useTodo';
import { taskLoad, tomorrow } from '../carryTask';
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

/** Pushed right it is done, pushed left it is for tomorrow. With a mouse it is taken onto the timer or a day. */
function TaskRow({ task, todo, onWork }: { task: Todo['list'][number]; todo: Todo; onWork: (id: string) => void }) {
  const isDone = task.status === 'completed';
  const isOn = todo.focused?.id === task.id;
  const box = useRef<HTMLButtonElement>(null);
  const toggle = () => {
    const at = box.current?.getBoundingClientRect();
    if (!isDone && at) sparks(at.left + at.width / 2, at.top + at.height / 2, ['#ffb877', '#ffe0b8', '#8fd6b0']);
    todo.toggle(task.id);
  };
  const swipe = useSideSwipe({ right: { run: toggle }, left: isDone ? undefined : { away: true, run: () => todo.plan(task.id, tomorrow()) } });
  return (
    <li
      className={styles.task} data-line={task.id} data-done={isDone || undefined} data-on={isOn || undefined} {...swipe}
      onPointerDown={(event) => {
        const el = event.currentTarget;
        carryFrom(event, () => taskLoad(el, { work: isDone ? undefined : () => onWork(task.id), plan: (day) => todo.plan(task.id, day), remove: () => todo.remove(task.id) }));
      }}
    >
      <span className={styles.under} data-for="right" aria-hidden="true">{isDone ? 'Not yet' : 'Done'}</span>
      <span className={styles.under} data-for="left" aria-hidden="true">Tomorrow</span>
      <div className={styles.row} data-slide>
        <button ref={box} type="button" role="checkbox" aria-checked={isDone} aria-label={`Done: ${task.title}`} className={styles.check} onClick={toggle}>
          {isDone && <Check size={13} strokeWidth={3} aria-hidden="true" />}
        </button>
        <button type="button" className={styles.title} aria-pressed={isOn} disabled={isDone} onClick={() => todo.focus(task.id)}>{task.title}</button>
        {task.rounds ? <span className={styles.rounds} title="Rounds spent on it"><Timer size={13} aria-hidden="true" />{task.rounds}</span> : null}
        <button type="button" className={styles.remove} aria-label={`Remove ${task.title}`} onClick={() => todo.remove(task.id)}><X size={14} aria-hidden="true" /></button>
      </div>
    </li>
  );
}

export interface TodoWidgetProps {
  todo: Todo;
  /** Picks it and starts the clock. */
  onWork: (id: string) => void;
  open: boolean;
  onClose: () => void;
  /** Absent for guests: nobody sees what a guest is on. */
  shared?: { on: boolean; onChange: (on: boolean) => void };
}

export function TodoWidget({ todo, onWork, open, onClose, shared }: TodoWidgetProps) {
  const list = useRef<HTMLUListElement>(null);
  useGlide(list, todo.list.map(({ id }) => id).join(), 'today');
  const done = todo.list.filter(({ status }) => status === 'completed').length;
  return (
    <Widget
      id="todo" title="To-do" open={open} onClose={onClose}
      action={<span className={frame.count} aria-label={`${done} of ${todo.list.length} done`}>{done}/{todo.list.length}</span>}
      footer={<AddTask label="Add a task" onAdd={todo.add} />}
    >
      {todo.list.length === 0 ? (
        <p className={ui.note}>Add what you’re working on. Finished rounds count for the task you pick.</p>
      ) : (
        <ul ref={list} className={styles.list}>
          {todo.list.map((task) => <TaskRow key={task.id} task={task} todo={todo} onWork={onWork} />)}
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
