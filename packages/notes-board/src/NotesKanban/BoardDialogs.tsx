'use client';
import { useLayoutEffect, useRef, useState } from 'react';
import { Plus, RotateCcw, Trash2, X } from 'lucide-react';
import {
  HUES,
  HUE_LIST,
  hueStyle,
  newId,
  type BoardLabel,
  type Card,
  type CardId,
  type Column,
  type Hue,
} from './board';
import styles from './NotesKanban.module.css';

function ModalFrame({
  title,
  subtitle,
  onClose,
  children,
}: {
  title: string;
  subtitle?: string;
  onClose: () => void;
  children: React.ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);

  useLayoutEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (!dialog.open) dialog.showModal();
  }, []);

  return (
    <dialog
      ref={ref}
      className={styles.modalDialog}
      aria-label={title}
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onKeyDown={(e) => {
        if (e.key === 'Escape') {
          e.preventDefault();
          onClose();
        }
      }}
      onClick={(e) => {
        if (e.target === ref.current) onClose();
      }}
    >
      <div className={styles.modalBox}>
        <header className={styles.modalHead}>
          <div>
            <h2>{title}</h2>
            {subtitle && <p>{subtitle}</p>}
          </div>
          <button type="button" className={styles.icon} aria-label="Close" onClick={onClose}>
            <X size={18} aria-hidden="true" />
          </button>
        </header>
        {children}
      </div>
    </dialog>
  );
}

/** Real label manager: add, rename, recolour, or remove board labels. */
export function LabelsModal({
  labels,
  onChange,
  onDeleteLabel,
  onClose,
}: {
  labels: BoardLabel[];
  onChange: (next: BoardLabel[]) => void;
  onDeleteLabel: (id: string) => void;
  onClose: () => void;
}) {
  const [newName, setNewName] = useState('');
  const [newHue, setNewHue] = useState<Hue>('teal');

  const add = () => {
    const trimmed = newName.trim();
    if (!trimmed) return;
    onChange([...labels, { id: newId('lbl'), name: trimmed, hue: newHue }]);
    setNewName('');
  };

  return (
    <ModalFrame
      title="Labels"
      subtitle="Every label carries both colour and words so nothing relies on colour alone."
      onClose={onClose}
    >
      <div className={styles.labelManagerList}>
        {labels.length === 0 && <p className={styles.mutedHint}>No labels yet. Add your first one below.</p>}
        {labels.map((label) => (
          <div key={label.id} className={styles.labelEditRow}>
            <span
              className={styles.labelChip}
              style={hueStyle(label.hue) as React.CSSProperties}
            >
              {label.name}
            </span>
            <input
              type="text"
              data-composite-input=""
              className={styles.inlineInput}
              aria-label={`Label name ${label.name}`}
              value={label.name}
              onChange={(e) => {
                const val = e.target.value;
                onChange(labels.map((l) => (l.id === label.id ? { ...l, name: val || l.name } : l)));
              }}
            />
            <div className={styles.miniHuePicker} role="group" aria-label={`Colour for ${label.name}`}>
              {HUE_LIST.map((hue) => (
                <button
                  key={hue}
                  type="button"
                  aria-label={HUES[hue].label}
                  data-active={label.hue === hue || undefined}
                  style={{ background: HUES[hue].dot }}
                  onClick={() =>
                    onChange(labels.map((l) => (l.id === label.id ? { ...l, hue } : l)))
                  }
                />
              ))}
            </div>
            <button
              type="button"
              className={styles.icon}
              data-danger=""
              aria-label={`Delete label ${label.name}`}
              onClick={() => onDeleteLabel(label.id)}
            >
              <Trash2 size={15} aria-hidden="true" />
            </button>
          </div>
        ))}
      </div>

      <div className={styles.labelCreateBar}>
        <input
          type="text"
          data-composite-input=""
          className={styles.inlineInput}
          aria-label="New label name"
          placeholder="New label name"
          value={newName}
          onChange={(e) => setNewName(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.nativeEvent.isComposing) {
              e.preventDefault();
              add();
            }
          }}
        />
        <div className={styles.miniHuePicker} role="group" aria-label="New label colour">
          {HUE_LIST.map((hue) => (
            <button
              key={hue}
              type="button"
              aria-label={HUES[hue].label}
              data-active={newHue === hue || undefined}
              style={{ background: HUES[hue].dot }}
              onClick={() => setNewHue(hue)}
            />
          ))}
        </div>
        <button type="button" className={styles.done} onClick={add}>
          <Plus size={15} aria-hidden="true" /> Add
        </button>
      </div>
    </ModalFrame>
  );
}

/** Real archive viewer: search archived cards, bring back, or delete permanently. */
export function ArchiveModal({
  cards,
  columns,
  onRestore,
  onDeleteForever,
  onClose,
}: {
  cards: Card[];
  columns: Column[];
  onRestore: (id: CardId) => void;
  onDeleteForever: (id: CardId) => void;
  onClose: () => void;
}) {
  const [query, setQuery] = useState('');
  const colNames = new Map(columns.map((c) => [c.id, c.label]));
  const archived = cards
    .filter((c) => Boolean(c.archivedAt))
    .filter(
      (c) =>
        !query.trim() ||
        `${c.label ?? ''} ${c.description ?? ''}`.toLowerCase().includes(query.trim().toLowerCase()),
    )
    .sort((a, b) => (b.archivedAt ?? '').localeCompare(a.archivedAt ?? ''));

  return (
    <ModalFrame
      title="Archive"
      subtitle="Nothing is lost when archived. Search old cards and bring them back whenever needed."
      onClose={onClose}
    >
      <input
        type="search"
        data-composite-input=""
        className={styles.modalSearch}
        aria-label="Search archived cards"
        placeholder="Find in archive…"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
      />
      <div className={styles.archiveList}>
        {archived.length === 0 ? (
          <p className={styles.mutedHint}>
            {query.trim() ? 'No archived cards match that search.' : 'No archived cards right now.'}
          </p>
        ) : (
          archived.map((card) => (
            <div key={card.id} className={styles.archiveRow}>
              <div className={styles.archiveInfo}>
                <strong>{card.label?.trim() || 'Untitled'}</strong>
                <small>
                  From {colNames.get(card.column) ?? 'deleted column'}
                  {card.archivedAt ? ` · ${card.archivedAt.slice(0, 10)}` : ''}
                </small>
              </div>
              <button
                type="button"
                className={styles.barBtn}
                onClick={() => onRestore(card.id)}
              >
                <RotateCcw size={14} aria-hidden="true" />
                Bring back
              </button>
              <button
                type="button"
                className={styles.icon}
                data-danger=""
                aria-label={`Delete ${card.label || 'card'} forever`}
                onClick={() => onDeleteForever(card.id)}
              >
                <Trash2 size={15} aria-hidden="true" />
              </button>
            </div>
          ))
        )}
      </div>
    </ModalFrame>
  );
}

const SHORTCUTS: [string, string][] = [
  ['New card', 'N'],
  ['Open card', 'Enter'],
  ['Peek card', 'Space'],
  ['Work on it now', 'W'],
  ['Move to column', 'M'],
  ['Next column', '>'],
  ['Previous column', '<'],
  ['Move card', 'Alt + Arrows'],
  ['Labels menu', 'L'],
  ['Toggle label', '1 to 5'],
  ['Due day', 'D'],
  ['Length', 'T'],
  ['Priority', 'P'],
  ['Pick card', 'X'],
  ['Copy card', 'Ctrl D'],
  ['Archive card', 'C'],
  ['Filter', 'F'],
  ['Display', 'V'],
  ['Undo', 'Ctrl Z'],
  ['Walk the cards', 'Arrows'],
];

export function ShortcutsModal({ onClose }: { onClose: () => void }) {
  return (
    <ModalFrame
      title="Keyboard shortcuts"
      subtitle="Point at or focus a card and press a key — no need to open it first."
      onClose={onClose}
    >
      <div className={styles.shortcutGrid}>
        {SHORTCUTS.map(([action, key]) => (
          <div key={action} className={styles.shortcutRow}>
            <span>{action}</span>
            <kbd>{key}</kbd>
          </div>
        ))}
      </div>
    </ModalFrame>
  );
}
