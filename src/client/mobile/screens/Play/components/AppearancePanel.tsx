'use client';

import React from 'react';
import { READING_SCALES, type ReadingPrefs, type ReadingTheme } from '@/src/modules/cohort/client/play/hooks/useReadingPrefs';
import { SidePanel } from './SidePanel';
import styles from './AppearancePanel.module.css';

const THEMES: Array<{ id: ReadingTheme; label: string }> = [
  { id: 'dark', label: 'Dark' }, { id: 'paper', label: 'Paper' }, { id: 'light', label: 'Light' },
];

interface AppearancePanelProps {
  prefs: ReadingPrefs;
  onUpdate: (patch: Partial<ReadingPrefs>) => void;
  onClose: () => void;
}

/** "Aa": text size and theme of readings. */
export function AppearancePanel({ prefs, onUpdate, onClose }: AppearancePanelProps) {
  const resize = (step: 1 | -1) => onUpdate({ size: (prefs.size + step) as ReadingPrefs['size'] });
  return (
    <SidePanel title="Text and theme" label="Reading appearance" onClose={onClose}>
      <section className={styles.section}>
        <h3>Text size</h3>
        <div className={styles.size}>
          <button type="button" className={styles.smaller} disabled={prefs.size === 0} onClick={() => resize(-1)} aria-label="Smaller text">A</button>
          <span aria-live="polite">{Math.round(READING_SCALES[prefs.size] * 100)}%</span>
          <button type="button" className={styles.larger} disabled={prefs.size === READING_SCALES.length - 1} onClick={() => resize(1)} aria-label="Larger text">A</button>
        </div>
      </section>
      <section className={styles.section}>
        <h3>Theme</h3>
        <div className={styles.themes}>
          {THEMES.map((theme) => (
            <button key={theme.id} type="button" data-theme-choice={theme.id} aria-pressed={prefs.theme === theme.id} onClick={() => onUpdate({ theme: theme.id })}>
              <span aria-hidden="true">Aa</span>
              {theme.label}
            </button>
          ))}
        </div>
      </section>
    </SidePanel>
  );
}
