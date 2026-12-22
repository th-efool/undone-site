'use client';
import { useId, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  MoreHorizontal,
  PanelLeftClose,
  Pencil,
  Trash2,
} from 'lucide-react';
import type { Column } from './board';
import { Sheet } from './Sheet';
import styles from './NotesKanban.module.css';

export interface ColumnActions {
  rename: (id: string, label: string) => void;
  move: (id: string, step: -1 | 1) => void;
  remove: (id: string) => void;
}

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
  index: number;
  count: number;
  actions: ColumnActions;
}

/** Desktop column menu. The browser's popover gives it Escape, click-away and focus return. */
export function ColumnMenu({
  column,
  index,
  count,
  actions,
  onRename,
  onCollapse,
}: ControlsProps & {
  onRename: () => void;
  onCollapse: () => void;
}) {
  const id = useId();
  const items = [
    { icon: Pencil, label: 'Rename', run: onRename },
    {
      icon: ArrowLeft,
      label: 'Move left',
      run: () => actions.move(column.id, -1),
      off: index === 0,
    },
    {
      icon: ArrowRight,
      label: 'Move right',
      run: () => actions.move(column.id, 1),
      off: index === count - 1,
    },
    { icon: PanelLeftClose, label: 'Collapse', run: onCollapse },
    {
      icon: Trash2,
      label: 'Delete',
      run: () => actions.remove(column.id),
      off: count === 1,
      danger: true,
    },
  ];
  return (
    <>
      <button
        type="button"
        className={styles.icon}
        popoverTarget={id}
        aria-label={`${column.label} options`}
      >
        <MoreHorizontal
          size={18}
          aria-hidden="true"
        />
      </button>
      <div
        id={id}
        popover="auto"
        className={styles.menu}
        onBeforeToggle={(event) => {
          const box = event.currentTarget.previousElementSibling!.getBoundingClientRect();
          event.currentTarget.style.top = `${box.bottom + 4}px`;
          event.currentTarget.style.left = `${Math.max(8, box.right - 184)}px`;
        }}
      >
        {items
          .filter((item) => !item.off)
          .map(({ icon: Icon, label, run, danger }) => (
            <button
              key={label}
              type="button"
              popoverTarget={id}
              popoverTargetAction="hide"
              data-danger={danger || undefined}
              onClick={run}
            >
              <Icon
                size={16}
                aria-hidden="true"
              />
              {label}
            </button>
          ))}
      </div>
    </>
  );
}

/** Phone column options. */
export function ColumnSheet({
  column,
  index,
  count,
  actions,
  isNew,
  onClose,
}: ControlsProps & {
  isNew: boolean;
  onClose: () => void;
}) {
  const [renaming, setRenaming] = useState(isNew);
  return (
    <Sheet
      label={`${column.label} options`}
      phone
      onClose={onClose}
    >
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
          <div className={styles.actions}>
            <button
              type="button"
              onClick={() => setRenaming(true)}
            >
              <Pencil
                size={20}
                aria-hidden="true"
              />
              Rename
            </button>
            {index > 0 && (
              <button
                type="button"
                onClick={() => actions.move(column.id, -1)}
              >
                <ArrowLeft
                  size={20}
                  aria-hidden="true"
                />
                Move left
              </button>
            )}
            {index < count - 1 && (
              <button
                type="button"
                onClick={() => actions.move(column.id, 1)}
              >
                <ArrowRight
                  size={20}
                  aria-hidden="true"
                />
                Move right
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
                <Trash2
                  size={20}
                  aria-hidden="true"
                />
                Delete column
              </button>
            )}
          </div>
        </div>
      )}
    </Sheet>
  );
}
