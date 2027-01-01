'use client';

import { useState } from 'react';
import { NOTEBOOK_TONES, notebookTone } from '../../notes.utils';
import styles from './NameForm.module.css';

interface NameFormProps {
  label: string;
  value: string;
  /** Given for a notebook, which also has a colour. */
  color?: string;
  onSave: (name: string, color?: string) => void;
}

/** A name to type and, for a notebook, the book itself in the colour picked. The same on computers and phones. */
export function NameForm({ label, value, color, onSave }: NameFormProps) {
  const [name, setName] = useState(value);
  const [picked, setPicked] = useState(color);
  return (
    <form className={styles.form} onSubmit={(event) => { event.preventDefault(); if (name.trim()) onSave(name.trim(), picked); }}>
      <div className={styles.top}>
        {color !== undefined && <i className={styles.book} style={{ background: notebookTone(picked) }} aria-hidden="true" />}
        <div className={styles.fields}>
          <div className={styles.input}><input
            autoFocus
            data-composite-input=""
            aria-label={label}
            placeholder={color === undefined ? 'Name' : 'Notebook name'}
            autoComplete="off"
            value={name}
            onFocus={(event) => event.currentTarget.select()}
            onChange={(event) => setName(event.target.value)}
          /></div>
          {color !== undefined && (
            <div className={styles.colors} role="radiogroup" aria-label="Notebook color">
              {Object.entries(NOTEBOOK_TONES).map(([stored, tone], index) => (
                <button key={stored} type="button" role="radio" aria-checked={picked === stored} aria-label={`Color ${index + 1}`} style={{ color: tone }} onClick={() => setPicked(stored)} />
              ))}
            </div>
          )}
        </div>
      </div>
      <button type="submit" className={styles.save} disabled={!name.trim()}>Save</button>
    </form>
  );
}
