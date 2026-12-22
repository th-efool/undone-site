'use client';

import React from 'react';
import { READING_SCALES, type ReadingPrefs, type ReadingTheme } from '@/src/modules/cohort/client/play/hooks/useReadingPrefs';
import { PlaySheet, SheetSection } from './PlaySheet';
import styles from './AppearanceSheet.module.css';

const THEMES: Array<{ id: ReadingTheme; label: string }> = [
  { id: 'dark', label: 'Dark' }, { id: 'paper', label: 'Paper' }, { id: 'light', label: 'Light' },
];

interface AppearanceSheetProps {
  prefs: ReadingPrefs;
  onUpdate: (patch: Partial<ReadingPrefs>) => void;
  onClose: () => void;
}

/** "Aa": text size and theme of readings. */
export function AppearanceSheet({ prefs, onUpdate, onClose }: AppearanceSheetProps) {
  const resize = (step: 1 | -1) => onUpdate({ size: (prefs.size + step) as ReadingPrefs['size'] });
  return (
    <PlaySheet title="Text and theme" label="Reading appearance" onClose={onClose}>
      <SheetSection title="Text size">
        <div className={styles.size}>
          <button type="button" className={styles.smaller} disabled={prefs.size === 0} onClick={() => resize(-1)} aria-label="Smaller text">A</button>
          <span aria-live="polite">{Math.round(READING_SCALES[prefs.size] * 100)}%</span>
          <button type="button" className={styles.larger} disabled={prefs.size === READING_SCALES.length - 1} onClick={() => resize(1)} aria-label="Larger text">A</button>
        </div>
      </SheetSection>
      <SheetSection title="Theme">
        <div className={styles.themes}>
          {THEMES.map((theme) => (
            <button key={theme.id} type="button" data-theme-choice={theme.id} aria-pressed={prefs.theme === theme.id} onClick={() => onUpdate({ theme: theme.id })}>
              <span aria-hidden="true">Aa</span>
              {theme.label}
            </button>
          ))}
        </div>
      </SheetSection>
    </PlaySheet>
  );
}
