'use client';

import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import '@/packages/notes-board/dist/kanban.css';
import { NotesKanban } from '@undone/notes-board/kanban';
import { tasksStorageAdapter } from '@/src/client/repositories/tasksStorageAdapter';
import { LocalWorkspace } from '../../personal-workspace/local/facade';
import { pictureIn } from '../../../shared/sharing';
import { downloadIcs, googleLink, outlookLink, toIcs } from '../tasks/calendar';
import { focusTimer, leftOf, useCountdown, useFocus, type Focus } from '../tasks/focusTimer';
import { boardCardTaskId, boardTaskTicks, cardToUnifiedTask, syncBoardTasks } from '../tasks/boardTasks';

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
  onOpenNote,
}: {
  noteId: string;
  notes: any;
  isReadOnly?: boolean;
  onOpenNote?: (id: string) => void;
}) {
  const userId: string | null = notes?.userId ?? null;
  const getSnapshot = useCallback(() => tasksStorageAdapter.getTasks(userId), [userId]);
  const tasks = useSyncExternalStore(
    tasksStorageAdapter.subscribe,
    getSnapshot,
    tasksStorageAdapter.getServerSnapshot,
  );
  const focus = useFocus();
  const [countdown, setCountdown] = useState('');
  const [assetUrls, setAssetUrls] = useState<ReadonlyMap<string, string>>(() => new Map());

  const note = notes?.state?.notes?.find((n: any) => n.id === noteId);
  const columns = note?.kanbanColumns ?? [];
  const cards = note?.kanbanCards ?? [];

  // Track active focus session on a card of this board so elapsed focus time is added to `spentMinutes`.
  const prefix = `page:${noteId}:card:`;
  const activeFocusCardId =
    focus && focus.taskId.startsWith(prefix) ? focus.taskId.slice(prefix.length) : null;

  const sessionRef = useRef<{
    cardId: string;
    totalMs: number;
    lastLeftMs: number;
  } | null>(null);

  useEffect(() => {
    if (isReadOnly) return;
    if (focus && activeFocusCardId) {
      const currentLeft = leftOf(focus);
      if (!sessionRef.current || sessionRef.current.cardId !== activeFocusCardId) {
        sessionRef.current = {
          cardId: activeFocusCardId,
          totalMs: focus.total,
          lastLeftMs: currentLeft,
        };
      } else {
        sessionRef.current.lastLeftMs = currentLeft;
      }
      return;
    }

    // Focus ended or switched away from this board's card: credit elapsed minutes to `spentMinutes`.
    const ended = sessionRef.current;
    if (!ended) return;
    sessionRef.current = null;
    const elapsedMs = Math.max(0, ended.totalMs - ended.lastLeftMs);
    const addedMinutes = Math.round(elapsedMs / 60_000);
    if (addedMinutes < 1) return;

    const latestNote = notes?.state?.notes?.find((n: any) => n.id === noteId);
    const latestCards = Array.isArray(latestNote?.kanbanCards) ? latestNote.kanbanCards : [];
    const target = latestCards.find((c: any) => String(c.id) === ended.cardId);
    if (!target) return;

    notes?.actions?.patchNote?.(noteId, {
      kanbanCards: latestCards.map((c: any) =>
        String(c.id) === ended.cardId
          ? { ...c, spentMinutes: (c.spentMinutes ?? 0) + addedMinutes, updatedAt: new Date().toISOString() }
          : c,
      ),
    });
  }, [focus, activeFocusCardId, isReadOnly, noteId, notes]);

  // Keep sessionRef.lastLeftMs fresh every second while running so stopping mid-round records real time spent.
  useEffect(() => {
    if (!focus || !activeFocusCardId) return;
    const id = setInterval(() => {
      if (sessionRef.current && sessionRef.current.cardId === activeFocusCardId) {
        sessionRef.current.lastLeftMs = leftOf(focus);
      }
    }, 1000);
    return () => clearInterval(id);
  }, [focus, activeFocusCardId]);

  // Sync dated/planned cards to unified TasksPanel
  useEffect(() => {
    if (isReadOnly || !note) return;
    syncBoardTasks(noteId, columns, cards, userId);
  }, [isReadOnly, note, noteId, columns, cards, userId]);

  // Apply completion ticks made inside TasksPanel back onto the board's cards
  useEffect(() => {
    if (isReadOnly || !note || !columns.length) return;
    const ticks = boardTaskTicks(noteId, tasks);
    if (!ticks.size) return;
    const finishCol = columns.find((c: any) => c.finishes ?? /^done$/i.test(String(c.label).trim()));
    const openCol = columns.find((c: any) => !(c.finishes ?? /^done$/i.test(String(c.label).trim())));
    if (!finishCol || !openCol) return;

    let changed = false;
    const now = new Date().toISOString();
    const nextCards = cards.map((card: any) => {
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
  }, [isReadOnly, note, noteId, columns, cards, tasks, notes]);

  // Hydrate content-addressed `asset://<hash>` cover images & attachment hashes from IndexedDB
  useEffect(() => {
    if (isReadOnly) return;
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
        const valid = loaded.filter((x): x is readonly [string, string] => Boolean(x));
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
  }, [assetUrls, cards, isReadOnly, userId]);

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
      onStartFocus: isReadOnly
        ? undefined
        : (card: any) => {
            const task = cardToUnifiedTask(noteId, card, false);
            task.id = boardCardTaskId(noteId, card.id);
            focusTimer.start(task);
          },
      onStopFocus: isReadOnly ? undefined : () => focusTimer.stop(),
      onOpenNote,
      resolveAssetUrl,
      calendarLinks: {
        googleUrl: (card: any) => googleLink(cardToUnifiedTask(noteId, card)),
        outlookUrl: (card: any) => outlookLink(cardToUnifiedTask(noteId, card)),
        downloadIcs: (card: any) =>
          downloadIcs([cardToUnifiedTask(noteId, card)], card.label || 'Card'),
        exportBoardIcs: (boardCards: any[], boardName: string) => {
          const dated = boardCards
            .filter((c) => !c.archivedAt && (c.plannedAt || c.dueDate || c.deadline))
            .map((c) => cardToUnifiedTask(noteId, c));
          if (dated.length) downloadIcs(dated, boardName || 'Board');
          return toIcs(dated);
        },
      },
    }),
    [activeFocusCardId, countdown, isReadOnly, noteId, onOpenNote, resolveAssetUrl],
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
