import 'server-only';
import { randomUUID } from 'node:crypto';
import { prisma } from '@/src/server/infrastructure/db/postgres/client';
import { connectToMongoDB } from '@/src/server/infrastructure/db/mongodb/client';
import { CohortDraft, CohortRequest, type CohortDraftRow, type CohortRequestRow } from '@/src/server/database/mongo/models/CohortManage';
import { may, type KeyCan, type RequestKind, type RequestLine, type Right } from '@/src/modules/cohort/shared/manage';
import { listOf } from '@/src/modules/cohort/shared/page';
import { refuse, seat, type Actor, type Seat } from './access';
import { publishLessons } from './lessons';
import { removePeople } from './people';
import { deleteCohort, offerCohort, people, setArchived, setDoor, setOnline, takeOver } from './settings';

/** What Claude may prepare but not do. The person who says yes needs the right for it themselves; Claude's request gives them nothing. */
const NEEDS: Record<Exclude<RequestKind, 'own'>, { right: Right; key: KeyCan }> = {
  'publish-lessons': { right: 'edit', key: 'edit' }, 'open-to-everybody': { right: 'run', key: 'edit' }, 'go-offline': { right: 'run', key: 'edit' }, 'go-online': { right: 'run', key: 'edit' },
  archive: { right: 'own', key: 'edit' }, delete: { right: 'own', key: 'edit' }, 'hand-over': { right: 'own', key: 'people' }, 'remove-people': { right: 'people', key: 'people' },
};
export type AskKind = keyof typeof NEEDS;
export const ASK_KINDS = Object.keys(NEEDS) as AskKind[];
const WEEK = 7 * 86_400_000;
const OPEN = 10;

export async function askPerson(actor: Actor, cohortId: string, kind: AskKind, { userIds, note }: { userIds?: string[]; note?: string } = {}): Promise<{ id: string; title: string; line: string }> {
  if (!Object.hasOwn(NEEDS, kind)) return refuse('invalid', `Pick one of: ${ASK_KINDS.join(', ')}.`);
  const need = NEEDS[kind];
  const mine = await seat(actor, cohortId, need.right, need.key);
  await connectToMongoDB();
  let data: Record<string, unknown> = {};
  if (kind === 'publish-lessons') {
    const draft = await CohortDraft.findById(cohortId, { revision: 1 }).lean<CohortDraftRow>().exec();
    if (!draft) return refuse('invalid', 'No lesson changes are waiting. Use edit_cohort_lessons first.');
    data = { revision: draft.revision };
  }
  if (kind === 'delete' && !mine.cohort.settings.archivedAt) return refuse('invalid', 'A cohort is archived before it is deleted. Prepare “archive” first.');
  if (kind === 'remove-people' || kind === 'hand-over') {
    const ids = [...new Set((Array.isArray(userIds) ? userIds : []).filter((id) => typeof id === 'string'))].slice(0, 100);
    const found = await prisma.cohortMember.findMany({ where: { cohortId, userId: { in: ids } }, select: { userId: true } });
    if (!ids.length || found.length !== ids.length || (kind === 'hand-over' && ids.length !== 1)) return refuse('invalid', kind === 'hand-over' ? 'Give the id of one co-manager.' : 'Give the ids of up to 100 people who are in this cohort.');
    data = { userIds: ids };
  }
  // The same thing asked twice is one question, with the newest answer to it.
  await CohortRequest.updateMany({ cohortId, kind, state: 'open' }, { $set: { state: 'declined' } }).exec();
  if (await CohortRequest.countDocuments({ cohortId, state: 'open', until: { $gt: new Date() } }).exec() >= OPEN) return refuse('too_many', 'Ten things are waiting for a person already.');
  const row: CohortRequestRow = { _id: randomUUID(), cohortId, kind, data, by: actor.userId, key: actor.via === 'claude' ? actor.keyName : null, note: note?.trim().slice(0, 500) || null, forUser: null, at: new Date(), until: new Date(Date.now() + WEEK), state: 'open' };
  await CohortRequest.create(row);
  const [line] = await describe([row], mine);
  return { id: row._id, title: line.title, line: line.line };
}

async function describe(rows: CohortRequestRow[], mine: Seat): Promise<RequestLine[]> {
  const ids = [...new Set(rows.flatMap((row) => [row.by, ...((row.data?.userIds as string[] | undefined) ?? [])]))];
  const users = new Map((await prisma.user.findMany({ where: { id: { in: ids } }, select: { id: true, name: true } })).map((user) => [user.id, user.name ?? 'Somebody']));
  const { members, seasons } = await prisma.cohort.findUniqueOrThrow({ where: { id: mine.cohort.id }, select: { _count: { select: { members: true } }, seasons: { select: { _count: { select: { lessons: true } } } } } }).then((row) => ({ members: row._count.members, seasons: row.seasons }));
  const lessons = seasons.reduce((sum, season) => sum + season._count.lessons, 0);
  return rows.map((row): RequestLine => {
    const kind = row.kind as RequestKind;
    const who = ((row.data?.userIds as string[] | undefined) ?? []).map((id) => users.get(id) ?? 'Somebody');
    const [title, line] = ({
      'publish-lessons': ['Publish the lesson changes', 'Everybody sees them from then on. You can take it back in History.'],
      'open-to-everybody': ['Open this cohort to everybody', 'It is listed in Explore and in search, and anybody can join.'],
      'go-offline': ['Take this cohort offline', `${people(members)} can’t open it until you put it back. They keep their progress.`],
      'go-online': ['Put this cohort back online', 'Everybody who is in can open it again.'],
      archive: ['Archive this cohort', `It goes offline for ${people(members)} and moves out of your way. You can take it out again.`],
      delete: ['Delete this cohort for good', `${lessons} lessons, the group chat and ${people(members)}’s places are gone. This can’t be taken back.`],
      'hand-over': [`Hand this cohort over to ${who[0] ?? 'somebody'}`, 'They are asked first. You stay as a co-manager.'],
      'remove-people': [`Remove ${people(who.length)}`, `${listOf(who.slice(0, 6))}${who.length > 6 ? ` and ${who.length - 6} more` : ''}. They can’t join again until you let them back.`],
      own: ['This cohort is offered to you', `${users.get(row.by) ?? 'The owner'} wants to hand it over. You would run it, and they stay as a co-manager.`],
    } satisfies Record<RequestKind, [string, string]>)[kind];
    return { id: row._id, kind, title, line, note: row.note ?? null, at: row.at.toISOString(), until: row.until.toISOString(), by: users.get(row.by) ?? 'Somebody', key: row.key ?? null, mine: kind === 'own' ? row.forUser === mine.userId : may(mine.role, NEEDS[kind].right) };
  });
}

/** Everything that waits for a person: what Claude prepared, for those who may decide it, and an offer to me. */
export async function listRequests(actor: Actor, cohortId: string): Promise<RequestLine[]> {
  const mine = await seat(actor, cohortId, 'look');
  await connectToMongoDB();
  const rows = await CohortRequest.find({ cohortId, state: 'open', until: { $gt: new Date() }, $or: [{ forUser: null }, { forUser: actor.userId }] }).sort({ at: -1 }).limit(20).lean<CohortRequestRow[]>().exec();
  return rows.length ? (await describe(rows, mine)).filter((line) => line.mine) : [];
}

/** Yes or no, by a person in the app. The yes runs the same code as the button on the page, with that person's own rights. */
export async function decide(actor: Actor, cohortId: string, id: unknown, yes: boolean, { typed }: { typed?: unknown } = {}) {
  if (actor.via !== 'web') return refuse('not_allowed', 'A person decides this in Undone.');
  const mine = await seat(actor, cohortId, 'look');
  await connectToMongoDB();
  const filter = { _id: String(id), cohortId, state: 'open' as const, until: { $gt: new Date() } };
  const row = await CohortRequest.findOne(filter).lean<CohortRequestRow>().exec();
  if (!row || (row.kind === 'own' ? row.forUser !== actor.userId && !(row.by === actor.userId && !yes) : !may(mine.role, NEEDS[row.kind as AskKind].right))) return refuse('not_found', 'That question is no longer open.');
  // Taken first, so two people saying yes at once run it once.
  if (!(await CohortRequest.updateOne(filter, { $set: { state: yes ? 'done' : 'declined' } }).exec()).modifiedCount) return refuse('stale', 'Somebody answered this a moment ago.');
  if (!yes) return { done: false };
  try {
    switch (row.kind as RequestKind) {
      case 'publish-lessons': await publishLessons(actor, cohortId, { revision: row.data.revision as number }); break;
      case 'open-to-everybody': await setDoor(actor, cohortId, 'everybody'); break;
      case 'go-offline': await setOnline(actor, cohortId, false); break;
      case 'go-online': await setOnline(actor, cohortId, true); break;
      case 'archive': await setArchived(actor, cohortId, true); break;
      case 'delete': await deleteCohort(actor, cohortId, typed); break;
      case 'hand-over': await offerCohort(actor, cohortId, (row.data.userIds as string[])[0]); break;
      case 'remove-people': await removePeople(actor, cohortId, row.data.userIds); break;
      case 'own': await takeOver(actor, cohortId, row.by); break;
    }
  } catch (error) {
    await CohortRequest.updateOne({ _id: row._id, state: 'done' }, { $set: { state: 'open' } }).exec();
    throw error;
  }
  return { done: true };
}
