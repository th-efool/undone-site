'use client';

import { useEffect } from 'react';
import { Pause, Play, X } from 'lucide-react';
import { focusTimer, useCountdown, useFocus, type Focus } from '../tasks/focusTimer';
import styles from './TasksPanel.module.css';

interface FocusPillProps {
  onOpen: () => void;
  /** On a phone: above the tab bar, or small in the bar of a note. */
  phone?: 'float' | 'bar';
}

/** The page's own title, and ours over it. The page may change its title while the timer runs, or another pill take over. */
let pageTitle = '';
let ours = '';
function countInTab(text: string | null) {
  if (document.title !== ours) pageTitle = document.title;
  document.title = text ?? pageTitle;
  ours = text === null ? '' : document.title; // Browsers tidy the spaces in it.
}

function Running({ focus, onOpen, phone }: FocusPillProps & { focus: Focus }) {
  const left = useCountdown(focus);
  const paused = focus.endsAt === null;
  useEffect(() => {
    if (!paused) countInTab(`${left}  ${focus.title}`);
  }, [left, paused, focus.title]);
  useEffect(() => () => countInTab(null), []);
  return (
    <div className={styles.focus} data-paused={paused || undefined} data-phone={phone}>
      <button type="button" className={styles.focusTask} title={focus.title} aria-label={`${left} left for “${focus.title}”. Open tasks`} onClick={onOpen}>
        <b role="timer">{left}</b>
        <span>{focus.title}</span>
      </button>
      <button type="button" aria-label={paused ? 'Go on' : 'Pause'} title={paused ? 'Go on' : 'Pause'} onClick={focusTimer.toggle}>
        {paused ? <Play size={14} /> : <Pause size={14} />}
      </button>
      {phone !== 'bar' && (
        <button type="button" aria-label="Stop the timer" title="Stop" onClick={focusTimer.stop}>
          <X size={14} />
        </button>
      )}
    </div>
  );
}

/** The timer of the task being worked on, wherever one is in Notes. */
export function FocusPill(props: FocusPillProps) {
  const focus = useFocus();
  return focus && <Running focus={focus} {...props} />;
}
