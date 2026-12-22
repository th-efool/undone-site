'use client';
import { useId, type ReactNode } from 'react';
import { ChevronDown, Trash2, X } from 'lucide-react';
import {
  DEFAULT_PRIORITY,
  DEFAULT_TYPE,
  PRIORITIES,
  dueDay,
  formatDue,
  type Card,
  type Column,
} from './board';
import { Sheet } from './Sheet';
import styles from './NotesKanban.module.css';

const TYPES = ['Task', 'Audit', 'Research', 'Bug'];

interface CardEditorProps {
  card: Card;
  columns: Column[];
  phone: boolean;
  onChange: (changes: Partial<Card>) => void;
  onMove: (column: string) => void;
  onDelete: () => void;
  onClose: () => void;
}

function Choice({
  label,
  options,
  value,
  onChange,
}: {
  label: string;
  options: { value: string; label: string }[];
  value: string;
  onChange: (value: string) => void;
}) {
  const name = useId();
  return (
    <fieldset className={styles.choice}>
      <legend>{label}</legend>
      <div>
        {options.map((option) => (
          <label key={option.value}>
            <input
              type="radio"
              name={name}
              checked={option.value === value}
              onChange={() => onChange(option.value)}
            />
            <span>{option.label}</span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}

/** A quiet "label ... value" line with a native control laid over it. */
function Row({
  label,
  value,
  action,
  children,
}: {
  label: string;
  value: string;
  action?: ReactNode;
  children: ReactNode;
}) {
  return (
    <div className={styles.row}>
      <label>
        <span>{label}</span>
        <span className={styles.rowValue}>
          {value}
          {!action && (
            <ChevronDown
              size={16}
              aria-hidden="true"
            />
          )}
        </span>
        {children}
      </label>
      {action}
    </div>
  );
}

/** Every change is saved as it happens, so closing in any way keeps what was typed. */
export function CardEditor({
  card,
  columns,
  phone,
  onChange,
  onMove,
  onDelete,
  onClose,
}: CardEditorProps) {
  const day = dueDay(card);
  const type = card.type || DEFAULT_TYPE;
  const setDay = (deadline: string) => onChange({ deadline, dueDate: undefined });

  return (
    <Sheet
      label="Card details"
      phone={phone}
      onClose={onClose}
    >
      {(close) => (
        <>
          <div className={styles.sheetBody}>
            <textarea
              className={styles.titleField}
              data-composite-input=""
              data-autofocus={phone ? undefined : ''}
              aria-label="Title"
              placeholder="Title"
              rows={1}
              enterKeyHint="done"
              value={card.label ?? ''}
              onChange={(event) => onChange({ label: event.target.value.replace(/\n/g, ' ') })}
              onKeyDown={(event) => {
                if (event.key !== 'Enter' || event.nativeEvent.isComposing) return;
                event.preventDefault();
                close();
              }}
            />
            <textarea
              className={styles.notesField}
              data-composite-input=""
              aria-label="Notes"
              placeholder="Add notes"
              rows={1}
              value={card.description ?? ''}
              onChange={(event) => onChange({ description: event.target.value })}
            />
            <Choice
              label="Column"
              options={columns.map(({ id, label }) => ({ value: id, label }))}
              value={card.column}
              onChange={onMove}
            />
            <Choice
              label="Priority"
              options={PRIORITIES}
              value={card.priority ?? DEFAULT_PRIORITY}
              onChange={(priority) => onChange({ priority })}
            />
            <div className={styles.rows}>
              <Row
                label="Due"
                value={formatDue(day)?.label ?? 'No date'}
                action={
                  day && (
                    <button
                      type="button"
                      className={styles.icon}
                      aria-label="Remove due date"
                      onClick={() => setDay('')}
                    >
                      <X size={18} />
                    </button>
                  )
                }
              >
                <input
                  type="date"
                  data-composite-input=""
                  value={day}
                  onChange={(event) => setDay(event.target.value)}
                  onClick={(event) => event.currentTarget.showPicker?.()}
                />
              </Row>
              <Row
                label="Type"
                value={type}
              >
                <select
                  data-composite-input=""
                  value={type}
                  onChange={(event) => onChange({ type: event.target.value })}
                >
                  {(TYPES.includes(type) ? TYPES : [type, ...TYPES]).map((option) => (
                    <option key={option}>{option}</option>
                  ))}
                </select>
              </Row>
            </div>
          </div>
          <footer className={styles.sheetFooter}>
            <button
              type="button"
              className={styles.delete}
              onClick={onDelete}
            >
              <Trash2
                size={18}
                aria-hidden="true"
              />
              Delete
            </button>
            <button
              type="button"
              className={styles.done}
              onClick={close}
            >
              Done
            </button>
          </footer>
        </>
      )}
    </Sheet>
  );
}
