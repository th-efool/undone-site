'use client';
import { useCallback, useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { ArrowUp, Plus, X } from 'lucide-react';
import type { BoardLabel } from './board';
import { draftTokens, keepPlain } from './parseQuickCard';
import styles from './NotesKanban.module.css';

/** The title being typed. Leaving the board adds it as a card instead of dropping it. */
function useDraft(onAdd: (rawText: string) => void) {
  const [draft, setDraft] = useState('');
  const latest = useRef({ draft, onAdd });
  latest.current = { draft, onAdd };

  const setDraftValue = useCallback((next: string | ((prev: string) => string)) => {
    setDraft((prev) => {
      const resolved = typeof next === 'function' ? next(prev) : next;
      latest.current.draft = resolved;
      return resolved;
    });
  }, []);

  const submit = useCallback(() => {
    const text = latest.current.draft.trim();
    if (!text) return;
    latest.current.draft = '';
    setDraft('');
    latest.current.onAdd(text);
  }, []);
  useEffect(() => submit, [submit]);

  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key !== 'Enter' || event.shiftKey || event.nativeEvent.isComposing) return;
    event.preventDefault();
    submit();
  };
  return { draft, setDraft: setDraftValue, submit, onKeyDown };
}

/** What the words were read as. Pressing one keeps it as plain words. */
function Understood({
  draft,
  labels,
  className,
  onChange,
}: {
  draft: string;
  labels: readonly BoardLabel[];
  className?: string;
  onChange: (draft: string) => void;
}) {
  const tokens = useMemo(() => draftTokens(draft, labels), [draft, labels]);
  if (!tokens.length) return null;
  return (
    <div className={className} aria-live="polite">
      {tokens.map(({ text, words, at }, index) =>
        at ? (
          <button
            key={`${text}-${index}`}
            type="button"
            title={`Keep “${words}” as words`}
            aria-label={`${text}. Keep “${words}” as words`}
            onPointerDown={(event) => event.preventDefault()}
            onMouseDown={(event) => event.preventDefault()}
            onClick={() => onChange(keepPlain(draft, at))}
          >
            {text}
            <X size={11} aria-hidden="true" />
          </button>
        ) : (
          <span key={text}>{text}</span>
        ),
      )}
    </div>
  );
}

/** Desktop: a quiet row under each column that turns into a card you type or paste many lines into. */
export function AddCardRow({
  column,
  labels = [],
  forceOpen = false,
  onCloseForce,
  onAdd,
}: {
  column: string;
  labels?: readonly BoardLabel[];
  forceOpen?: boolean;
  onCloseForce?: () => void;
  onAdd: (rawText: string) => void;
}) {
  const [localOpen, setLocalOpen] = useState(false);
  const open = localOpen || forceOpen;
  const { draft, setDraft, submit, onKeyDown } = useDraft(onAdd);

  const close = () => {
    setLocalOpen(false);
    onCloseForce?.();
  };

  if (!open) {
    return (
      <button
        type="button"
        className={styles.add}
        aria-label={`Add card to ${column}`}
        onClick={() => setLocalOpen(true)}
      >
        <Plus size={16} aria-hidden="true" />
        Add a card
      </button>
    );
  }
  return (
    <div className={styles.addField}>
      <textarea
        autoFocus
        rows={1}
        data-composite-input=""
        aria-label={`New card in ${column}`}
        placeholder="Card title, or #label friday 90m !"
        value={draft}
        onChange={(event) => setDraft(event.target.value)}
        onBlur={() => {
          submit();
          close();
        }}
        onKeyDown={(event) => {
          if (event.key === 'Escape') {
            event.stopPropagation();
            setDraft('');
            close();
          } else {
            onKeyDown(event);
          }
        }}
      />
      <Understood draft={draft} labels={labels} className={styles.parsedTokens} onChange={setDraft} />
    </div>
  );
}

const QUICK_DAYS = ['today', 'tomorrow', 'friday'];
const QUICK_LENGTHS = ['30m', '45m', '90m'];

/** Phone: thumb-reach bar above the keyboard with tappable day, label and length chips; stays open for the next card. */
export function Composer({
  column,
  hint = `New card in ${column}`,
  labels = [],
  inputRef,
  onAdd,
  onLeave,
}: {
  column: string;
  /** Says where the card will go. */
  hint?: string;
  /** The field was left with nothing in it. */
  onLeave?: () => void;
  labels?: readonly BoardLabel[];
  inputRef?: React.RefObject<HTMLInputElement | null>;
  onAdd: (rawText: string) => void;
}) {
  const { draft, setDraft, submit, onKeyDown } = useDraft(onAdd);
  const [focused, setFocused] = useState(false);

  const appendChip = (token: string) => {
    setDraft((prev) => `${prev.trimEnd()}${prev.trimEnd() ? ' ' : ''}${token} `);
  };

  return (
    <div className={styles.composerWrap}>
      {(focused || draft.trim().length > 0) && (
        <div className={styles.composerChips} aria-label="Quick card details">
          {QUICK_DAYS.map((day) => (
            <button
              key={day}
              type="button"
              onPointerDown={(e) => e.preventDefault()}
              onClick={() => appendChip(day)}
            >
              {day.charAt(0).toUpperCase() + day.slice(1)}
            </button>
          ))}
          {QUICK_LENGTHS.map((len) => (
            <button
              key={len}
              type="button"
              onPointerDown={(e) => e.preventDefault()}
              onClick={() => appendChip(len)}
            >
              {len}
            </button>
          ))}
          {labels.slice(0, 4).map((lab) => (
            <button
              key={lab.id}
              type="button"
              onPointerDown={(e) => e.preventDefault()}
              onClick={() => appendChip(`#${lab.name.split(/\s+/)[0]?.toLowerCase() || lab.id}`)}
            >
              #{lab.name}
            </button>
          ))}
          <button
            type="button"
            onPointerDown={(e) => e.preventDefault()}
            onClick={() => appendChip('!')}
          >
            ! High
          </button>
        </div>
      )}
      <Understood draft={draft} labels={labels} className={styles.composerParsed} onChange={setDraft} />
      <div className={styles.composer}>
        <input
          ref={inputRef}
          data-composite-input=""
          aria-label={hint}
          placeholder={hint}
          enterKeyHint="send"
          autoComplete="off"
          value={draft}
          onFocus={() => setFocused(true)}
          onBlur={() => {
            setFocused(false);
            if (!draft.trim()) onLeave?.();
          }}
          onChange={(event) => setDraft(event.target.value)}
          onKeyDown={onKeyDown}
        />
        {draft.trim() && (
          <button
            type="button"
            aria-label="Add card"
            onPointerDown={(event) => event.preventDefault()}
            onClick={submit}
          >
            <ArrowUp size={21} aria-hidden="true" />
          </button>
        )}
      </div>
    </div>
  );
}
