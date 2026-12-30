'use client';
import { useId, useState } from 'react';
import {
  Archive,
  ArrowLeft,
  ArrowRight,
  ArrowUpDown,
  Check,
  CheckCircle2,
  Flag,
  FolderInput,
  MoreHorizontal,
  Palette,
  PanelLeftClose,
  Pencil,
  Trash2,
} from 'lucide-react';
import {
  HUES,
  HUE_LIST,
  columnHue,
  hueStyle,
  isFinishingColumn,
  type Column,
  type ColumnSortBy,
  type Hue,
} from './board';
import { Sheet } from './Sheet';
import styles from './NotesKanban.module.css';

export interface ColumnActions {
  rename: (id: string, label: string) => void;
  setHue: (id: string, hue: Hue) => void;
  setLimit: (id: string, limit: number | undefined) => void;
  toggleFinishes: (id: string) => void;
  sort: (id: string, by: ColumnSortBy) => void;
  move: (id: string, step: -1 | 1) => void;
  moveAllCards: (fromId: string, toId: string) => void;
  archiveAllCards: (id: string) => void;
  fold: (id: string, folded: boolean) => void;
  remove: (id: string) => void;
}

const LIMITS = [0, 2, 3, 5, 8] as const;
const SORTS: { value: ColumnSortBy; label: string }[] = [
  { value: 'due', label: 'Due day' },
  { value: 'priority', label: 'Priority' },
  { value: 'length', label: 'Shortest first' },
  { value: 'title', label: 'A to Z' },
];

/** Saves while typing. A blank name is never saved, so the column keeps its last one. */
export function ColumnName({
  column,
  className,
  onRename,
  onDone,
}: {
  column: Column;
  className: string;
  onRename: ColumnActions['rename'];
  onDone: () => void;
}) {
  const [draft, setDraft] = useState(column.label);
  const [original] = useState(column.label);
  return (
    <input
      autoFocus
      className={className}
      data-composite-input=""
      data-autofocus=""
      aria-label="Column name"
      enterKeyHint="done"
      value={draft}
      onFocus={(event) => event.currentTarget.select()}
      onChange={(event) => {
        setDraft(event.target.value);
        if (event.target.value.trim()) onRename(column.id, event.target.value.trim());
      }}
      onBlur={onDone}
      onKeyDown={(event) => {
        if (event.nativeEvent.isComposing) return;
        if (event.key === 'Escape') {
          event.stopPropagation();
          onRename(column.id, original);
        }
        if (event.key === 'Enter' || event.key === 'Escape') event.currentTarget.blur();
      }}
    />
  );
}

interface ControlsProps {
  column: Column;
  columns: Column[];
  index: number;
  count: number;
  cardCount: number;
  actions: ColumnActions;
}

/** Desktop column menu with sub-views for Colour, Limit, Sort, and Move all cards. */
export function ColumnMenu({
  column,
  columns,
  index,
  count,
  cardCount,
  actions,
  onRename,
  onCollapse,
}: ControlsProps & {
  onRename: () => void;
  onCollapse: () => void;
}) {
  const id = useId();
  const [sub, setSub] = useState<'hue' | 'limit' | 'sort' | 'moveAll' | null>(null);
  const activeHue = columnHue(column, index);
  const finishes = isFinishingColumn(column);
  const others = columns.filter((c) => c.id !== column.id);

  const hidePopover = (el: HTMLElement | null) => {
    const pop = el?.closest<HTMLElement>('[popover]');
    try {
      pop?.hidePopover?.();
    } catch {
      // Fallback for jsdom tests without Popover API
    }
    setSub(null);
  };

  return (
    <>
      <button
        type="button"
        className={styles.icon}
        popoverTarget={id}
        aria-label={`${column.label} options`}
        onClick={() => setSub(null)}
      >
        <MoreHorizontal size={17} aria-hidden="true" />
      </button>
      <div
        id={id}
        popover="auto"
        className={styles.menu}
        onBeforeToggle={(event) => {
          if ((event as unknown as { newState?: string }).newState === 'closed') {
            setSub(null);
            return;
          }
          const trigger = event.currentTarget.previousElementSibling;
          if (!trigger) return;
          const box = trigger.getBoundingClientRect();
          event.currentTarget.style.top = `${Math.min(window.innerHeight - 360, box.bottom + 6)}px`;
          event.currentTarget.style.left = `${Math.max(8, Math.min(window.innerWidth - 236, box.right - 220))}px`;
        }}
      >
        {sub === 'hue' ? (
          <>
            <button type="button" className={styles.menuBack} onClick={() => setSub(null)}>
              <ArrowLeft size={14} aria-hidden="true" /> Column colour
            </button>
            {HUE_LIST.map((hue) => (
              <button
                key={hue}
                type="button"
                onClick={(e) => {
                  actions.setHue(column.id, hue);
                  hidePopover(e.currentTarget);
                }}
              >
                <span className={styles.swatch} style={{ background: HUES[hue].pale, borderColor: HUES[hue].dot }} />
                <span>{HUES[hue].label}</span>
                {activeHue === hue && <Check size={15} className={styles.menuEnd} aria-hidden="true" />}
              </button>
            ))}
          </>
        ) : sub === 'limit' ? (
          <>
            <button type="button" className={styles.menuBack} onClick={() => setSub(null)}>
              <ArrowLeft size={14} aria-hidden="true" /> Warn above limit
            </button>
            {LIMITS.map((lim) => {
              const current = (column.limit ?? 0) === lim;
              return (
                <button
                  key={lim}
                  type="button"
                  onClick={(e) => {
                    actions.setLimit(column.id, lim || undefined);
                    hidePopover(e.currentTarget);
                  }}
                >
                  <span>{lim ? `${lim} cards` : 'No limit'}</span>
                  {current && <Check size={15} className={styles.menuEnd} aria-hidden="true" />}
                </button>
              );
            })}
          </>
        ) : sub === 'sort' ? (
          <>
            <button type="button" className={styles.menuBack} onClick={() => setSub(null)}>
              <ArrowLeft size={14} aria-hidden="true" /> Sort cards by
            </button>
            {SORTS.map((item) => (
              <button
                key={item.value}
                type="button"
                onClick={(e) => {
                  actions.sort(column.id, item.value);
                  hidePopover(e.currentTarget);
                }}
              >
                <span>{item.label}</span>
              </button>
            ))}
          </>
        ) : sub === 'moveAll' ? (
          <>
            <button type="button" className={styles.menuBack} onClick={() => setSub(null)}>
              <ArrowLeft size={14} aria-hidden="true" /> Move all cards to
            </button>
            {others.map((other, idx) => {
              const h = columnHue(other, idx);
              return (
                <button
                  key={other.id}
                  type="button"
                  onClick={(e) => {
                    actions.moveAllCards(column.id, other.id);
                    hidePopover(e.currentTarget);
                  }}
                >
                  <span className={styles.swatch} style={{ background: HUES[h].pale, borderColor: HUES[h].dot }} />
                  <span>{other.label}</span>
                </button>
              );
            })}
          </>
        ) : (
          <>
            <button
              type="button"
              onClick={(e) => {
                hidePopover(e.currentTarget);
                onRename();
              }}
            >
              <Pencil size={15} aria-hidden="true" />
              <span>Rename</span>
            </button>
            <button type="button" onClick={() => setSub('hue')}>
              <Palette size={15} aria-hidden="true" />
              <span>Colour</span>
              <span className={styles.menuEnd}>›</span>
            </button>
            <button type="button" onClick={() => setSub('limit')}>
              <Flag size={15} aria-hidden="true" />
              <span>Limit{column.limit ? ` (${column.limit})` : ''}</span>
              <span className={styles.menuEnd}>›</span>
            </button>
            {cardCount > 1 && !finishes && (
              <button type="button" onClick={() => setSub('sort')}>
                <ArrowUpDown size={15} aria-hidden="true" />
                <span>Sort</span>
                <span className={styles.menuEnd}>›</span>
              </button>
            )}
            <hr className={styles.menuRule} />
            {index > 0 && (
              <button
                type="button"
                onClick={(e) => {
                  actions.move(column.id, -1);
                  hidePopover(e.currentTarget);
                }}
              >
                <ArrowLeft size={15} aria-hidden="true" />
                <span>Move left</span>
              </button>
            )}
            {index < count - 1 && (
              <button
                type="button"
                onClick={(e) => {
                  actions.move(column.id, 1);
                  hidePopover(e.currentTarget);
                }}
              >
                <ArrowRight size={15} aria-hidden="true" />
                <span>Move right</span>
              </button>
            )}
            {cardCount > 0 && others.length > 0 && (
              <button type="button" onClick={() => setSub('moveAll')}>
                <FolderInput size={15} aria-hidden="true" />
                <span>Move all cards</span>
                <span className={styles.menuEnd}>›</span>
              </button>
            )}
            <button
              type="button"
              onClick={(e) => {
                actions.toggleFinishes(column.id);
                hidePopover(e.currentTarget);
              }}
            >
              <CheckCircle2 size={15} aria-hidden="true" />
              <span>{finishes ? 'Stop finishing cards' : 'Cards here are finished'}</span>
            </button>
            <button
              type="button"
              onClick={(e) => {
                hidePopover(e.currentTarget);
                onCollapse();
              }}
            >
              <PanelLeftClose size={15} aria-hidden="true" />
              <span>Fold</span>
            </button>
            <hr className={styles.menuRule} />
            {cardCount > 0 && (
              <button
                type="button"
                onClick={(e) => {
                  actions.archiveAllCards(column.id);
                  hidePopover(e.currentTarget);
                }}
              >
                <Archive size={15} aria-hidden="true" />
                <span>Archive all cards</span>
              </button>
            )}
            {count > 1 && (
              <button
                type="button"
                data-danger=""
                onClick={(e) => {
                  actions.remove(column.id);
                  hidePopover(e.currentTarget);
                }}
              >
                <Trash2 size={15} aria-hidden="true" />
                <span>Delete</span>
              </button>
            )}
          </>
        )}
      </div>
    </>
  );
}

/** Phone column options bottom sheet. */
export function ColumnSheet({
  column,
  columns,
  index,
  count,
  cardCount,
  actions,
  isNew,
  onClose,
}: ControlsProps & {
  isNew: boolean;
  onClose: () => void;
}) {
  const [renaming, setRenaming] = useState(isNew);
  const activeHue = columnHue(column, index);
  const finishes = isFinishingColumn(column);
  const others = columns.filter((c) => c.id !== column.id);

  return (
    <Sheet label={`${column.label} options`} phone onClose={onClose}>
      {(close) => (
        <div className={styles.sheetBody}>
          {renaming ? (
            <ColumnName
              column={column}
              className={styles.nameField}
              onRename={actions.rename}
              onDone={() => setRenaming(false)}
            />
          ) : (
            <h2 className={styles.sheetTitle}>{column.label}</h2>
          )}

          <div className={styles.hueRow} role="radiogroup" aria-label="Column colour">
            {HUE_LIST.map((hue) => (
              <button
                key={hue}
                type="button"
                role="radio"
                aria-checked={activeHue === hue}
                aria-label={HUES[hue].label}
                className={styles.huePill}
                data-active={activeHue === hue || undefined}
                style={hueStyle(hue) as React.CSSProperties}
                onClick={() => actions.setHue(column.id, hue)}
              >
                <i />
                <span>{HUES[hue].label}</span>
              </button>
            ))}
          </div>

          <div className={styles.limitRow} role="group" aria-label="Card limit">
            <span className={styles.fieldLabel}>Card limit</span>
            <div className={styles.pillStrip}>
              {LIMITS.map((lim) => (
                <button
                  key={lim}
                  type="button"
                  data-active={(column.limit ?? 0) === lim || undefined}
                  onClick={() => actions.setLimit(column.id, lim || undefined)}
                >
                  {lim ? `${lim}` : 'None'}
                </button>
              ))}
            </div>
          </div>

          <div className={styles.actions}>
            <button type="button" onClick={() => setRenaming(true)}>
              <Pencil size={20} aria-hidden="true" />
              Rename
            </button>
            <button type="button" onClick={() => actions.toggleFinishes(column.id)}>
              <CheckCircle2 size={20} aria-hidden="true" />
              {finishes ? 'Stop finishing cards' : 'Cards here are finished'}
            </button>
            {cardCount > 1 &&
              !finishes &&
              SORTS.slice(0, 3).map((s) => (
                <button
                  key={s.value}
                  type="button"
                  onClick={() => {
                    actions.sort(column.id, s.value);
                    close();
                  }}
                >
                  <ArrowUpDown size={20} aria-hidden="true" />
                  Sort by {s.label.toLowerCase()}
                </button>
              ))}
            {index > 0 && (
              <button type="button" onClick={() => actions.move(column.id, -1)}>
                <ArrowLeft size={20} aria-hidden="true" />
                Move left
              </button>
            )}
            {index < count - 1 && (
              <button type="button" onClick={() => actions.move(column.id, 1)}>
                <ArrowRight size={20} aria-hidden="true" />
                Move right
              </button>
            )}
            {cardCount > 0 &&
              others.map((other) => (
                <button
                  key={other.id}
                  type="button"
                  onClick={() => {
                    actions.moveAllCards(column.id, other.id);
                    close();
                  }}
                >
                  <FolderInput size={20} aria-hidden="true" />
                  Move all cards to {other.label}
                </button>
              ))}
            {cardCount > 0 && (
              <button
                type="button"
                onClick={() => {
                  actions.archiveAllCards(column.id);
                  close();
                }}
              >
                <Archive size={20} aria-hidden="true" />
                Archive all cards
              </button>
            )}
            {count > 1 && (
              <button
                type="button"
                data-danger=""
                onClick={() => {
                  actions.remove(column.id);
                  close();
                }}
              >
                <Trash2 size={20} aria-hidden="true" />
                Delete column
              </button>
            )}
          </div>
        </div>
      )}
    </Sheet>
  );
}
