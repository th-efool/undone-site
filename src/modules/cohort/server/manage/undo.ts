import 'server-only';
import type { Area } from '@/src/modules/cohort/shared/manage';
import { refuse, seat, type Actor } from './access';
import { change, findEntry, markUndone, UNDO_NEEDS, type UndoKind } from './history';
import { undoDetails } from './details';
import { undoLessons } from './lessons';
import { undoInvited, undoRemoved, undoRole } from './people';
import { undoScores } from './scores';
import { undoChat, undoDoors } from './settings';

type Items = { label: string; before: string | null; after: string | null }[];

/** Takes one change back, if nothing newer stands on it. The line stays in the history, and the taking back is a line of its own. */
export async function undoChange(actor: Actor, cohortId: string, id: string, { dryRun }: { dryRun?: boolean } = {}) {
  // The right for any page of this cohort first: whether a change exists is nobody else's business.
  await seat(actor, cohortId, 'look');
  const row = await findEntry(cohortId, id);
  const undo = row.undo!;
  const need = UNDO_NEEDS[undo.kind as UndoKind] ?? refuse('invalid', 'That can’t be taken back.');
  let after: (() => Promise<void>) | undefined;
  let marked = false;
  const answer = await change(actor, cohortId, need, async (tx, mine) => {
    // Asked again under the lock: two people pressing Undo at once take it back once.
    await findEntry(cohortId, id);
    let items: Items = [];
    switch (undo.kind as UndoKind) {
      case 'details': items = await undoDetails(tx, cohortId, undo); break;
      case 'scores': items = await undoScores(tx, cohortId, undo); break;
      case 'lessons': items = await undoLessons(tx, cohortId, undo, mine.cohort.isPublished, mine.cohort.settings); break;
      case 'doors': ({ items } = await undoDoors(tx, mine, undo)); break;
      case 'chat': ({ items } = await undoChat(tx, mine, undo)); break;
      case 'invited': ({ items } = await undoInvited(tx, mine, undo)); break;
      case 'removed': ({ items, after } = await undoRemoved(tx, mine, undo)); break;
      case 'role': ({ items, after } = await undoRole(tx, mine, undo)); break;
    }
    if (!dryRun) { await markUndone(id, actor.userId); marked = true; }
    return { entry: { area: row.area as Area, what: `took back: ${row.what}`, items }, result: { what: row.what, items } };
  }, { dryRun }).catch(async (error: unknown) => {
    if (marked) await markUndone(id, null);
    throw error;
  });
  if (answer.changeId) await after?.();
  return answer;
}
