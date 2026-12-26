'use client';
import { memo, type KeyboardEvent, type PointerEvent } from 'react';
import { DEFAULT_PRIORITY, DEFAULT_TYPE, PRIORITIES, dueDay, formatDue, type Card } from './board';
import styles from './NotesKanban.module.css';

interface KanbanCardProps {
  card: Card;
  open: boolean;
  lifted: boolean;
  onOpen: (card: Card) => void;
  /** Both are missing on a board that is only read. */
  onPointerDown?: (event: PointerEvent<HTMLElement>) => void;
  onKeyDown?: (event: KeyboardEvent<HTMLElement>, card: Card) => void;
}

/** Shows only what someone chose for this card: defaults and "updated today" say nothing. */
export const KanbanCard = memo(function KanbanCard({
  card,
  open,
  lifted,
  onOpen,
  onPointerDown,
  onKeyDown,
}: KanbanCardProps) {
  const due = formatDue(dueDay(card));
  const priority =
    card.priority !== DEFAULT_PRIORITY && PRIORITIES.find(({ value }) => value === card.priority);
  const type = card.type && card.type !== DEFAULT_TYPE ? card.type : null;
  const steps = card.checklists ?? [];

  return (
    <li
      data-card={card.id}
      data-lifted={lifted || undefined}
    >
      <button
        type="button"
        className={styles.card}
        data-open={open || undefined}
        aria-keyshortcuts={onKeyDown && 'Alt+ArrowUp Alt+ArrowDown Alt+ArrowLeft Alt+ArrowRight'}
        onClick={() => onOpen(card)}
        onPointerDown={onPointerDown}
        onKeyDown={onKeyDown && ((event) => onKeyDown(event, card))}
      >
        {card.cover && (
          <img
            className={styles.cover}
            src={card.cover}
            alt=""
            draggable={false}
          />
        )}
        <span
          className={styles.cardTitle}
          data-empty={!card.label?.trim() || undefined}
        >
          {card.label?.trim() || 'Untitled'}
        </span>
        {card.description?.trim() && (
          <span className={styles.cardNotes}>{card.description.trim()}</span>
        )}
        {(priority || due || type || steps.length > 0) && (
          <span className={styles.meta}>
            {priority && (
              <span data-strong={priority.value !== 'low' || undefined}>{priority.label}</span>
            )}
            {due && <span data-overdue={due.overdue || undefined}>{due.label}</span>}
            {type && <span>{type}</span>}
            {steps.length > 0 && (
              <span>
                {steps.filter((step) => step.completed).length} of {steps.length}
              </span>
            )}
          </span>
        )}
      </button>
    </li>
  );
});
