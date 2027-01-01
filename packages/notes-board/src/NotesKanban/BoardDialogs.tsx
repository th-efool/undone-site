'use client';
import { useLayoutEffect, useRef, useState } from 'react';
import { Plus, RotateCcw, Trash2, Upload, X } from 'lucide-react';
import {
  HUES,
  HUE_LIST,
  examIn,
  formatDue,
  formatLength,
  hueStyle,
  isFinishingColumn,
  lookBack,
  newId,
  toIsoDay,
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
    // The window itself: a ring round the cross says nothing. Keys go on from here.
    if (!dialog.querySelector('[data-autofocus]')) dialog.focus();
  }, []);

  return (
    <dialog
      ref={ref}
      tabIndex={-1}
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
      subtitle="Give one an exam day and it counts down."
      onClose={onClose}
    >
      <div className={styles.labelManagerList}>
        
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
            <label className={styles.examDay} title="Exam day">
              <span>{examIn(label) ? `Exam ${/^\d/.test(examIn(label)) ? 'in ' : ''}${examIn(label)}` : 'Exam day'}</span>
              <input
                type="date"
                aria-label={`Exam day for ${label.name}`}
                value={label.examDay ?? ''}
                onClick={(e) => e.currentTarget.showPicker?.()}
                onChange={(e) =>
                  onChange(
                    labels.map((l) => (l.id === label.id ? { ...l, examDay: e.target.value || undefined } : l)),
                  )
                }
              />
            </label>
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
  const [asking, setAsking] = useState<CardId | null>(null);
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
      onClose={onClose}
    >
      {(archived.length > 0 || query) && <input
        type="search"
        className={styles.modalSearch}
        aria-label="Search archived cards"
        placeholder="Find in archive…"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
      />}
      <div className={styles.archiveList}>
        {archived.length === 0 ? (
          <p className={styles.mutedHint}>
            {query.trim() ? 'No archived cards match that search.' : 'Nothing here. Cards you archive wait here until you bring them back.'}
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
              {asking === card.id ? (
                <button
                  type="button"
                  autoFocus
                  className={styles.dangerBtn}
                  onBlur={() => setAsking(null)}
                  onClick={() => onDeleteForever(card.id)}
                >
                  Delete for good
                </button>
              ) : (
                <button
                  type="button"
                  className={styles.icon}
                  data-danger=""
                  aria-label={`Delete ${card.label || 'card'} forever`}
                  onClick={() => setAsking(card.id)}
                >
                  <Trash2 size={15} aria-hidden="true" />
                </button>
              )}
            </div>
          ))
        )}
      </div>
    </ModalFrame>
  );
}

const SHORTCUTS: [string, [string, string][]][] = [
  ['On a card', [
    ['Open card', 'Enter'],
    ['Peek card', 'Space'],
    ['Work on it now', 'W'],
    ['Labels menu', 'L'],
    ['Toggle label', '1 to 5'],
    ['Due day', 'D'],
    ['Length', 'T'],
    ['Priority', 'P'],
    ['Copy card', 'Ctrl D'],
    ['Archive card', 'C'],
    ['Not now, until a day', 'H'],
  ]],
  ['Moving', [
    ['Move to column', 'M'],
    ['Next column', '>'],
    ['Previous column', '<'],
    ['Move card', 'Alt + Arrows'],
    ['Walk the cards', 'Arrows'],
    ['Pick card', 'X'],
    ['Pick all cards in between', 'Shift click'],
  ]],
  ['Board', [
    ['New card', 'N'],
    ['New card below this one', 'Shift N'],
    ['Paste a list as cards', 'Ctrl V'],
    ['Filter', 'F'],
    ['Display', 'V'],
    ['Undo', 'Ctrl Z'],
    ['Redo', 'Ctrl Shift Z'],
  ]],
  ['By hand', [
    ['Send to the next column', 'Throw it there'],
    ['Put away', 'Drag to Archive below'],
    ['Put back while dragging', 'Esc'],
    ['Move along the board', 'Drag empty space'],
  ]],
];

export function ShortcutsModal({ onClose }: { onClose: () => void }) {
  return (
    <ModalFrame
      title="Keyboard shortcuts"
      subtitle="Point at a card and press a key."
      onClose={onClose}
    >
      <div className={styles.shortcutGrid}>
        {SHORTCUTS.map(([heading, rows]) => (
          <section key={heading}>
            <h3>{heading}</h3>
            {rows.map(([action, key]) => (
              <div key={action} className={styles.shortcutRow}>
                <span>{action}</span>
                <kbd>{key}</kbd>
              </div>
            ))}
          </section>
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

  return (
    <ModalFrame
      title="Automations"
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
              <select
                className={styles.ruleSelect}
                aria-label="Column for the timer"
                value={doingCol?.id}
                onChange={(e) => onChange({ ...automations, doingColumnId: e.target.value })}
              >
                {openCols.map((col) => (
                  <option key={col.id} value={col.id}>
                    {col.label}
                  </option>
                ))}
              </select>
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
            <select
              className={styles.ruleSelect}
              aria-label="Quiet days"
              value={quietDays}
              onChange={(e) => onChange({ ...automations, quietDays: Number(e.target.value) })}
            >
              {[...new Set([7, 14, 21, 30, 60, quietDays])]
                .sort((a, b) => a - b)
                .map((n) => (
                  <option key={n} value={n}>
                    {n} days
                  </option>
                ))}
            </select>{' '}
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
            Archive cards finished more than{' '}
            <select
              className={styles.ruleSelect}
              aria-label="Days before archiving"
              value={automations.archiveDays ?? 30}
              onChange={(e) => onChange({ ...automations, archiveDays: Number(e.target.value) })}
            >
              {[...new Set([7, 14, 30, 60, 90, automations.archiveDays ?? 30])]
                .sort((a, b) => a - b)
                .map((n) => (
                  <option key={n} value={n}>
                    {n} days
                  </option>
                ))}
            </select>{' '}
            ago
          </span>
          <button
            type="button"
            role="switch"
            aria-checked={Boolean(automations.archiveFinished)}
            aria-label="Archive old finished cards"
            className={styles.ruleSwitch}
            data-on={automations.archiveFinished || undefined}
            onClick={() => onChange({ ...automations, archiveFinished: !automations.archiveFinished })}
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

/** What was finished lately. Opened by choice, never by itself, and it does not judge. */
export function LookBackModal({
  cards,
  columns,
  labels,
  onClose,
}: {
  cards: Card[];
  columns: Column[];
  labels: BoardLabel[];
  onClose: () => void;
}) {
  const [days, setDays] = useState(7);
  const back = lookBack(cards, columns, days);
  const longest = back.byLabel[0]?.[1] ?? 1;
  return (
    <ModalFrame title="Look back" onClose={onClose}>
      <div className={styles.pillStrip} role="group" aria-label="How far back">
        {[
          [7, '7 days'],
          [30, '30 days'],
          [90, '90 days'],
        ].map(([value, text]) => (
          <button
            key={value}
            type="button"
            aria-pressed={days === value}
            data-active={days === value || undefined}
            onClick={() => setDays(value as number)}
          >
            {text}
          </button>
        ))}
      </div>
      {!back.finished.length ? (
        <p className={styles.mutedHint}>Nothing finished in this time.</p>
      ) : (
        <>
          <p className={styles.backLine}>
            <strong>{back.finished.length}</strong> finished
            {back.minutes > 0 && (
              <>
                , <strong>{formatLength(back.minutes)}</strong> worked on them
              </>
            )}
          </p>
          {back.guessed > 0 && (
            <p className={styles.backNote}>
              You guessed {formatLength(back.guessed)}, it took {formatLength(back.took)}.
            </p>
          )}
          {back.byLabel.length > 0 && (
            <ul className={styles.backBars} aria-label="Time by label">
              {back.byLabel.map(([id, minutes]) => {
                const label = labels.find((item) => item.id === id);
                return (
                  <li key={id} style={hueStyle(label?.hue) as React.CSSProperties}>
                    <span>{label?.name ?? 'No label'}</span>
                    <span aria-hidden="true">
                      <i style={{ width: `${(minutes / longest) * 100}%` }} />
                    </span>
                    <span>{formatLength(minutes)}</span>
                  </li>
                );
              })}
            </ul>
          )}
          <ul className={styles.backCards} aria-label="Finished cards">
            {back.finished.map((card) => (
              <li key={card.id}>
                <span>{card.label || 'Untitled'}</span>
                <span>{formatDue(toIsoDay(new Date(card.doneAt!)))?.label}</span>
              </li>
            ))}
          </ul>
        </>
      )}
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
          ? 'Your cards stay where they are, and you can undo this.'
          : undefined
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
          <button
            key={tpl.id}
            type="button"
            className={styles.templateCard}
            aria-label={`Use ${tpl.name}`}
            title={tpl.summary}
            onClick={() => {
              onApply(tpl, includeSamples);
              onClose();
            }}
          >
            {/* The board itself, drawn small. */}
            <span className={styles.templateBoard} aria-hidden="true">
              {tpl.columns.map((c, at) => (
                <span key={c.id} style={hueStyle(c.hue) as React.CSSProperties}>
                  {c.label}
                  {Array.from({ length: [2, 3, 2, 1, 2][at % 5]! }, (_, n) => (
                    <i key={n} />
                  ))}
                </span>
              ))}
            </span>
            <strong>{tpl.name}</strong>
            <small>{tpl.summary}</small>
          </button>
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
      setError(err instanceof Error ? err.message : 'This does not look like a Trello export.');
    }
  };

  return (
    <ModalFrame
      title="Bring in from Trello"
      subtitle="In Trello: Menu, Share, Export as JSON. Then bring the file here."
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
          <Upload size={15} aria-hidden="true" /> Choose file
        </button>
        <span>or drop it here</span>
      </div>

      <details className={styles.importPaste}>
        <summary>Paste the text instead</summary>
      <textarea
        className={styles.importTextarea}
        aria-label="Trello export text"
        placeholder="Paste the whole text of the file"
        rows={4}
        value={rawJson}
        onChange={(e) => inspectJson(e.target.value)}
      />
      </details>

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
                <span>Replace this board (you can undo it)</span>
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

const KIND_NAMES: Record<CustomFieldKind, string> = {
  text: 'Text',
  number: 'Number',
  select: 'List',
  checkbox: 'Tick box',
  date: 'Date',
};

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
      subtitle="Something more on every card, like credits or a link."
      onClose={onClose}
    >
      <div className={styles.labelManagerList}>
        {fields.map((f) => (
          <div key={f.id} className={styles.labelEditRow}>
            <input
              type="text"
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
            <span className={styles.cfKindTag}>{KIND_NAMES[f.kind]}</span>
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
            className={styles.inlineInput}
            aria-label="New field name"
            placeholder="New field name"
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
            {Object.entries(KIND_NAMES).map(([value, name]) => (
              <option key={value} value={value}>
                {name}
              </option>
            ))}
          </select>
        </div>
        {kind === 'select' && (
          <input
            type="text"
            className={styles.inlineInput}
            aria-label="List choices"
            placeholder="Choices, with commas between (e.g. ME301, MA202, CS101)"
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
            <span>Show on the card</span>
          </label>
          <button type="button" className={styles.done} onClick={add}>
            <Plus size={15} aria-hidden="true" /> Add field
          </button>
        </div>
      </div>
    </ModalFrame>
  );
}
