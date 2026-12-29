'use client';
import {
  DEFAULT_PRIORITY,
  PRIORITIES,
  dueDay,
  formatDue,
  formatLength,
  hueStyle,
  type BoardLabel,
  type Card,
  type CustomFieldDef,
} from './board';
import { renderMarkdownBlock } from './CardEditor';
import { Sheet } from './Sheet';
import styles from './NotesKanban.module.css';

/** A card of a board that is only read. */
export function CardView({
  card,
  labels = [],
  customFields = [],
  resolveCoverUrl,
  phone,
  onClose,
}: {
  card: Card;
  labels?: BoardLabel[];
  customFields?: CustomFieldDef[];
  resolveCoverUrl?: (cover: string) => string | undefined;
  phone: boolean;
  onClose: () => void;
}) {
  const title = card.label?.trim() || 'Untitled';
  const due = formatDue(dueDay(card));
  const steps = (card.checklists ?? []) as { id: string; text: string; completed: boolean }[];
  const cardLabels = (card.labelIds ?? [])
    .map((id) => labels.find((l) => l.id === id))
    .filter((l): l is BoardLabel => Boolean(l));
  const priority =
    card.priority && card.priority !== DEFAULT_PRIORITY
      ? PRIORITIES.find((p) => p.value === card.priority)
      : null;
  const coverSrc = card.cover ? (resolveCoverUrl ? resolveCoverUrl(card.cover) : card.cover) : undefined;

  return (
    <Sheet label={title} phone={phone} onClose={onClose}>
      {(close) => (
        <>
          <div className={`${styles.sheetBody} ${styles.view}`}>
            {coverSrc && <img src={coverSrc} alt="" className={styles.panelCover} />}
            {cardLabels.length > 0 && (
              <div className={styles.labelRow}>
                {cardLabels.map((lab) => (
                  <span
                    key={lab.id}
                    className={styles.labelChip}
                    style={hueStyle(lab.hue) as React.CSSProperties}
                  >
                    {lab.name}
                  </span>
                ))}
              </div>
            )}
            <h2>{title}</h2>
            {(due || card.minutes || priority) && (
              <p className={styles.viewMeta}>
                {[
                  priority && `${priority.label} priority`,
                  due && `Due ${due.label}`,
                  card.minutes && formatLength(card.minutes),
                ]
                  .filter(Boolean)
                  .join(' · ')}
              </p>
            )}
            {card.description?.trim() && (
              <div className={styles.viewMarkdown}>{renderMarkdownBlock(card.description.trim())}</div>
            )}
            {steps.map((step) => (
              <label key={step.id}>
                <input type="checkbox" checked={step.completed} disabled />
                {step.text}
              </label>
            ))}
            {customFields
              .filter((f) => card.fields?.[f.id] !== undefined && card.fields?.[f.id] !== '')
              .map((f) => (
                <p key={f.id}>
                  <strong>{f.name}:</strong>{' '}
                  {f.kind === 'checkbox' ? (card.fields?.[f.id] ? 'Yes' : 'No') : String(card.fields?.[f.id])}
                </p>
              ))}
          </div>
          <footer className={styles.sheetFooter}>
            <button type="button" className={styles.done} onClick={close}>
              Close
            </button>
          </footer>
        </>
      )}
    </Sheet>
  );
}
