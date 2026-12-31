'use client';

import { useEffect, useRef, useState } from 'react';
import {
  DEFAULT_NOTEBOOK_STYLE_RULES,
  GRID_SIZES,
  GRID_STYLES,
  NOTE_SURFACES,
  type CardHueName,
  type GridStyleId,
  type ItemColorMode,
  type NotebookStyleRules,
  type PageSurfaceMode,
  type SurfacePool,
  type ToneMood,
} from '@undone/notes-board/surfaces';
import styles from './ui.module.css';

const TILE_HUE_SWATCHES = [
  { hue: 0, label: 'Red', color: '#F0826C' },
  { hue: 1, label: 'Amber', color: '#F2A02E' },
  { hue: 2, label: 'Teal', color: '#4FAFAA' },
  { hue: 3, label: 'Plum', color: '#8E2A4F' },
  { hue: 4, label: 'Blue', color: '#6FA9CF' },
] as const;

const CARD_HUE_SWATCHES: Array<{ hue: CardHueName; label: string; color: string }> = [
  { hue: 'blue', label: 'Blue', color: '#C6DFEF' },
  { hue: 'amber', label: 'Amber', color: '#FBDDA6' },
  { hue: 'teal', label: 'Teal', color: '#B5DEDA' },
  { hue: 'plum', label: 'Plum', color: '#EFCBD7' },
  { hue: 'red', label: 'Red', color: '#F7C3B5' },
];

export function NotebookStyleDialog({
  notebookTitle,
  initial,
  onSave,
  onClose,
}: {
  notebookTitle: string;
  initial?: NotebookStyleRules;
  onSave: (rules: NotebookStyleRules) => void;
  onClose: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const [rules, setRules] = useState<NotebookStyleRules>(() => ({
    ...DEFAULT_NOTEBOOK_STYLE_RULES,
    ...initial,
  }));

  useEffect(() => {
    const dialog = ref.current;
    dialog?.showModal();
    return () => dialog?.close();
  }, []);

  const pageMode: PageSurfaceMode = rules.pageMode ?? 'variety';
  const surfacePool: SurfacePool = rules.surfacePool ?? 'light';
  const itemColorMode: ItemColorMode = rules.itemColorMode ?? 'smart';
  const toneMood: ToneMood = rules.toneMood ?? 'mixed';
  const defaultGrid: GridStyleId = rules.defaultGrid ?? 'none';
  const defaultGridSize = rules.defaultGridSize ?? 24;
  const paletteHues = rules.paletteHues ?? [0, 1, 2, 3, 4];

  const togglePaletteHue = (h: number) => {
    const has = paletteHues.includes(h);
    const next = has ? paletteHues.filter((x) => x !== h) : [...paletteHues, h].sort();
    if (!next.length) return;
    const cardMap: CardHueName[] = ['red', 'amber', 'teal', 'plum', 'blue'];
    setRules((r) => ({
      ...r,
      paletteHues: next,
      paletteCardHues: next.map((idx) => cardMap[idx]).filter(Boolean),
    }));
  };

  return (
    <dialog
      ref={ref}
      className={`${styles.dialog} ${styles.rulesDialog}`}
      aria-label={`Color & grid rules for ${notebookTitle}`}
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onKeyDown={(e) => e.stopPropagation()}
      onPointerDown={(e) => {
        if (e.target !== e.currentTarget) return;
        const box = e.currentTarget.getBoundingClientRect();
        if (e.clientX < box.left || e.clientX > box.right || e.clientY < box.top || e.clientY > box.bottom) {
          onClose();
        }
      }}
    >
      <h2>Color &amp; grid rules</h2>
      <p className={styles.rulesSub}>
        For new notes, boards, tiles, and cards inside <strong>{notebookTitle || 'this notebook'}</strong>.
      </p>

      <div className={styles.rulesSection}>
        <h3>New note &amp; board backgrounds</h3>
        <div className={styles.rulesChips}>
          <button
            type="button"
            className={styles.ruleChip}
            aria-pressed={pageMode === 'variety'}
            onClick={() => setRules((r) => ({ ...r, pageMode: 'variety' }))}
          >
            Smart variety (don’t repeat)
          </button>
          <button
            type="button"
            className={styles.ruleChip}
            aria-pressed={pageMode === 'fixed'}
            onClick={() => setRules((r) => ({ ...r, pageMode: 'fixed' }))}
          >
            One fixed color
          </button>
        </div>

        {pageMode === 'variety' ? (
          <div className={styles.rulesChips} style={{ marginTop: 8 }}>
            {(
              [
                ['light', 'Warm & light papers'],
                ['dark', 'Dark studio'],
                ['all', 'Mix light + dark'],
              ] as const
            ).map(([pool, label]) => (
              <button
                key={pool}
                type="button"
                className={styles.ruleChip}
                aria-pressed={surfacePool === pool}
                onClick={() => setRules((r) => ({ ...r, surfacePool: pool, surfacePoolHexes: undefined }))}
              >
                {label}
              </button>
            ))}
          </div>
        ) : (
          <div className={styles.rulesSwatches} style={{ marginTop: 10 }}>
            {NOTE_SURFACES.map((s) => (
              <button
                key={s.id}
                type="button"
                className={styles.ruleSwatch}
                aria-label={s.label}
                title={s.label}
                aria-pressed={(rules.fixedSurface ?? '#d3e2e1').toLowerCase() === s.value}
                onClick={() => setRules((r) => ({ ...r, fixedSurface: s.value }))}
              >
                <i style={{ background: s.value }} />
              </button>
            ))}
          </div>
        )}
      </div>

      <div className={styles.rulesSection}>
        <div className={styles.rulesRowHead}>
          <h3>Default grid</h3>
          <div className={styles.rulesInline}>
            {GRID_SIZES.map((s) => (
              <button
                key={s.size}
                type="button"
                className={styles.ruleChip}
                aria-pressed={defaultGridSize === s.size}
                onClick={() => setRules((r) => ({ ...r, defaultGridSize: s.size }))}
              >
                {s.label}
              </button>
            ))}
          </div>
        </div>
        <div className={styles.rulesChips}>
          {GRID_STYLES.map((g) => (
            <button
              key={g.id}
              type="button"
              className={styles.ruleChip}
              aria-pressed={defaultGrid === g.id}
              onClick={() => setRules((r) => ({ ...r, defaultGrid: g.id }))}
            >
              {g.label}
            </button>
          ))}
        </div>
      </div>

      <div className={styles.rulesSection}>
        <h3>New tile &amp; card colors</h3>
        <div className={styles.rulesChips}>
          {(
            [
              ['smart', 'Contrast-smart variety'],
              ['by-kind', 'By type / column'],
              ['palette', 'Custom hue pool'],
              ['single', 'Single color only'],
            ] as const
          ).map(([mode, label]) => (
            <button
              key={mode}
              type="button"
              className={styles.ruleChip}
              aria-pressed={itemColorMode === mode}
              onClick={() => setRules((r) => ({ ...r, itemColorMode: mode }))}
            >
              {label}
            </button>
          ))}
        </div>

        <div className={styles.rulesChips} style={{ marginTop: 8 }}>
          {(
            [
              ['mixed', 'Mixed tones'],
              ['pastel', 'Soft pastels'],
              ['vivid', 'Vivid'],
              ['deep', 'Deep ink'],
            ] as const
          ).map(([mood, label]) => (
            <button
              key={mood}
              type="button"
              className={styles.ruleChip}
              aria-pressed={toneMood === mood}
              onClick={() => setRules((r) => ({ ...r, toneMood: mood }))}
            >
              {label}
            </button>
          ))}
        </div>

        {itemColorMode === 'palette' && (
          <div className={styles.rulesSwatches} style={{ marginTop: 10 }}>
            {TILE_HUE_SWATCHES.map((s) => (
              <button
                key={s.hue}
                type="button"
                className={styles.ruleSwatch}
                aria-label={`Include ${s.label}`}
                title={s.label}
                aria-pressed={paletteHues.includes(s.hue)}
                onClick={() => togglePaletteHue(s.hue)}
              >
                <i style={{ background: s.color }} />
              </button>
            ))}
          </div>
        )}

        {itemColorMode === 'single' && (
          <div className={styles.rulesSwatches} style={{ marginTop: 10 }}>
            <button
              type="button"
              className={styles.ruleChip}
              aria-pressed={(rules.singleCardHue ?? 'paper') === 'paper'}
              onClick={() => setRules((r) => ({ ...r, singleCardHue: 'paper' }))}
            >
              Paper cards
            </button>
            {CARD_HUE_SWATCHES.map((s, idx) => (
              <button
                key={s.hue}
                type="button"
                className={styles.ruleSwatch}
                aria-label={s.label}
                title={s.label}
                aria-pressed={rules.singleHue === idx || rules.singleCardHue === s.hue}
                onClick={() =>
                  setRules((r) => ({
                    ...r,
                    singleHue: idx,
                    singleCardHue: s.hue,
                  }))
                }
              >
                <i style={{ background: s.color }} />
              </button>
            ))}
          </div>
        )}
      </div>

      <div className={styles.dialogActions}>
        <button type="button" className={styles.quiet} onClick={onClose}>
          Cancel
        </button>
        <button
          type="button"
          className={styles.primary}
          onClick={() => {
            onSave(rules);
            onClose();
          }}
        >
          Save rules
        </button>
      </div>
    </dialog>
  );
}
