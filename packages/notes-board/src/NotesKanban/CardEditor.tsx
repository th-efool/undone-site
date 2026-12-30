'use client';
import { useId, useRef, useState } from 'react';
import {
  Archive,
  Calendar,
  CalendarPlus,
  Check,
  Clock,
  Copy,
  Download,
  ExternalLink,
  FileText,
  Image as ImageIcon,
  Paperclip,
  Pause,
  Play,
  Plus,
  Repeat,
  Tag,
  Trash2,
  X,
  History as HistoryIcon,
} from 'lucide-react';
import {
  DEFAULT_PRIORITY,
  DEFAULT_TYPE,
  PRIORITIES,
  appendHistory,
  columnHue,
  dueDay,
  formatDue,
  formatLength,
  hueStyle,
  isFinishingColumn,
  newId,
  type AttachmentItem,
  type BoardLabel,
  type Card,
  type ChecklistItem,
  type Column,
  type CustomFieldDef,
  type RepeatKind,
} from './board';
import { readTask } from '../NotesTiles/when';
import { Sheet } from './Sheet';
import { COVER_PRESETS } from './importExport';
import styles from './NotesKanban.module.css';

const TYPES = ['Task', 'Audit', 'Research', 'Bug'];
const LENGTH_PRESETS = [15, 30, 45, 60, 90, 120];
const REPEAT_OPTIONS: { value: '' | RepeatKind; label: string }[] = [
  { value: '', label: 'Never' },
  { value: 'daily', label: 'Every day' },
  { value: 'weekly', label: 'Every week' },
  { value: 'monthly', label: 'Every month' },
  { value: 'revision', label: 'Revise in 1, 3, 7, 21 days' },
];

export interface LinkedNoteOption {
  id: string;
  title: string;
}

export interface CalendarLinks {
  googleUrl: (card: Card) => string;
  outlookUrl: (card: Card) => string;
  downloadIcs: (card: Card) => void;
  exportBoardIcs?: (cards: Card[], boardName: string) => string;
}

interface CardEditorProps {
  card: Card;
  columns: Column[];
  labels?: BoardLabel[];
  customFields?: CustomFieldDef[];
  otherNotes?: LinkedNoteOption[];
  phone: boolean;
  focusActive?: boolean;
  focusCountdown?: string;
  /** How long cards really take here against the guess, once that is known. */
  pace?: number | null;
  /** Each open step becomes a card right below this one. */
  onStepsToCards?: () => void;
  resolveAssetUrl?: (refOrHash: string) => string | undefined;
  calendarLinks?: CalendarLinks;
  onChange: (changes: Partial<Card>, logMessage?: string) => void;
  onMove: (column: string) => void;
  onCopy?: () => void;
  onArchive?: () => void;
  onDelete: () => void;
  onToggleFocus?: () => void;
  onManageLabels?: () => void;
  onOpenNote?: (noteId: string) => void;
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

/** Lightweight safe Markdown renderer for previewing notes (links, bold, italic, code, lists). */
export function renderMarkdownBlock(md: string) {
  const lines = md.split(/\r?\n/);
  return lines.map((line, idx) => {
    const trimmed = line.trim();
    if (!trimmed) return <br key={idx} />;
    const parts: React.ReactNode[] = [];
    const tokenRegex = /(\*\*[^*]+\*\*|`[^`]+`|\[[^\]]+\]\(https?:\/\/[^)\s]+\)|https?:\/\/[^\s]+)/g;
    let last = 0;
    let match: RegExpExecArray | null;
    while ((match = tokenRegex.exec(line)) !== null) {
      if (match.index > last) parts.push(line.slice(last, match.index));
      const tok = match[0];
      if (tok.startsWith('**') && tok.endsWith('**')) {
        parts.push(<strong key={`${idx}-${match.index}`}>{tok.slice(2, -2)}</strong>);
      } else if (tok.startsWith('`') && tok.endsWith('`')) {
        parts.push(<code key={`${idx}-${match.index}`} className={styles.inlineCode}>{tok.slice(1, -1)}</code>);
      } else if (tok.startsWith('[')) {
        const m = /^\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)$/.exec(tok);
        if (m) {
          parts.push(
            <a key={`${idx}-${match.index}`} href={m[2]} target="_blank" rel="noopener noreferrer">
              {m[1]}
            </a>,
          );
        } else {
          parts.push(tok);
        }
      } else {
        parts.push(
          <a key={`${idx}-${match.index}`} href={tok} target="_blank" rel="noopener noreferrer">
            {tok}
          </a>,
        );
      }
      last = match.index + tok.length;
    }
    if (last < line.length) parts.push(line.slice(last));
    return (
      <p key={idx} className={styles.mdLine}>
        {parts}
      </p>
    );
  });
}

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(file);
  });
}

/** Every change is saved as it happens, so closing in any way keeps what was typed. */
export function CardEditor({
  card,
  columns,
  labels = [],
  customFields = [],
  otherNotes = [],
  phone,
  focusActive = false,
  focusCountdown,
  pace = null,
  resolveAssetUrl,
  calendarLinks,
  onChange,
  onMove,
  onStepsToCards,
  onCopy,
  onArchive,
  onDelete,
  onToggleFocus,
  onManageLabels,
  onOpenNote,
  onClose,
}: CardEditorProps) {
  const [newStep, setNewStep] = useState('');
  const [previewMd, setPreviewMd] = useState(false);
  const [linkingNote, setLinkingNote] = useState(false);
  const [pickingCover, setPickingCover] = useState(false);
  const coverInputRef = useRef<HTMLInputElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const day = dueDay(card);
  const type = card.type || DEFAULT_TYPE;
  const steps: ChecklistItem[] = (card.checklists ?? []) as ChecklistItem[];
  const doneSteps = steps.filter((s) => s.completed).length;
  const cardLabelIds = card.labelIds ?? [];
  const attachments: AttachmentItem[] = (card.attachments ?? []) as AttachmentItem[];
  const linkedNoteIds = card.noteIds ?? [];
  const currentColIdx = columns.findIndex((c) => c.id === card.column);
  const currentCol = columns[currentColIdx] ?? columns[0];
  const colStyle = currentCol ? (hueStyle(columnHue(currentCol, Math.max(0, currentColIdx))) as React.CSSProperties) : undefined;
  const betterGuess =
    pace && (pace >= 1.2 || pace <= 0.8) && card.minutes && !card.guessMinutes && !isFinishingColumn(currentCol)
      ? Math.max(5, Math.round((card.minutes * pace) / 5) * 5)
      : 0;
  const coverUrl = card.cover ? (resolveAssetUrl ? resolveAssetUrl(card.cover) ?? card.cover : card.cover) : undefined;

  const setDay = (deadline: string) =>
    onChange(
      { deadline: deadline || undefined, dueDate: deadline || undefined },
      deadline ? `Due ${formatDue(deadline)?.label ?? deadline}` : 'Cleared due date',
    );

  const toggleLabel = (id: string) => {
    const has = cardLabelIds.includes(id);
    const next = has ? cardLabelIds.filter((x) => x !== id) : [...cardLabelIds, id];
    const labName = labels.find((l) => l.id === id)?.name ?? 'label';
    onChange({ labelIds: next }, `${has ? 'Removed' : 'Added'} label ${labName}`);
  };

  const addStepsFromText = (raw: string) => {
    const lines = raw
      .split(/\r?\n/)
      .map((l) => l.replace(/^\s*[-*•]\s*(?:\[[ xX]\]\s*)?/, '').trim())
      .filter(Boolean);
    if (!lines.length) return;
    const added: ChecklistItem[] = lines.map((text) => ({
      id: newId('step'),
      text,
      completed: false,
    }));
    onChange({ checklists: [...steps, ...added] });
    setNewStep('');
  };

  const hasMarkdownSyntax = Boolean(card.description && /(\*\*|`|https?:\/\/|\[.+\]\()/.test(card.description));

  return (
    <Sheet label="Card details" phone={phone} onClose={onClose}>
      {(close) => (
        <>
          <header className={styles.panelHeader}>
            {currentCol && (
              <span className={styles.panelColBadge} style={colStyle}>
                {currentCol.label}
              </span>
            )}
            <span className={styles.spacer} />
            {onCopy && (
              <button
                type="button"
                className={styles.icon}
                aria-label="Copy card"
                title="Copy card"
                onClick={onCopy}
              >
                <Copy size={16} aria-hidden="true" />
              </button>
            )}
            {onArchive && (
              <button
                type="button"
                className={styles.icon}
                aria-label="Archive card"
                title="Archive card"
                onClick={() => {
                  onArchive();
                  close();
                }}
              >
                <Archive size={16} aria-hidden="true" />
              </button>
            )}
            <button
              type="button"
              className={styles.icon}
              aria-label="Close"
              title="Close"
              onClick={close}
            >
              <X size={18} aria-hidden="true" />
            </button>
          </header>

          <div className={styles.sheetBody}>
            {coverUrl && (
              <div className={styles.panelCoverWrap}>
                <img src={coverUrl} alt="" className={styles.panelCover} />
                <button
                  type="button"
                  className={styles.coverRemoveBtn}
                  aria-label="Remove cover picture"
                  onClick={() => onChange({ cover: undefined }, 'Removed cover picture')}
                >
                  <X size={14} aria-hidden="true" /> Remove cover
                </button>
              </div>
            )}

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

            {onToggleFocus && (
              <button
                type="button"
                className={styles.workNowBtn}
                data-running={focusActive || undefined}
                onClick={onToggleFocus}
              >
                {focusActive ? <Pause size={17} aria-hidden="true" /> : <Play size={17} aria-hidden="true" />}
                <span>
                  {focusActive
                    ? `Stop the timer${focusCountdown ? ` (${focusCountdown})` : ''}`
                    : 'Work on this now'}
                </span>
              </button>
            )}

            {/* Labels */}
            {(labels.length > 0 || onManageLabels) && (
              <div className={styles.panelSection}>
                <div className={styles.sectionHeader}>
                  <span className={styles.fieldLabel}>
                    <Tag size={13} aria-hidden="true" /> Labels
                  </span>
                  {onManageLabels && (
                    <button type="button" className={styles.textLink} onClick={onManageLabels}>
                      Edit labels
                    </button>
                  )}
                </div>
                <div className={styles.labelToggleRow}>
                  {labels.map((lab) => {
                    const active = cardLabelIds.includes(lab.id);
                    return (
                      <button
                        key={lab.id}
                        type="button"
                        aria-pressed={active}
                        className={styles.labelToggle}
                        data-active={active || undefined}
                        style={hueStyle(lab.hue) as React.CSSProperties}
                        onClick={() => toggleLabel(lab.id)}
                      >
                        {active && <Check size={12} strokeWidth={2.75} aria-hidden="true" />}
                        <span>{lab.name}</span>
                      </button>
                    );
                  })}
                  {labels.length === 0 && onManageLabels && (
                    <button type="button" className={styles.softActionBtn} onClick={onManageLabels}>
                      <Plus size={14} aria-hidden="true" /> Add labels
                    </button>
                  )}
                </div>
              </div>
            )}

            {/* Notes (Markdown supported) */}
            <div className={styles.panelSection}>
              <div className={styles.sectionHeader}>
                <span className={styles.fieldLabel}>Notes</span>
                {hasMarkdownSyntax && (
                  <button
                    type="button"
                    className={styles.textLink}
                    onClick={() => setPreviewMd((v) => !v)}
                  >
                    {previewMd ? 'Edit' : 'Preview'}
                  </button>
                )}
              </div>
              {previewMd && card.description?.trim() ? (
                <div
                  className={styles.markdownPreview}
                  onClick={(e) => {
                    if (!(e.target as HTMLElement).closest('a')) setPreviewMd(false);
                  }}
                >
                  {renderMarkdownBlock(card.description)}
                </div>
              ) : (
                <textarea
                  className={styles.notesField}
                  data-composite-input=""
                  aria-label="Notes"
                  placeholder="Write anything. Markdown works."
                  rows={2}
                  value={card.description ?? ''}
                  onChange={(event) => onChange({ description: event.target.value })}
                />
              )}
            </div>

            {/* Steps / Checklist */}
            <div className={styles.panelSection}>
              <div className={styles.sectionHeader}>
                <span className={styles.fieldLabel}>
                  Steps {steps.length > 0 ? `(${doneSteps} of ${steps.length})` : ''}
                </span>
                {onStepsToCards && doneSteps < steps.length && (
                  <button type="button" className={styles.textLink} onClick={onStepsToCards}>
                    Turn into cards
                  </button>
                )}
              </div>
              {steps.length > 0 && (
                <div className={styles.stepProgress} aria-hidden="true">
                  <i style={{ width: `${Math.round((doneSteps / steps.length) * 100)}%` }} />
                </div>
              )}
              {steps.map((step) => (
                <div key={step.id} className={styles.stepRow} data-done={step.completed || undefined}>
                  <button
                    type="button"
                    role="checkbox"
                    aria-checked={step.completed}
                    aria-label={`Tick ${step.text}`}
                    className={styles.stepCheck}
                    data-checked={step.completed || undefined}
                    onClick={() =>
                      onChange({
                        checklists: steps.map((s) =>
                          s.id === step.id ? { ...s, completed: !s.completed } : s,
                        ),
                      })
                    }
                  >
                    {step.completed && <Check size={12} strokeWidth={2.75} aria-hidden="true" />}
                  </button>
                  <input
                    type="text"
                    data-composite-input=""
                    aria-label={`Step: ${step.text}`}
                    value={step.text}
                    onChange={(e) =>
                      onChange({
                        checklists: steps.map((s) =>
                          s.id === step.id ? { ...s, text: e.target.value } : s,
                        ),
                      })
                    }
                  />
                  <button
                    type="button"
                    className={styles.icon}
                    aria-label={`Remove step ${step.text}`}
                    onClick={() =>
                      onChange({ checklists: steps.filter((s) => s.id !== step.id) })
                    }
                  >
                    <X size={14} aria-hidden="true" />
                  </button>
                </div>
              ))}
              <input
                type="text"
                data-composite-input=""
                className={styles.addStepInput}
                aria-label="Add a step"
                placeholder="Add a step"
                value={newStep}
                onChange={(e) => setNewStep(e.target.value)}
                onPaste={(e) => {
                  const pasted = e.clipboardData.getData('text');
                  if (pasted.includes('\n')) {
                    e.preventDefault();
                    addStepsFromText(pasted);
                  }
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.nativeEvent.isComposing && newStep.trim()) {
                    e.preventDefault();
                    addStepsFromText(newStep);
                  }
                }}
              />
            </div>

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
              onChange={(priority) => onChange({ priority }, `Priority set to ${priority}`)}
            />

            {/* Time, Due, Repeat & Type */}
            <div className={styles.rows}>
              <div className={styles.row}>
                <label>
                  <span className={styles.rowIconLabel}>
                    <Calendar size={15} aria-hidden="true" /> Due
                  </span>
                  <span className={styles.rowValue}>{formatDue(day)?.label ?? 'No date'}</span>
                  <input
                    type="date"
                    data-composite-input=""
                    aria-label="Due date"
                    value={day}
                    onChange={(event) => setDay(event.target.value)}
                    onClick={(event) => event.currentTarget.showPicker?.()}
                  />
                </label>
                {day && (
                  <button
                    type="button"
                    className={styles.icon}
                    aria-label="Remove due date"
                    onClick={() => setDay('')}
                  >
                    <X size={16} />
                  </button>
                )}
              </div>

              <div className={styles.row}>
                <label>
                  <span className={styles.rowIconLabel}>
                    <Clock size={15} aria-hidden="true" /> Length
                  </span>
                  <span className={styles.rowValue}>
                    {card.minutes
                      ? `${card.spentMinutes ? `${formatLength(card.spentMinutes)} of ` : ''}${formatLength(card.minutes)}`
                      : card.spentMinutes
                        ? `${formatLength(card.spentMinutes)} spent`
                        : 'Not set'}
                  </span>
                  <select
                    data-composite-input=""
                    aria-label="Estimated length"
                    value={card.minutes ?? 0}
                    onChange={(e) => {
                      const val = Number(e.target.value);
                      onChange(
                        { minutes: val > 0 ? val : undefined, guessMinutes: undefined },
                        val > 0 ? `Length set to ${formatLength(val)}` : 'Cleared length',
                      );
                    }}
                  >
                    <option value={0}>Not set</option>
                    {[...new Set([...LENGTH_PRESETS, ...(card.minutes ? [card.minutes] : [])])]
                      .sort((a, b) => a - b)
                      .map((m) => (
                        <option key={m} value={m}>
                          {formatLength(m)}
                        </option>
                      ))}
                  </select>
                </label>
              </div>
              {Boolean(card.spentMinutes) && (
                <div className={styles.row}>
                  <label>
                    <span className={styles.rowIconLabel}>
                      <HistoryIcon size={15} aria-hidden="true" /> Worked
                    </span>
                    <input
                      key={card.spentMinutes}
                      type="text"
                      data-composite-input=""
                      className={styles.workedInput}
                      aria-label="Time worked"
                      title="Type it like 1h 20m"
                      defaultValue={formatLength(card.spentMinutes)}
                      onKeyDown={(event) => {
                        if (event.key === 'Enter') event.currentTarget.blur();
                      }}
                      onBlur={(event) => {
                        const text = event.currentTarget.value.trim();
                        const minutes = /^\d+$/.test(text) ? Number(text) : text ? readTask(text).minutes : 0;
                        if (minutes === null || minutes > 6000) {
                          event.currentTarget.value = formatLength(card.spentMinutes);
                        } else if (minutes !== card.spentMinutes) {
                          onChange(
                            { spentMinutes: minutes || undefined },
                            minutes ? `Time worked set to ${formatLength(minutes)}` : 'Cleared time worked',
                          );
                        }
                      }}
                    />
                  </label>
                </div>
              )}
              {Boolean(betterGuess) && (
                <p className={styles.paceHint}>
                  <span>
                    Your cards usually take {Number(pace!.toFixed(1))} times your guess.
                  </span>
                  <button
                    type="button"
                    className={styles.textLink}
                    onClick={() =>
                      onChange(
                        { minutes: betterGuess, guessMinutes: card.minutes },
                        `Length set to ${formatLength(betterGuess)}`,
                      )
                    }
                  >
                    Use {formatLength(betterGuess)}
                  </button>
                </p>
              )}

              <div className={styles.row}>
                <label>
                  <span className={styles.rowIconLabel}>
                    <Calendar size={15} aria-hidden="true" /> Planned for
                  </span>
                  <span className={styles.rowValue}>
                    {card.plannedAt
                      ? `${formatDue(card.plannedAt.slice(0, 10))?.label ?? card.plannedAt.slice(0, 10)}${card.plannedAt.includes('T') ? `, ${card.plannedAt.slice(11, 16)}` : ''}`
                      : 'Not planned'}
                  </span>
                  <input
                    type="datetime-local"
                    data-composite-input=""
                    aria-label="Planned time"
                    value={card.plannedAt ? card.plannedAt.slice(0, 16) : ''}
                    onChange={(e) =>
                      onChange(
                        { plannedAt: e.target.value || undefined },
                        e.target.value ? `Planned for ${e.target.value.replace('T', ' ')}` : 'Cleared planned time',
                      )
                    }
                    onClick={(event) => event.currentTarget.showPicker?.()}
                  />
                </label>
                {card.plannedAt && (
                  <button
                    type="button"
                    className={styles.icon}
                    aria-label="Clear planned time"
                    onClick={() => onChange({ plannedAt: undefined }, 'Cleared planned time')}
                  >
                    <X size={16} />
                  </button>
                )}
              </div>

              <div className={styles.row}>
                <label>
                  <span className={styles.rowIconLabel}>
                    <Repeat size={15} aria-hidden="true" /> Repeats
                  </span>
                  <span className={styles.rowValue}>
                    {REPEAT_OPTIONS.find((o) => o.value === (card.repeat ?? ''))?.label ?? 'Never'}
                  </span>
                  <select
                    data-composite-input=""
                    aria-label="Repeat schedule"
                    value={card.repeat ?? ''}
                    onChange={(e) => {
                      const rep = (e.target.value || undefined) as RepeatKind | undefined;
                      onChange(
                        { repeat: rep, ...(rep === 'revision' ? { revisionStep: card.revisionStep ?? 0 } : {}) },
                        rep ? `Repeats: ${rep}` : 'Stopped repeating',
                      );
                    }}
                  >
                    {REPEAT_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </label>
              </div>

              <div className={styles.row}>
                <label>
                  <span>Type</span>
                  <span className={styles.rowValue}>{type}</span>
                  <select
                    data-composite-input=""
                    aria-label="Type"
                    value={type}
                    onChange={(event) => onChange({ type: event.target.value })}
                  >
                    {(TYPES.includes(type) ? TYPES : [type, ...TYPES]).map((option) => (
                      <option key={option}>{option}</option>
                    ))}
                  </select>
                </label>
              </div>
            </div>

            {/* Custom Fields (when defined on board) */}
            {customFields.length > 0 && (
              <div className={styles.panelSection}>
                <span className={styles.fieldLabel}>Fields</span>
                <div className={styles.customFieldsGrid}>
                  {customFields.map((field) => {
                    const val = card.fields?.[field.id];
                    const setField = (nextVal: string | number | boolean | undefined) => {
                      const nextFields = { ...(card.fields ?? {}) };
                      if (nextVal === undefined || nextVal === '') delete nextFields[field.id];
                      else nextFields[field.id] = nextVal;
                      onChange({ fields: Object.keys(nextFields).length ? nextFields : undefined });
                    };
                    return (
                      <div key={field.id} className={styles.customFieldRow}>
                        <label htmlFor={`cf-${field.id}`}>{field.name}</label>
                        {field.kind === 'checkbox' ? (
                          <input
                            id={`cf-${field.id}`}
                            type="checkbox"
                            checked={Boolean(val)}
                            onChange={(e) => setField(e.target.checked)}
                          />
                        ) : field.kind === 'select' ? (
                          <select
                            id={`cf-${field.id}`}
                            value={String(val ?? '')}
                            onChange={(e) => setField(e.target.value || undefined)}
                          >
                            <option value="">—</option>
                            {(field.options ?? []).map((opt) => (
                              <option key={opt} value={opt}>
                                {opt}
                              </option>
                            ))}
                          </select>
                        ) : (
                          <input
                            id={`cf-${field.id}`}
                            type={field.kind === 'number' ? 'number' : field.kind === 'date' ? 'date' : 'text'}
                            data-composite-input=""
                            value={val === undefined ? '' : String(val)}
                            onChange={(e) =>
                              setField(
                                field.kind === 'number'
                                  ? e.target.value === ''
                                    ? undefined
                                    : Number(e.target.value)
                                  : e.target.value || undefined,
                              )
                            }
                          />
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Calendar Links (when card has a due day or planned time) */}
            {calendarLinks && (day || card.plannedAt) && (
              <div className={styles.panelSection}>
                <span className={styles.fieldLabel}>Add to calendar</span>
                <div className={styles.mediaActionsRow}>
                  <a
                    href={calendarLinks.googleUrl(card)}
                    target="_blank"
                    rel="noopener noreferrer"
                    className={styles.softActionBtn}
                  >
                    <CalendarPlus size={14} aria-hidden="true" /> Google
                  </a>
                  <a
                    href={calendarLinks.outlookUrl(card)}
                    target="_blank"
                    rel="noopener noreferrer"
                    className={styles.softActionBtn}
                  >
                    <CalendarPlus size={14} aria-hidden="true" /> Outlook
                  </a>
                  <button
                    type="button"
                    className={styles.softActionBtn}
                    onClick={() => calendarLinks.downloadIcs(card)}
                  >
                    <Download size={14} aria-hidden="true" /> .ics file
                  </button>
                </div>
              </div>
            )}

            {/* Pictures, files and linked notes */}
            <div className={styles.panelSection}>
              <span className={styles.fieldLabel}>Pictures, files and notes</span>
              <div className={styles.mediaActionsRow}>
                <input
                  ref={coverInputRef}
                  type="file"
                  accept="image/*"
                  hidden
                  onChange={async (e) => {
                    const file = e.target.files?.[0];
                    e.target.value = '';
                    if (!file) return;
                    const dataUrl = await readFileAsDataUrl(file);
                    onChange({ cover: dataUrl }, 'Added cover picture');
                  }}
                />
                <button
                  type="button"
                  className={styles.softActionBtn}
                  onClick={() => setPickingCover((v) => !v)}
                >
                  <ImageIcon size={14} aria-hidden="true" /> Cover
                </button>

                <input
                  ref={fileInputRef}
                  type="file"
                  multiple
                  hidden
                  onChange={async (e) => {
                    const files = [...(e.target.files ?? [])];
                    e.target.value = '';
                    if (!files.length) return;
                    const uploaded: AttachmentItem[] = await Promise.all(
                      files.map(async (f) => ({
                        id: newId('att'),
                        name: f.name,
                        size: f.size,
                        hash: '',
                        mimeType: f.type || 'application/octet-stream',
                        dataUrl: await readFileAsDataUrl(f),
                      })),
                    );
                    onChange(
                      { attachments: [...attachments, ...uploaded] },
                      `Attached ${uploaded.map((u) => u.name).join(', ')}`,
                    );
                  }}
                />
                <button
                  type="button"
                  className={styles.softActionBtn}
                  onClick={() => fileInputRef.current?.click()}
                >
                  <Paperclip size={14} aria-hidden="true" /> Add file
                </button>

                {otherNotes.length > 0 && (
                  <button
                    type="button"
                    className={styles.softActionBtn}
                    onClick={() => setLinkingNote((v) => !v)}
                  >
                    <FileText size={14} aria-hidden="true" /> Link a note
                  </button>
                )}
              </div>

              {pickingCover && (
                <div className={styles.coverPresetBox}>
                  {COVER_PRESETS.map((preset) => (
                    <button
                      key={preset.name}
                      type="button"
                      className={styles.coverPresetBtn}
                      aria-label={preset.name}
                      onClick={() => {
                        onChange({ cover: preset.dataUrl }, `Set cover: ${preset.name}`);
                        setPickingCover(false);
                      }}
                    >
                      <img src={preset.dataUrl} alt="" />
                      <span>{preset.name}</span>
                    </button>
                  ))}
                  <button
                    type="button"
                    className={styles.softActionBtn}
                    onClick={() => {
                      setPickingCover(false);
                      coverInputRef.current?.click();
                    }}
                  >
                    <ImageIcon size={14} aria-hidden="true" /> Upload picture…
                  </button>
                </div>
              )}

              {linkingNote && otherNotes.length > 0 && (
                <div className={styles.notePickerBox}>
                  {otherNotes.map((n) => {
                    const linked = linkedNoteIds.includes(n.id);
                    return (
                      <button
                        key={n.id}
                        type="button"
                        className={styles.notePickerItem}
                        onClick={() => {
                          const next = linked
                            ? linkedNoteIds.filter((x) => x !== n.id)
                            : [...linkedNoteIds, n.id];
                          onChange(
                            { noteIds: next.length ? next : undefined },
                            linked ? `Unlinked ${n.title}` : `Linked ${n.title}`,
                          );
                        }}
                      >
                        <FileText size={14} aria-hidden="true" />
                        <span>{n.title || 'Untitled note'}</span>
                        {linked && <Check size={14} className={styles.menuEnd} aria-hidden="true" />}
                      </button>
                    );
                  })}
                </div>
              )}

              {attachments.length > 0 && (
                <div className={styles.attachmentList}>
                  {attachments.map((att) => {
                    const url = att.dataUrl || (att.hash && resolveAssetUrl ? resolveAssetUrl(att.hash) : undefined);
                    return (
                      <div key={att.id} className={styles.attachmentRow}>
                        <Paperclip size={14} aria-hidden="true" />
                        {url ? (
                          <a href={url} download={att.name} className={styles.attachmentName}>
                            {att.name}
                          </a>
                        ) : (
                          <span className={styles.attachmentName}>{att.name}</span>
                        )}
                        <small>{Math.max(1, Math.round(att.size / 1024))} KB</small>
                        <button
                          type="button"
                          className={styles.icon}
                          aria-label={`Remove file ${att.name}`}
                          onClick={() =>
                            onChange(
                              { attachments: attachments.filter((x) => x.id !== att.id) },
                              `Removed file ${att.name}`,
                            )
                          }
                        >
                          <X size={14} aria-hidden="true" />
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}

              {linkedNoteIds.length > 0 && (
                <div className={styles.attachmentList}>
                  {linkedNoteIds.map((nid) => {
                    const target = otherNotes.find((n) => n.id === nid);
                    return (
                      <div key={nid} className={styles.attachmentRow}>
                        <FileText size={14} aria-hidden="true" />
                        <button
                          type="button"
                          className={styles.attachmentLinkBtn}
                          onClick={() => onOpenNote?.(nid)}
                        >
                          {target?.title || 'Linked note'}
                          {onOpenNote && <ExternalLink size={12} aria-hidden="true" />}
                        </button>
                        <button
                          type="button"
                          className={styles.icon}
                          aria-label="Unlink note"
                          onClick={() =>
                            onChange({
                              noteIds: linkedNoteIds.filter((x) => x !== nid),
                            })
                          }
                        >
                          <X size={14} aria-hidden="true" />
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* History */}
            {card.history && card.history.length > 0 && (
              <div className={styles.panelSection}>
                <span className={styles.fieldLabel}>What happened</span>
                <div className={styles.historyList}>
                  {[...card.history].reverse().slice(0, 15).map((item, idx) => (
                    <div key={`${item.at}-${idx}`} className={styles.historyRow}>
                      <span>{item.text}</span>
                      {item.at && <small>{item.at.slice(0, 10)}</small>}
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>

          <footer className={styles.sheetFooter}>
            <button type="button" className={styles.delete} onClick={onDelete}>
              <Trash2 size={16} aria-hidden="true" />
              Delete
            </button>
            <button type="button" className={styles.done} onClick={close}>
              Done
            </button>
          </footer>
        </>
      )}
    </Sheet>
  );
}

export { appendHistory };
