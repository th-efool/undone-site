'use client';

import { useCallback, useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import '@/packages/notes-board/dist/kanban.css';
import { NotesKanban, type Card, type Column, type NotebookStyleRules } from '@undone/notes-board/kanban';
import { tasksStorageAdapter } from '@/src/client/repositories/tasksStorageAdapter';
import { LocalWorkspace } from '../../personal-workspace/local/facade';
import { pictureIn } from '../../../shared/sharing';
import { downloadIcs, googleLink, outlookLink, toIcs } from '../tasks/calendar';
import type { BoardCard } from '../adapters/kanban.adapter';
import { focusTimer, takeSpent, useCountdown, useFocus, type Focus } from '../tasks/focusTimer';
import { boardCardTaskId, boardTaskTicks, cardToUnifiedTask, syncBoardTasks } from '../tasks/boardTasks';

/** The parts of `useNotes()` a board needs. A shared page hands over only its one note. */
interface BoardNotes {
  userId?: string | null;
  state?: {
    notes: readonly { id: string; notebookId?: string; kanbanColumns?: Column[]; kanbanCards?: Card[] }[];
    notebooks?: readonly { id: string; noteStyle?: NotebookStyleRules }[];
  } | null;
  actions?: { patchNote?: (id: string, patch: { kanbanCards: Card[] }) => unknown };
}

const finishes = (column: Column) => column.finishes ?? /^done$/i.test(column.label.trim());

function FocusCountdownBridge({
  focus,
  onChange,
}: {
  focus: Focus;
  onChange: (text: string) => void;
}) {
  const text = useCountdown(focus);
  useEffect(() => {
    onChange(text);
  }, [text, onChange]);
  return null;
}

export default function KanbanEditorWrapper({
  noteId,
  notes,
  isReadOnly = false,
  theirs = false,
  onOpenNote,
  onOpenNotebookStyle,
}: {
  noteId: string;
  notes: BoardNotes;
  isReadOnly?: boolean;
  /** Somebody else's board that I may change: its cards are not among my tasks, and no timer of mine runs on them. */
  theirs?: boolean;
  onOpenNote?: (id: string) => void;
  onOpenNotebookStyle?: () => void;
}) {
  const userId: string | null = notes?.userId ?? null;
  const notMine = isReadOnly || theirs;
  const getSnapshot = useCallback(() => tasksStorageAdapter.getTasks(userId), [userId]);
  const tasks = useSyncExternalStore(
    tasksStorageAdapter.subscribe,
    getSnapshot,
    tasksStorageAdapter.getServerSnapshot,
  );
  const focus = useFocus();
  const [countdown, setCountdown] = useState('');
  const [assetUrls, setAssetUrls] = useState<ReadonlyMap<string, string>>(() => new Map());

  const note = notes?.state?.notes?.find((n) => n.id === noteId);
  const notebook = notes?.state?.notebooks?.find((nb) => nb.id === note?.notebookId);
  const columns = note?.kanbanColumns ?? [];
  const cards = note?.kanbanCards ?? [];

  const prefix = `page:${noteId}:card:`;
  const activeFocusCardId =
    focus && focus.taskId.startsWith(prefix) ? focus.taskId.slice(prefix.length) : null;

  // Time worked on a card, here or while another page was open, is added to it.
  useEffect(() => {
    if (notMine || !note) return;
    const minutes = takeSpent(noteId);
    if (!minutes.size) return;
    const now = new Date().toISOString();
    notes?.actions?.patchNote?.(noteId, {
      kanbanCards: cards.map((card: Card) => {
        const worked = minutes.get(String(card.id));
        if (!worked) return card;
        return {
          ...card,
          spentMinutes: (card.spentMinutes ?? 0) + worked,
          updatedAt: now,
          history: [...(card.history ?? []), { text: `Worked ${worked}m`, at: now }].slice(-50),
        };
      }),
    });
    // The rest is read as it is when the timer ends.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focus, notMine, Boolean(note), noteId]);

  // Sync dated/planned cards to unified TasksPanel
  useEffect(() => {
    if (notMine || !note) return;
    syncBoardTasks(noteId, columns, cards as BoardCard[], userId);
  }, [notMine, note, noteId, columns, cards, userId]);

  // Apply completion ticks made inside TasksPanel back onto the board's cards
  useEffect(() => {
    if (notMine || !note || !columns.length) return;
    const ticks = boardTaskTicks(noteId, tasks);
    if (!ticks.size) return;
    const finishCol = columns.find(finishes);
    const openCol = columns.find((c) => !finishes(c));
    if (!finishCol || !openCol) return;

    let changed = false;
    const now = new Date().toISOString();
    const nextCards = cards.map((card: Card) => {
      const wantedDone = ticks.get(String(card.id));
      if (wantedDone === undefined) return card;
      const destId = wantedDone ? finishCol.id : openCol.id;
      if (card.column === destId) return card;
      changed = true;
      return {
        ...card,
        column: destId,
        doneAt: wantedDone ? card.doneAt ?? now : undefined,
        updatedAt: now,
      };
    });
    if (changed) {
      notes?.actions?.patchNote?.(noteId, { kanbanCards: nextCards });
    }
  }, [notMine, note, noteId, columns, cards, tasks, notes]);

  // Hydrate content-addressed `asset://<hash>` cover images & attachment hashes from IndexedDB
  useEffect(() => {
    if (notMine) return;
    const hashes = new Set<string>();
    for (const card of cards) {
      const coverHash = pictureIn(card?.cover);
      if (coverHash && !assetUrls.has(coverHash)) hashes.add(coverHash);
      for (const att of card?.attachments ?? []) {
        if (typeof att?.hash === 'string' && /^[0-9a-f]{64}$/.test(att.hash) && !assetUrls.has(att.hash)) {
          hashes.add(att.hash);
        }
      }
    }
    if (!hashes.size) return;

    let active = true;
    const repo = LocalWorkspace.getLocalWorkspace(userId ?? 'local-user').getRepository();
    void repo
      .initialize()
      .then(() =>
        Promise.all(
          [...hashes].map(async (h) => {
            const asset = await repo.getAsset(h).catch(() => null);
            return asset ? ([h, `data:${asset.mimeType};base64,${asset.base64Data}`] as const) : null;
          }),
        ),
      )
      .then((loaded) => {
        if (!active) return;
        const valid = loaded.filter((x): x is Exclude<typeof x, null> => x !== null);
        if (!valid.length) return;
        setAssetUrls((prev) => {
          const next = new Map(prev);
          for (const [h, url] of valid) next.set(h, url);
          return next;
        });
      });

    return () => {
      active = false;
    };
  }, [assetUrls, cards, notMine, userId]);

  const resolveAssetUrl = useCallback(
    (refOrHash: string): string | undefined => {
      const hash = pictureIn(refOrHash) ?? (/^[0-9a-f]{64}$/.test(refOrHash) ? refOrHash : null);
      if (!hash) return refOrHash;
      return assetUrls.get(hash);
    },
    [assetUrls],
  );

  const host = useMemo(
    () => ({
      focusCardId: activeFocusCardId,
      focusCountdown: activeFocusCardId ? countdown : undefined,
      onStartFocus: notMine
        ? undefined
        : (card: Card) => {
            const task = cardToUnifiedTask(noteId, card, false);
            task.id = boardCardTaskId(noteId, card.id);
            focusTimer.start(task);
          },
      onStopFocus: notMine ? undefined : () => focusTimer.stop(),
      onOpenNote,
      resolveAssetUrl,
      notebookStyle: notebook?.noteStyle,
      onOpenNotebookStyle,
      calendarLinks: {
        googleUrl: (card: Card) => googleLink(cardToUnifiedTask(noteId, card)),
        outlookUrl: (card: Card) => outlookLink(cardToUnifiedTask(noteId, card)),
        downloadIcs: (card: Card) =>
          downloadIcs([cardToUnifiedTask(noteId, card)], card.label || 'Card'),
        exportBoardIcs: (boardCards: Card[], boardName: string) => {
          const dated = boardCards
            .filter((c) => !c.archivedAt && (c.plannedAt || c.dueDate || c.deadline))
            .map((c) => cardToUnifiedTask(noteId, c));
          if (dated.length) downloadIcs(dated, boardName || 'Board');
          return toIcs(dated);
        },
      },
    }),
    [activeFocusCardId, countdown, notMine, noteId, notebook?.noteStyle, onOpenNotebookStyle, onOpenNote, resolveAssetUrl],
  );

  return (
    <>
      {focus && activeFocusCardId && (
        <FocusCountdownBridge focus={focus} onChange={setCountdown} />
      )}
      <NotesKanban noteId={noteId} notes={notes} isReadOnly={isReadOnly} host={host} />
    </>
  );
}
