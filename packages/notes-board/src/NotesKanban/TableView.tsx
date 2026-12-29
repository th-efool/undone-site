'use client';
import { useMemo, useState, type CSSProperties, type MouseEvent } from 'react';
import { Check } from 'lucide-react';
import {
  DEFAULT_PRIORITY,
  PRIORITIES,
  columnHue,
  dueDay,
  formatDue,
  formatLength,
  hueStyle,
  isFinishingColumn,
  priorityRank,
  type BoardLabel,
  type Card,
  type Column,
  type CustomFieldDef,
} from './board';
import type { MenuAnchor } from './FloatingMenu';
import styles from './NotesKanban.module.css';

export type TableSortKey = 'title' | 'column' | 'label' | 'due' | 'length' | 'priority' | `cf:${string}`;

interface TableViewProps {
  cards: Card[];
  columns: Column[];
  labelsMap: ReadonlyMap<string, BoardLabel>;
  customFields?: readonly CustomFieldDef[];
  selectedIds: ReadonlySet<string>;
  hasFinishingCol: boolean;
  phone: boolean;
  isReadOnly: boolean;
  onOpenCard: (card: Card, event?: MouseEvent<HTMLElement>) => void;
  onToggleDone?: (card: Card) => void;
  onCardMenu?: (card: Card, anchor: MenuAnchor) => void;
}

export function TableView({
  cards,
  columns,
  labelsMap,
  customFields = [],
  selectedIds,
  hasFinishingCol,
  phone,
  isReadOnly,
  onOpenCard,
  onToggleDone,
  onCardMenu,
}: TableViewProps) {
  const [sort, setSort] = useState<{ key: TableSortKey; dir: 1 | -1 }>({ key: 'due', dir: 1 });

  const colOrder = useMemo(() => new Map(columns.map((c, idx) => [c.id, idx])), [columns]);
  const colMap = useMemo(() => new Map(columns.map((c) => [c.id, c])), [columns]);

  const toggleSort = (key: TableSortKey) => {
    setSort((prev) => (prev.key === key ? { key, dir: prev.dir === 1 ? -1 : 1 } : { key, dir: 1 }));
  };

  const sorted = useMemo(() => {
    const valOf = (c: Card): string | number => {
      if (sort.key === 'title') return (c.label ?? '').toLowerCase();
      if (sort.key === 'column') return colOrder.get(c.column) ?? 999;
      if (sort.key === 'label') {
        const firstId = c.labelIds?.[0];
        return firstId ? (labelsMap.get(firstId)?.name.toLowerCase() ?? '~') : '~';
      }
      if (sort.key === 'due') return dueDay(c) || '9999-99-99';
      if (sort.key === 'length') return -(c.minutes ?? 0);
      if (sort.key === 'priority') return -priorityRank(c.priority);
      if (sort.key.startsWith('cf:')) {
        const cfId = sort.key.slice(3);
        const v = c.fields?.[cfId];
        return v === undefined ? '~' : typeof v === 'number' ? -v : String(v).toLowerCase();
      }
      return 0;
    };
    return [...cards].sort((a, b) => {
      const va = valOf(a);
      const vb = valOf(b);
      if (va === vb) return 0;
      return (va > vb ? 1 : -1) * sort.dir;
    });
  }, [cards, colOrder, labelsMap, sort]);

  /* ── PHONE: Native Thumb-Friendly Sortable List View ── */
  if (phone) {
    return (
      <div className={styles.phoneListView}>
        <div className={styles.phoneSortBar} role="group" aria-label="Sort cards">
          {(
            [
              ['due', 'Due'],
              ['priority', 'Priority'],
              ['column', 'Column'],
              ['length', 'Length'],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              data-active={sort.key === key || undefined}
              onClick={() => toggleSort(key)}
            >
              {label}
              {sort.key === key ? (sort.dir > 0 ? ' ↓' : ' ↑') : ''}
            </button>
          ))}
        </div>
        <div className={styles.phoneListScroll}>
          {sorted.length === 0 ? (
            <p className={styles.empty}>No cards to show.</p>
          ) : (
            sorted.map((card, idx) => {
              const col = colMap.get(card.column);
              const cIdx = colOrder.get(card.column) ?? 0;
              const fin = isFinishingColumn(col);
              const due = !fin ? formatDue(dueDay(card)) : null;
              const cardLabels = (card.labelIds ?? [])
                .map((id) => labelsMap.get(id))
                .filter((l): l is BoardLabel => Boolean(l));
              return (
                <div
                  key={card.id}
                  className={styles.phoneListRow}
                  data-deferred={idx >= 30 ? '' : undefined}
                  data-done={fin || undefined}
                >
                  {!isReadOnly && hasFinishingCol && onToggleDone && (
                    <button
                      type="button"
                      role="checkbox"
                      aria-checked={fin}
                      aria-label={fin ? `Mark ${card.label || 'card'} not done` : `Finish ${card.label || 'card'}`}
                      className={styles.stepCheck}
                      data-checked={fin || undefined}
                      onClick={() => onToggleDone(card)}
                    >
                      {fin && <Check size={12} strokeWidth={2.75} />}
                    </button>
                  )}
                  <button
                    type="button"
                    className={styles.phoneListMain}
                    onClick={(e) => onOpenCard(card, e)}
                  >
                    <strong className={styles.phoneListTitle}>{card.label || 'Untitled'}</strong>
                    <span className={styles.phoneListSub}>
                      {col && (
                        <span
                          className={styles.tableColPill}
                          style={hueStyle(columnHue(col, cIdx)) as CSSProperties}
                        >
                          {col.label}
                        </span>
                      )}
                      {cardLabels.map((l) => (
                        <span
                          key={l.id}
                          className={styles.labelChip}
                          style={hueStyle(l.hue) as CSSProperties}
                        >
                          {l.name}
                        </span>
                      ))}
                      {due && (
                        <span className={due.overdue ? styles.overdueText : undefined}>
                          {due.label}
                        </span>
                      )}
                      {card.minutes ? <span>{formatLength(card.minutes)}</span> : null}
                    </span>
                  </button>
                </div>
              );
            })
          )}
        </div>
      </div>
    );
  }

  /* ── DESKTOP: Full Sortable Table View ── */
  const headers: [TableSortKey, string][] = [
    ['title', 'Card'],
    ['column', 'Column'],
    ['label', 'Labels'],
    ['due', 'Due'],
    ['length', 'Length'],
    ['priority', 'Priority'],
    ...customFields.map((cf): [TableSortKey, string] => [`cf:${cf.id}`, cf.name]),
  ];

  return (
    <div className={styles.tableWrap}>
      <table className={styles.boardTable}>
        <thead>
          <tr>
            {headers.map(([key, label]) => (
              <th key={key}>
                <button type="button" onClick={() => toggleSort(key)}>
                  {label}
                  {sort.key === key ? (sort.dir > 0 ? ' ↓' : ' ↑') : ''}
                </button>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {sorted.length === 0 ? (
            <tr>
              <td colSpan={headers.length} className={styles.empty}>
                No cards match right now.
              </td>
            </tr>
          ) : (
            sorted.map((card, idx) => {
              const col = colMap.get(card.column);
              const cIdx = colOrder.get(card.column) ?? 0;
              const fin = isFinishingColumn(col);
              const due = formatDue(dueDay(card));
              const pri =
                card.priority && card.priority !== DEFAULT_PRIORITY
                  ? PRIORITIES.find((p) => p.value === card.priority)
                  : null;
              const cardLabels = (card.labelIds ?? [])
                .map((id) => labelsMap.get(id))
                .filter((l): l is BoardLabel => Boolean(l));
              const selected = selectedIds.has(String(card.id));

              return (
                <tr
                  key={card.id}
                  data-id={card.id}
                  data-selected={selected || undefined}
                  data-done={fin || undefined}
                  data-deferred={idx >= 32 ? '' : undefined}
                  tabIndex={0}
                  onClick={(e) => {
                    if ((e.target as HTMLElement).closest('button[role="checkbox"]')) return;
                    onOpenCard(card, e);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      onOpenCard(card);
                    }
                  }}
                  onContextMenu={
                    onCardMenu
                      ? (e) => {
                          e.preventDefault();
                          onCardMenu(card, { x: e.clientX, y: e.clientY });
                        }
                      : undefined
                  }
                >
                  <td>
                    <div className={styles.tableTitleCell}>
                      {!isReadOnly && hasFinishingCol && onToggleDone && (
                        <button
                          type="button"
                          role="checkbox"
                          aria-checked={fin}
                          aria-label={fin ? `Mark ${card.label || 'card'} not done` : `Finish ${card.label || 'card'}`}
                          className={styles.stepCheck}
                          data-checked={fin || undefined}
                          onClick={(e) => {
                            e.stopPropagation();
                            onToggleDone(card);
                          }}
                        >
                          {fin && <Check size={12} strokeWidth={2.75} />}
                        </button>
                      )}
                      <b>{card.label?.trim() || 'Untitled'}</b>
                    </div>
                  </td>
                  <td>
                    {col ? (
                      <span
                        className={styles.tableColPill}
                        style={hueStyle(columnHue(col, cIdx)) as CSSProperties}
                      >
                        {col.label}
                      </span>
                    ) : (
                      card.column
                    )}
                  </td>
                  <td>
                    <div className={styles.tableLabelsCell}>
                      {cardLabels.map((l) => (
                        <span
                          key={l.id}
                          className={styles.labelChip}
                          style={hueStyle(l.hue) as CSSProperties}
                        >
                          {l.name}
                        </span>
                      ))}
                    </div>
                  </td>
                  <td className={due?.overdue && !fin ? styles.overdueText : undefined}>
                    {due ? due.label : ''}
                  </td>
                  <td>
                    {card.minutes
                      ? `${card.spentMinutes ? `${formatLength(card.spentMinutes)} / ` : ''}${formatLength(card.minutes)}`
                      : card.spentMinutes
                        ? formatLength(card.spentMinutes)
                        : ''}
                  </td>
                  <td className={pri?.value === 'urgent' ? styles.overdueText : undefined}>
                    {pri ? pri.label : ''}
                  </td>
                  {customFields.map((cf) => {
                    const val = card.fields?.[cf.id];
                    return (
                      <td key={cf.id}>
                        {val === undefined
                          ? ''
                          : cf.kind === 'checkbox'
                            ? val
                              ? 'Yes'
                              : ''
                            : String(val)}
                      </td>
                    );
                  })}
                </tr>
              );
            })
          )}
        </tbody>
      </table>
    </div>
  );
}
