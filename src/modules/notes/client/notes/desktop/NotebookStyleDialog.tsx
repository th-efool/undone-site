'use client';

import { useId, useState, type ReactNode } from 'react';
import {
  buildGridSvgPattern,
  DEFAULT_NOTEBOOK_STYLE_RULES,
  GRID_SIZES,
  GRID_STYLES,
  NOTE_SURFACES,
  pickNextNoteBackground,
  pickTileHueTone,
  surfaceTokens,
  TILE_HUES,
  type CardHueName,
  type GridStyleId,
  type NotebookStyleRules,
  type ToneMood,
} from '@undone/notes-board/surfaces';
import { Dialog } from './Dialogs';
import styles from './NotebookStyleDialog.module.css';

/** In the order of TILE_HUES. */
const HUES: { label: string; card: CardHueName }[] = [
  { label: 'Red', card: 'red' },
  { label: 'Amber', card: 'amber' },
  { label: 'Teal', card: 'teal' },
  { label: 'Plum', card: 'plum' },
  { label: 'Blue', card: 'blue' },
];
const POOLS = [['light', 'Light'], ['dark', 'Dark'], ['all', 'Both']] as const;
const MODES = [['smart', 'Mixed'], ['by-kind', 'By type'], ['palette', 'My pick'], ['single', 'Just one']] as const;
const MOODS: readonly (readonly [ToneMood, string, readonly number[]])[] = [['mixed', 'All', [2, 1, 0]], ['pastel', 'Soft', [2, 2, 2]], ['vivid', 'Bright', [1, 1, 1]], ['deep', 'Deep', [0, 0, 0]]];
const KINDS = ['text', 'tasks', 'image'];

function Pattern({ grid, size, page }: { grid: GridStyleId; size: number; page: string }) {
  const id = useId().replace(/[^a-z0-9]/gi, '');
  const { grid: line, gridMajor } = surfaceTokens(page);
  return <svg aria-hidden="true" dangerouslySetInnerHTML={{ __html: buildGridSvgPattern(id, grid, size, 0, 0, line, gridMajor) }} />;
}

/** The next three notes as they would really come out, by the same rules that make them. */
function NextNotes({ rules }: { rules: NotebookStyleRules }) {
  const pages: string[] = [];
  const tiles: { hue: number; tone: number }[] = [];
  return (
    <div className={styles.next} role="img" aria-label="What your next notes will look like">
      {[0, 1, 2].map((n) => {
        const page = pickNextNoteBackground(rules, pages);
        pages.push(page);
        return (
          <div key={n} style={{ background: page }}>
            <Pattern grid={rules.defaultGrid ?? 'none'} size={(rules.defaultGridSize ?? 24) * 0.55} page={page} />
            {KINDS.map((kind) => {
              const tile = pickTileHueTone(rules, page, kind, tiles, TILE_HUES);
              tiles.push(tile);
              return <i key={kind} style={{ background: TILE_HUES[tile.hue][tile.tone] }} />;
            })}
          </div>
        );
      })}
    </div>
  );
}

function Choices({ label, children }: { label: string; children: ReactNode }) {
  return <div className={styles.choices} role="group" aria-label={label}>{children}</div>;
}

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
  const [rules, setRules] = useState<NotebookStyleRules>(() => ({ ...DEFAULT_NOTEBOOK_STYLE_RULES, ...initial }));
  const set = (next: NotebookStyleRules) => setRules((now) => ({ ...now, ...next }));
  const { pageMode = 'variety', surfacePool = 'light', itemColorMode = 'smart', toneMood = 'mixed', defaultGrid = 'none', defaultGridSize = 24, paletteHues = [0, 1, 2, 3, 4] } = rules;
  const paper = (rules.fixedSurface ?? '#d3e2e1').toLowerCase();
  const sample = pageMode === 'fixed' ? paper : pickNextNoteBackground(rules, []);

  const toggleHue = (hue: number) => {
    const next = paletteHues.includes(hue) ? paletteHues.filter((one) => one !== hue) : [...paletteHues, hue].sort();
    if (next.length) set({ paletteHues: next, paletteCardHues: next.map((one) => HUES[one].card) });
  };

  return (
    <Dialog wide title="Look of new notes" hint={notebookTitle ? `In ${notebookTitle}. Notes you already have stay as they are.` : undefined} onClose={onClose}>
      <NextNotes rules={rules} />

      <section className={styles.part}>
        <h3>Page</h3>
        <Choices label="Page colour">
          {POOLS.map(([pool, label]) => (
            <button key={pool} type="button" aria-pressed={pageMode === 'variety' && surfacePool === pool} onClick={() => set({ pageMode: 'variety', surfacePool: pool, surfacePoolHexes: undefined })}>
              <span className={styles.stack} aria-hidden="true">
                {(pool === 'all' ? [NOTE_SURFACES[0], NOTE_SURFACES[3], NOTE_SURFACES[10]] : NOTE_SURFACES.filter(({ group }) => group === pool).slice(0, 3)).map(({ id, value }) => <i key={id} style={{ background: value }} />)}
              </span>
              {label}
            </button>
          ))}
          <button type="button" aria-pressed={pageMode === 'fixed'} onClick={() => set({ pageMode: 'fixed' })}>
            <span className={styles.stack} aria-hidden="true"><i style={{ background: paper }} /></span>
            Always one
          </button>
        </Choices>
        {pageMode === 'fixed' && (
          <div className={styles.swatches}>
            {NOTE_SURFACES.map(({ id, label, value }) => (
              <button key={id} type="button" aria-label={label} title={label} aria-pressed={paper === value} onClick={() => set({ fixedSurface: value })}><i style={{ background: value }} /></button>
            ))}
          </div>
        )}
      </section>

      <section className={styles.part}>
        <h3>Pattern</h3>
        <div className={styles.patterns} role="group" aria-label="Pattern">
          {GRID_STYLES.map(({ id, label }) => (
            <button key={id} type="button" aria-label={label} title={label} aria-pressed={defaultGrid === id} style={{ background: sample }} onClick={() => set({ defaultGrid: id })}>
              <Pattern grid={id} size={id === 'engineering' ? 20 : 12} page={sample} />
            </button>
          ))}
        </div>
        {defaultGrid !== 'none' && (
          <Choices label="Spacing">
            {GRID_SIZES.map(({ size, label }) => (
              <button key={size} type="button" aria-pressed={defaultGridSize === size} onClick={() => set({ defaultGridSize: size })}>{{ S: 'Small', M: 'Medium', L: 'Large' }[label]}</button>
            ))}
          </Choices>
        )}
      </section>

      <section className={styles.part}>
        <h3>Notes and cards</h3>
        <Choices label="Colours">
          {MODES.map(([mode, label]) => (
            <button key={mode} type="button" aria-pressed={itemColorMode === mode} onClick={() => set({ itemColorMode: mode })}>{label}</button>
          ))}
        </Choices>
        {itemColorMode === 'palette' && (
          <div className={styles.swatches}>
            {HUES.map(({ label }, hue) => (
              <button key={label} type="button" aria-label={`Include ${label}`} title={label} aria-pressed={paletteHues.includes(hue)} onClick={() => toggleHue(hue)}><i style={{ background: TILE_HUES[hue][1] }} /></button>
            ))}
          </div>
        )}
        {itemColorMode === 'single' ? (
          <div className={styles.swatches}>
            <button type="button" aria-label="Paper cards" title="Paper cards" aria-pressed={(rules.singleCardHue ?? 'paper') === 'paper'} onClick={() => set({ singleCardHue: 'paper' })}><i style={{ background: '#fff' }} /></button>
            {HUES.map(({ label, card }, hue) => (
              <button key={label} type="button" aria-label={label} title={label} aria-pressed={rules.singleCardHue === card} onClick={() => set({ singleHue: hue, singleCardHue: card })}><i style={{ background: TILE_HUES[hue][2] }} /></button>
            ))}
          </div>
        ) : (
          <Choices label="Strength">
            {MOODS.map(([mood, label, tones]) => (
              <button key={mood} type="button" aria-pressed={toneMood === mood} onClick={() => set({ toneMood: mood })}>
                <span className={styles.stack} aria-hidden="true">{tones.map((tone, n) => <i key={n} style={{ background: TILE_HUES[[0, 1, 2][n]][tone] }} />)}</span>
                {label}
              </button>
            ))}
          </Choices>
        )}
      </section>

      <button type="button" className={styles.save} onClick={() => { onSave(rules); onClose(); }}>Save</button>
    </Dialog>
  );
}
