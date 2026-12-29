import {
  REVISION_INTERVALS,
  appendHistory,
  isAway,
  isFinishingColumn,
  quietDaysOf,
  toIsoDay,
  type BoardAutomations,
  type Card,
  type Column,
} from './board';

function addDaysIso(base: Date, days: number): string {
  return toIsoDay(new Date(base.getFullYear(), base.getMonth(), base.getDate() + days));
}

function addMonthsIso(base: Date, months: number): string {
  return toIsoDay(new Date(base.getFullYear(), base.getMonth() + months, base.getDate()));
}

/**
 * Applies immediate rules when a card arrives in a finishing column (`Done`):
 * - Ticks all steps if `automations.tickStepsOnDone` is enabled
 * - Schedules `returnAt` for repeating cards (`daily`, `weekly`, `monthly`, `revision`)
 *   or when board-wide `automations.spacedRevision` (`1, 3, 7, 21 days`) is active.
 */
export function applyCardFinishedRules(
  card: Card,
  automations: BoardAutomations | undefined,
  now = new Date(),
  /** The next exam this card is for. The last revision is the day before it, and none comes after. */
  exam?: string,
): Card {
  const isoNow = now.toISOString();
  let checklists = card.checklists;
  if (automations?.tickStepsOnDone && checklists && checklists.some((s) => !s.completed)) {
    checklists = checklists.map((s) => ({ ...s, completed: true }));
  }

  let returnAt = card.returnAt;
  let revisionStep = card.revisionStep;
  const effectiveRepeat = card.repeat ?? (automations?.spacedRevision ? 'revision' : undefined);

  if (effectiveRepeat === 'daily') {
    returnAt = addDaysIso(now, 1);
  } else if (effectiveRepeat === 'weekly') {
    returnAt = addDaysIso(now, 7);
  } else if (effectiveRepeat === 'monthly') {
    returnAt = addMonthsIso(now, 1);
  } else if (effectiveRepeat === 'revision') {
    const step = revisionStep ?? 0;
    const days = REVISION_INTERVALS[step];
    if (days !== undefined) {
      returnAt = addDaysIso(now, days);
      revisionStep = step + 1;
      if (exam && returnAt >= exam) {
        const eve = addDaysIso(new Date(`${exam}T12:00`), -1);
        returnAt = eve > toIsoDay(now) ? eve : undefined;
      }
    } else {
      returnAt = undefined;
    }
  }

  const logNote = returnAt ? `Finished (comes back ${returnAt})` : 'Finished';

  return {
    ...card,
    doneAt: card.doneAt ?? isoNow,
    hiddenUntil: undefined,
    ...(checklists ? { checklists } : {}),
    ...(returnAt !== undefined ? { returnAt } : { returnAt: undefined }),
    ...(revisionStep !== undefined ? { revisionStep } : {}),
    updatedAt: isoNow,
    history: appendHistory(card, logNote, isoNow),
  };
}

/**
 * Evaluates time-based board rules (due repeats / spaced-revision returns, and quiet-card movement).
 * Pure & idempotent: returns `{ changed: false }` when nothing needs to move.
 */
export function evaluatePeriodicBoardRules(
  columns: readonly Column[],
  cards: readonly Card[],
  automations: BoardAutomations | undefined,
  now = new Date(),
): {
  changed: boolean;
  columns: Column[];
  cards: Card[];
  summary: string;
} {
  const todayIso = toIsoDay(now);
  const isoStamp = now.toISOString();
  let nextColumns = [...columns];
  let returnedCount = 0;
  let quietMovedCount = 0;
  let archivedCount = 0;
  const archiveBefore = new Date(
    now.getFullYear(),
    now.getMonth(),
    now.getDate() - (automations?.archiveDays ?? 30),
  ).getTime();

  // Target column for cards coming back from Done: first non-finishing, non-ideas column (or first non-finishing)
  const returnTargetCol =
    nextColumns.find((c) => !isFinishingColumn(c) && !/\b(idea|backlog)\b/i.test(c.label) && !c.folded) ??
    nextColumns.find((c) => !isFinishingColumn(c));

  // Target column for quiet cards when `moveQuietCards` is active
  const quietLimit = automations?.quietDays ?? 14;
  let quietCol = automations?.moveQuietCards
    ? (automations.quietColumnId
        ? nextColumns.find((c) => c.id === automations.quietColumnId)
        : undefined) ??
      nextColumns.find((c) => c.id === 'ideas' || /\b(idea|backlog|later)\b/i.test(c.label))
    : undefined;

  const nextCards = cards.map((card) => {
    if (card.archivedAt) return card;
    const col = nextColumns.find((c) => c.id === card.column);
    const inFinish = isFinishingColumn(col);

    // 1. Check if a finished card's `returnAt` date has arrived
    if (inFinish && card.returnAt && card.returnAt <= todayIso && returnTargetCol) {
      returnedCount += 1;
      const isRev = card.repeat === 'revision' || (!card.repeat && automations?.spacedRevision);
      const resetSteps = card.checklists?.map((s) => ({ ...s, completed: false }));
      return {
        ...card,
        column: returnTargetCol.id,
        doneAt: undefined,
        returnAt: undefined,
        dueDate: todayIso,
        deadline: undefined,
        ...(resetSteps ? { checklists: resetSteps } : {}),
        updatedAt: isoStamp,
        history: appendHistory(
          card,
          isRev ? 'Came back for revision' : 'Came back (repeating)',
          isoStamp,
        ),
      };
    }

    if (
      automations?.archiveFinished &&
      inFinish &&
      !card.returnAt &&
      card.doneAt &&
      Date.parse(card.doneAt) < archiveBefore
    ) {
      archivedCount += 1;
      return {
        ...card,
        archivedAt: isoStamp,
        updatedAt: isoStamp,
        history: appendHistory(card, 'Archived some time after finishing', isoStamp),
      };
    }

    // 2. Check if an active card has been quiet for >= quietLimit days
    if (!inFinish && automations?.moveQuietCards && !isAway(card, todayIso)) {
      const stamp = [card.updatedAt || card.createdAt, card.hiddenUntil].filter(Boolean).sort().at(-1);
      const ageDays = stamp && Number.isFinite(Date.parse(stamp))
        ? Math.floor((now.getTime() - Date.parse(stamp)) / 86_400_000)
        : quietDaysOf(card, now.getTime());
      if (ageDays >= quietLimit) {
        if (!quietCol) {
          quietCol = { id: 'ideas', label: 'Ideas', hue: 'grey', folded: true };
          nextColumns = [quietCol, ...nextColumns];
        }
        if (card.column !== quietCol.id) {
          quietMovedCount += 1;
          return {
            ...card,
            column: quietCol.id,
            updatedAt: isoStamp,
            history: appendHistory(card, `Moved to ${quietCol.label} after ${ageDays} quiet days`, isoStamp),
          };
        }
      }
    }

    return card;
  });

  if (!returnedCount && !quietMovedCount && !archivedCount) {
    return { changed: false, columns: [...columns], cards: [...cards], summary: '' };
  }

  const parts: string[] = [];
  if (returnedCount) {
    parts.push(`${returnedCount} card${returnedCount > 1 ? 's' : ''} came back to ${returnTargetCol?.label ?? 'To do'}`);
  }
  if (quietMovedCount) {
    parts.push(`${quietMovedCount} quiet card${quietMovedCount > 1 ? 's' : ''} moved to ${quietCol?.label ?? 'Ideas'}`);
  }

  if (archivedCount) {
    parts.push(`${archivedCount} finished card${archivedCount > 1 ? 's' : ''} archived`);
  }

  return {
    changed: true,
    columns: nextColumns,
    cards: nextCards,
    summary: parts.join('; '),
  };
}
