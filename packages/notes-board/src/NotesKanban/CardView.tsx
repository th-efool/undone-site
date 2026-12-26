'use client';
import { dueDay, formatDue, type Card } from './board';
import { Sheet } from './Sheet';
import styles from './NotesKanban.module.css';

/** A card of a board that is only read. */
export function CardView({ card, phone, onClose }: { card: Card; phone: boolean; onClose: () => void }) {
  const title = card.label?.trim() || 'Untitled';
  const due = formatDue(dueDay(card));
  const steps = (card.checklists ?? []) as { id: string; text: string; completed: boolean }[];
  return (
    <Sheet
      label={title}
      phone={phone}
      onClose={onClose}
    >
      {(close) => (
        <>
          <div className={`${styles.sheetBody} ${styles.view}`}>
            <h2>{title}</h2>
            {due && <p>Due {due.label}</p>}
            {card.description?.trim() && <p>{card.description.trim()}</p>}
            {steps.map((step) => (
              <label key={step.id}>
                <input
                  type="checkbox"
                  checked={step.completed}
                  disabled
                />
                {step.text}
              </label>
            ))}
          </div>
          <footer className={styles.sheetFooter}>
            <button
              type="button"
              className={styles.done}
              onClick={close}
            >
              Close
            </button>
          </footer>
        </>
      )}
    </Sheet>
  );
}
