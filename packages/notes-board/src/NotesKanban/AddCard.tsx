'use client';
import { useCallback, useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { ArrowUp, Plus } from 'lucide-react';
import styles from './NotesKanban.module.css';

/** The title being typed. Leaving the board adds it as a card instead of dropping it. */
function useDraft(onAdd: (title: string) => void) {
  const [draft, setDraft] = useState('');
  const latest = useRef({ draft, onAdd });
  latest.current = { draft, onAdd };

  const submit = useCallback(() => {
    const title = latest.current.draft.trim();
    if (!title) return;
    latest.current.draft = '';
    setDraft('');
    latest.current.onAdd(title);
  }, []);
  useEffect(() => submit, [submit]);

  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key !== 'Enter' || event.nativeEvent.isComposing) return;
    event.preventDefault();
    submit();
  };
  return { draft, setDraft, submit, onKeyDown };
}

/** Desktop: a quiet row under each column that turns into a card you type into. */
export function AddCardRow({ column, onAdd }: { column: string; onAdd: (title: string) => void }) {
  const [open, setOpen] = useState(false);
  const { draft, setDraft, submit, onKeyDown } = useDraft(onAdd);

  if (!open) {
    return (
      <button
        type="button"
        className={styles.add}
        aria-label={`Add card to ${column}`}
        onClick={() => setOpen(true)}
      >
        <Plus
          size={16}
          aria-hidden="true"
        />
        Add card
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
        placeholder="Card title"
        value={draft}
        onChange={(event) => setDraft(event.target.value.replace(/\n/g, ' '))}
        onBlur={() => {
          submit();
          setOpen(false);
        }}
        onKeyDown={(event) => {
          if (event.key === 'Escape') {
            setDraft('');
            setOpen(false);
          } else onKeyDown(event);
        }}
      />
    </div>
  );
}

/** Phone: one field in thumb reach that adds to the column on screen. */
export function Composer({ column, onAdd }: { column: string; onAdd: (title: string) => void }) {
  const { draft, setDraft, submit, onKeyDown } = useDraft(onAdd);
  return (
    <div className={styles.composer}>
      <input
        data-composite-input=""
        aria-label={`New card in ${column}`}
        placeholder={`New card in ${column}`}
        enterKeyHint="send"
        autoComplete="off"
        value={draft}
        onChange={(event) => setDraft(event.target.value)}
        onKeyDown={onKeyDown}
      />
      {draft.trim() && (
        // Keeps the focus, and so the keyboard, in the field for the next card.
        <button
          type="button"
          aria-label="Add card"
          onPointerDown={(event) => event.preventDefault()}
          onClick={submit}
        >
          <ArrowUp
            size={22}
            aria-hidden="true"
          />
        </button>
      )}
    </div>
  );
}
