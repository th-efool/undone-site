'use client';

import { useState } from 'react';
import type { CohortWorkspace } from '@/src/modules/cohort-builder/shared/cohort-builder/contracts';
import styles from './LevelControl.module.css';

type Level = NonNullable<NonNullable<CohortWorkspace['presentation']>['difficulty']>;

/** The cohort's level. "Not set" is a real choice: the cohort page then shows no level. */
export function LevelControl({ value, onSave }: { value?: Level; onSave: (level: Level | null) => Promise<boolean> }) {
  const [saving, setSaving] = useState(false);
  const [failed, setFailed] = useState(false);

  const pick = async (next: string) => {
    setSaving(true);
    setFailed(!(await onSave((next || null) as Level | null)));
    setSaving(false);
  };

  return (
    <div className={styles.level}>
      <label>
        Level
        <select value={value ?? ''} disabled={saving} onChange={event => void pick(event.target.value)}>
          <option value="">Not set</option>
          <option value="BEGINNER">Beginner</option>
          <option value="INTERMEDIATE">Intermediate</option>
          <option value="ADVANCED">Advanced</option>
        </select>
      </label>
      {failed && <p role="alert">Couldn’t save the level. Try again.</p>}
    </div>
  );
}
