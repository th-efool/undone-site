'use client';
import { useLayoutEffect, useRef, useState } from 'react';
import { Plus, RotateCcw, Trash2, Upload, X } from 'lucide-react';
import {
  HUES,
  HUE_LIST,
  hueStyle,
  isFinishingColumn,
  newId,
  type BoardAutomations,
  type BoardLabel,
  type Card,
  type CardId,
  type Column,
  type CustomFieldDef,
  type CustomFieldKind,
  type Hue,
} from './board';
import { parseTrelloExport, type TrelloImportPreview } from './importExport';
import { BOARD_TEMPLATES, type BoardTemplate } from './templates';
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

/** Real Automations dialog: plain sentences with working switches and configurable thresholds. */
export function AutomationsModal({
  automations,
  columns,
  onChange,
  onClose,
}: {
  automations: BoardAutomations;
  columns: Column[];
  onChange: (next: BoardAutomations) => void;
  onClose: () => void;
}) {
  const finishCol = columns.find((c) => isFinishingColumn(c))?.label ?? 'Done';
  const openCols = columns.filter((c) => !isFinishingColumn(c));
  const doingCol =
    openCols.find((c) => c.id === automations.doingColumnId) ??
    openCols.find((c) => c.id === 'doing' || /\b(doing|progress|focus)\b/i.test(c.label)) ??
    openCols[0];
  const quietDays = automations.quietDays ?? 14;
  const moveOnTimer = automations.moveOnTimer !== false;

  const cycleQuietDays = () => {
    const steps = [7, 14, 21, 30];
    const next = steps[(steps.indexOf(quietDays) + 1) % steps.length] ?? 14;
    onChange({ ...automations, quietDays: next });
  };

  return (
    <ModalFrame
      title="Automations"
      subtitle="Turn on what helps. Plain rules, nothing hidden."
      onClose={onClose}
    >
      <div className={styles.rulesList}>
        <div className={styles.ruleRow}>
          <span>
            When a card arrives in <strong>{finishCol}</strong>, tick every step
          </span>
          <button
            type="button"
            role="switch"
            aria-checked={Boolean(automations.tickStepsOnDone)}
            aria-label="Tick every step when done"
            className={styles.ruleSwitch}
            data-on={automations.tickStepsOnDone || undefined}
            onClick={() =>
              onChange({ ...automations, tickStepsOnDone: !automations.tickStepsOnDone })
            }
          />
        </div>

        <div className={styles.ruleRow}>
          <span>
            When I start the timer, move the card to{' '}
            {openCols.length > 1 ? (
              <button
                type="button"
                className={styles.ruleInlineBtn}
                onClick={() => {
                  const curIdx = openCols.findIndex((c) => c.id === doingCol?.id);
                  const nextCol = openCols[(curIdx + 1) % openCols.length];
                  if (nextCol) onChange({ ...automations, doingColumnId: nextCol.id });
                }}
              >
                {doingCol?.label ?? 'Doing'}
              </button>
            ) : (
              <strong>{doingCol?.label ?? 'Doing'}</strong>
            )}
          </span>
          <button
            type="button"
            role="switch"
            aria-checked={moveOnTimer}
            aria-label="Move card when timer starts"
            className={styles.ruleSwitch}
            data-on={moveOnTimer || undefined}
            onClick={() => onChange({ ...automations, moveOnTimer: !moveOnTimer })}
          />
        </div>

        <div className={styles.ruleRow}>
          <span>
            When a card is{' '}
            <button type="button" className={styles.ruleInlineBtn} onClick={cycleQuietDays}>
              {quietDays} days
            </button>{' '}
            quiet, move it to <strong>Ideas</strong>
          </span>
          <button
            type="button"
            role="switch"
            aria-checked={Boolean(automations.moveQuietCards)}
            aria-label="Move quiet cards to Ideas"
            className={styles.ruleSwitch}
            data-on={automations.moveQuietCards || undefined}
            onClick={() =>
              onChange({ ...automations, moveQuietCards: !automations.moveQuietCards })
            }
          />
        </div>

        <div className={styles.ruleRow}>
          <span>
            When a card is done, bring it back to revise after <strong>1, 3, 7 and 21 days</strong>
          </span>
          <button
            type="button"
            role="switch"
            aria-checked={Boolean(automations.spacedRevision)}
            aria-label="Bring finished cards back for revision after 1, 3, 7 and 21 days"
            className={styles.ruleSwitch}
            data-on={automations.spacedRevision || undefined}
            onClick={() =>
              onChange({ ...automations, spacedRevision: !automations.spacedRevision })
            }
          />
        </div>
      </div>
    </ModalFrame>
  );
}

/** Starter Templates dialog: applies real columns, labels, automations, and optional starter cards. */
export function TemplatesModal({
  hasExistingCards,
  onApply,
  onClose,
}: {
  hasExistingCards: boolean;
  onApply: (template: BoardTemplate, includeSamples: boolean) => void;
  onClose: () => void;
}) {
  const [includeSamples, setIncludeSamples] = useState(!hasExistingCards);

  return (
    <ModalFrame
      title="Start from a template"
      subtitle={
        hasExistingCards
          ? 'Your existing cards stay safe and can be undone with Ctrl+Z.'
          : 'Pick a layout for your course, project, paper or exam plan.'
      }
      onClose={onClose}
    >
      <label className={styles.templateSampleToggle}>
        <input
          type="checkbox"
          checked={includeSamples}
          onChange={(e) => setIncludeSamples(e.target.checked)}
        />
        <span>Include example cards</span>
      </label>

      <div className={styles.templateList}>
        {BOARD_TEMPLATES.map((tpl) => (
          <div key={tpl.id} className={styles.templateCard}>
            <div className={styles.templateInfo}>
              <strong>{tpl.name}</strong>
              <p>{tpl.summary}</p>
              <div className={styles.templateColsPreview}>
                {tpl.columns.map((c) => (
                  <span
                    key={c.id}
                    className={styles.labelChip}
                    style={hueStyle(c.hue) as React.CSSProperties}
                  >
                    {c.label}
                  </span>
                ))}
              </div>
            </div>
            <button
              type="button"
              className={styles.done}
              onClick={() => {
                onApply(tpl, includeSamples);
                onClose();
              }}
            >
              Use
            </button>
          </div>
        ))}
      </div>
    </ModalFrame>
  );
}

/** Trello JSON Import modal: drop/pick a Trello `.json` export or paste JSON directly, preview stats, and import. */
export function TrelloImportModal({
  hasExistingCards,
  onImport,
  onClose,
}: {
  hasExistingCards: boolean;
  onImport: (preview: TrelloImportPreview, mode: 'merge' | 'replace') => void;
  onClose: () => void;
}) {
  const [rawJson, setRawJson] = useState('');
  const [error, setError] = useState('');
  const [preview, setPreview] = useState<TrelloImportPreview | null>(null);
  const [mode, setMode] = useState<'merge' | 'replace'>(hasExistingCards ? 'merge' : 'replace');
  const fileRef = useRef<HTMLInputElement>(null);

  const inspectJson = (text: string) => {
    setRawJson(text);
    if (!text.trim()) {
      setPreview(null);
      setError('');
      return;
    }
    try {
      const parsed = parseTrelloExport(text);
      setPreview(parsed);
      setError('');
    } catch (err) {
      setPreview(null);
      setError(err instanceof Error ? err.message : 'Could not read Trello JSON.');
    }
  };

  return (
    <ModalFrame
      title="Bring in from Trello"
      subtitle="In Trello, open Menu → Share → Export JSON, then drop the file or paste it below."
      onClose={onClose}
    >
      <div
        className={styles.dropZone}
        onDragOver={(e) => e.preventDefault()}
        onDrop={async (e) => {
          e.preventDefault();
          const file = e.dataTransfer.files?.[0];
          if (file) inspectJson(await file.text());
        }}
      >
        <input
          ref={fileRef}
          type="file"
          accept=".json,application/json"
          hidden
          onChange={async (e) => {
            const file = e.target.files?.[0];
            e.target.value = '';
            if (file) inspectJson(await file.text());
          }}
        />
        <button
          type="button"
          className={styles.softActionBtn}
          onClick={() => fileRef.current?.click()}
        >
          <Upload size={15} aria-hidden="true" /> Choose Trello .json file
        </button>
        <span>or paste JSON below</span>
      </div>

      <textarea
        className={styles.importTextarea}
        data-composite-input=""
        aria-label="Trello JSON"
        placeholder='{"name":"My Trello Board","lists":[...],"cards":[...]}'
        rows={4}
        value={rawJson}
        onChange={(e) => inspectJson(e.target.value)}
      />

      {error && (
        <p className={styles.importError} role="alert">
          {error}
        </p>
      )}

      {preview && (
        <div className={styles.importPreviewBox}>
          <strong>{preview.boardName}</strong>
          <p>
            {preview.stats.lists} columns · {preview.stats.openCards} active cards
            {preview.stats.archivedCards ? ` · ${preview.stats.archivedCards} archived` : ''}
            {preview.stats.labels ? ` · ${preview.stats.labels} labels` : ''}
            {preview.stats.checklists ? ` · ${preview.stats.checklists} checklists` : ''}
            {preview.stats.customFields ? ` · ${preview.stats.customFields} custom fields` : ''}
          </p>
          {hasExistingCards && (
            <div className={styles.importModeRow}>
              <label>
                <input
                  type="radio"
                  name="trello-mode"
                  checked={mode === 'merge'}
                  onChange={() => setMode('merge')}
                />
                <span>Add alongside existing cards</span>
              </label>
              <label>
                <input
                  type="radio"
                  name="trello-mode"
                  checked={mode === 'replace'}
                  onChange={() => setMode('replace')}
                />
                <span>Replace board (undoable)</span>
              </label>
            </div>
          )}
          <button
            type="button"
            className={styles.done}
            onClick={() => {
              onImport(preview, mode);
              onClose();
            }}
          >
            Bring in {preview.stats.openCards + preview.stats.archivedCards} cards
          </button>
        </div>
      )}
    </ModalFrame>
  );
}

/** Custom Fields manager: add text, number, dropdown, checkbox, or date fields and toggle card-face visibility. */
export function CustomFieldsModal({
  fields,
  onChange,
  onDeleteField,
  onClose,
}: {
  fields: CustomFieldDef[];
  onChange: (next: CustomFieldDef[]) => void;
  onDeleteField: (id: string) => void;
  onClose: () => void;
}) {
  const [name, setName] = useState('');
  const [kind, setKind] = useState<CustomFieldKind>('text');
  const [optionsText, setOptionsText] = useState('');
  const [showOnCard, setShowOnCard] = useState(true);

  const add = () => {
    const trimmed = name.trim();
    if (!trimmed) return;
    const options =
      kind === 'select'
        ? optionsText
            .split(',')
            .map((s) => s.trim())
            .filter(Boolean)
        : undefined;
    onChange([
      ...fields,
      {
        id: newId('cf'),
        name: trimmed,
        kind,
        ...(options?.length ? { options } : {}),
        showOnCard,
      },
    ]);
    setName('');
    setOptionsText('');
  };

  return (
    <ModalFrame
      title="Custom fields"
      subtitle="Add extra fields like Course, Effort, Credits or URL to every card."
      onClose={onClose}
    >
      <div className={styles.labelManagerList}>
        {fields.length === 0 && (
          <p className={styles.mutedHint}>No custom fields yet. Add one below.</p>
        )}
        {fields.map((f) => (
          <div key={f.id} className={styles.labelEditRow}>
            <input
              type="text"
              data-composite-input=""
              className={styles.inlineInput}
              aria-label={`Custom field ${f.name}`}
              value={f.name}
              onChange={(e) =>
                onChange(
                  fields.map((item) =>
                    item.id === f.id ? { ...item, name: e.target.value || item.name } : item,
                  ),
                )
              }
            />
            <span className={styles.cfKindTag}>{f.kind}</span>
            <label className={styles.cfShowToggle}>
              <input
                type="checkbox"
                checked={Boolean(f.showOnCard)}
                onChange={(e) =>
                  onChange(
                    fields.map((item) =>
                      item.id === f.id ? { ...item, showOnCard: e.target.checked } : item,
                    ),
                  )
                }
              />
              <span>On card</span>
            </label>
            <button
              type="button"
              className={styles.icon}
              data-danger=""
              aria-label={`Delete custom field ${f.name}`}
              onClick={() => onDeleteField(f.id)}
            >
              <Trash2 size={15} aria-hidden="true" />
            </button>
          </div>
        ))}
      </div>

      <div className={styles.cfCreateStack}>
        <div className={styles.cfCreateRow}>
          <input
            type="text"
            data-composite-input=""
            className={styles.inlineInput}
            aria-label="New field name"
            placeholder="Field name (e.g. Course, Credits)"
            value={name}
            onChange={(e) => setName(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.nativeEvent.isComposing) {
                e.preventDefault();
                add();
              }
            }}
          />
          <select
            data-composite-input=""
            className={styles.cfKindSelect}
            aria-label="Field type"
            value={kind}
            onChange={(e) => setKind(e.target.value as CustomFieldKind)}
          >
            <option value="text">Text</option>
            <option value="number">Number</option>
            <option value="select">Dropdown</option>
            <option value="checkbox">Checkbox</option>
            <option value="date">Date</option>
          </select>
        </div>
        {kind === 'select' && (
          <input
            type="text"
            data-composite-input=""
            className={styles.inlineInput}
            aria-label="Dropdown options"
            placeholder="Options separated by commas (e.g. ME301, MA202, CS101)"
            value={optionsText}
            onChange={(e) => setOptionsText(e.target.value)}
          />
        )}
        <div className={styles.cfCreateFoot}>
          <label className={styles.cfShowToggle}>
            <input
              type="checkbox"
              checked={showOnCard}
              onChange={(e) => setShowOnCard(e.target.checked)}
            />
            <span>Show value on card face</span>
          </label>
          <button type="button" className={styles.done} onClick={add}>
            <Plus size={15} aria-hidden="true" /> Add field
          </button>
        </div>
      </div>
    </ModalFrame>
  );
}
