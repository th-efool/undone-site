import { NextResponse } from 'next/server';
import { parseJsonWithLimit, validateMutationOrigin } from '@/src/app/api/studyroom/security';
import * as manage from '@/src/modules/cohort/server/manage';
import type { Actor } from '@/src/modules/cohort/server/manage';
import { AREAS, STATES, type Door, type Role, type State } from '@/src/modules/cohort/shared/manage';
import { socialUser } from '@/src/modules/social/server/session';

export const dynamic = 'force-dynamic';
type Context = { params: Promise<{ id: string; area: string }> };
type Body = Record<string, unknown>;
const MAX_BYTES = 2_000_000;

/** Reading. Who may see what is decided in the service, never here. */
const READ: Record<string, (actor: Actor, id: string, query: URLSearchParams) => Promise<unknown>> = {
  overview: (actor, id) => manage.readOverview(actor, id),
  details: (actor, id) => manage.readDetails(actor, id),
  lessons: (actor, id) => manage.readLessons(actor, id),
  lesson: (actor, id, query) => manage.readLesson(actor, id, query.get('lesson') ?? ''),
  studio: async (actor, id) => ({ drafts: await manage.readStudio(actor, id) }),
  scores: (actor, id) => manage.readScores(actor, id),
  people: (actor, id, query) => manage.listPeople(actor, id, {
    q: query.get('q') ?? undefined, cursor: query.get('cursor') ?? undefined,
    group: query.get('group') === 'team' ? 'team' : query.get('group') === 'learners' ? 'learners' : undefined,
    state: STATES.includes(query.get('state') as State) ? (query.get('state') as State) : undefined,
  }),
  removed: async (actor, id) => ({ people: await manage.listRemoved(actor, id) }),
  invites: async (actor, id) => ({ invites: await manage.listInvites(actor, id) }),
  settings: (actor, id) => manage.readSettings(actor, id),
  requests: async (actor, id) => ({ requests: await manage.listRequests(actor, id) }),
  history: (actor, id, query) => manage.listHistory(actor, id, {
    area: (AREAS as readonly string[]).includes(query.get('area') ?? '') ? query.get('area')! : undefined, by: query.get('by') ?? undefined, before: query.get('before') ?? undefined,
    via: query.get('via') === 'claude' ? 'claude' : query.get('via') === 'web' ? 'web' : undefined,
  }),
};

/** Changing. `body.do` says what, where a page can do several things. */
const WRITE: Record<string, (actor: Actor, id: string, body: Body, origin: string) => Promise<unknown> | undefined> = {
  details: (actor, id, body) => manage.editDetails(actor, id, body.patch, { seen: typeof body.seen === 'string' ? body.seen : undefined }),
  lessons: (actor, id, body) => {
    const revision = typeof body.revision === 'number' ? body.revision : undefined;
    if (body.do === 'step') return manage.stepLessons(actor, id, body.steps, { revision });
    if (body.do === 'drop') return manage.dropDraft(actor, id).then(() => ({ ok: true }));
    if (body.do === 'publish') return manage.publishLessons(actor, id, { revision: revision ?? -1, tell: body.tell === true });
  },
  scores: (actor, id, body) => manage.editScores(actor, id, body.edits),
  people: (actor, id, body, origin) => {
    if (body.do === 'role') return manage.setRole(actor, id, body.people, body.role as Exclude<Role, 'owner'>);
    if (body.do === 'remove') return manage.removePeople(actor, id, body.people);
    if (body.do === 'allow') return manage.allowBack(actor, id, body.people);
    if (body.do === 'invite') return manage.inviteByEmail(actor, id, body.emails, origin);
    if (body.do === 'resend') return manage.resendInvite(actor, id, body.invite, origin);
    if (body.do === 'revoke') return manage.revokeInvite(actor, id, body.invite);
  },
  settings: (actor, id, body) => {
    if (body.do === 'door') return manage.setDoor(actor, id, body.door as Door);
    if (body.do === 'online') return manage.setOnline(actor, id, body.on === true);
    if (body.do === 'chat') return manage.setChat(actor, id, body.on === true);
    if (body.do === 'archive') return manage.setArchived(actor, id, body.on === true);
    if (body.do === 'offer') return manage.offerCohort(actor, id, body.person);
    if (body.do === 'delete') return manage.deleteCohort(actor, id, body.title).then(() => ({ ok: true }));
  },
  undo: (actor, id, body) => manage.undoChange(actor, id, String(body.change ?? '')),
  requests: (actor, id, body) => manage.decide(actor, id, body.request, body.yes === true, { typed: body.title }),
};

const failed = (error: unknown) => {
  if (error instanceof manage.ManageError) return NextResponse.json({ error: error.message, code: error.code }, { status: error.status });
  console.error('[manage] failed', error);
  return NextResponse.json({ error: 'That didn’t work. Nothing was changed. Try again.', code: 'failed' }, { status: 500 });
};
const unknown = () => NextResponse.json({ error: 'There is nothing here.', code: 'not_found' }, { status: 404 });
const answer = (data: unknown) => NextResponse.json(data, { headers: { 'Cache-Control': 'private, no-store' } });
const signedIn = async () => {
  const user = await socialUser();
  return user && !user.guest ? { userId: user.id, via: 'web' as const } : null;
};
const signIn = () => NextResponse.json({ error: 'Sign in with your own account first.', code: 'not_allowed' }, { status: 401 });

export async function GET(request: Request, { params }: Context) {
  const { id, area } = await params;
  const actor = await signedIn();
  if (!actor) return signIn();
  try {
    if (area === 'export') {
      return new Response(await manage.exportPeople(actor, id), { headers: { 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': 'attachment; filename="people.csv"', 'Cache-Control': 'private, no-store' } });
    }
    return Object.hasOwn(READ, area) ? answer(await READ[area](actor, id, new URL(request.url).searchParams)) : unknown();
  } catch (error) { return failed(error); }
}

export async function POST(request: Request, { params }: Context) {
  const origin = validateMutationOrigin(request);
  if (!origin.valid) return origin.errorResponse!;
  const { id, area } = await params;
  const actor = await signedIn();
  if (!actor) return signIn();
  if (!Object.hasOwn(WRITE, area)) return unknown();
  const body = await parseJsonWithLimit(request, MAX_BYTES);
  if (body.errorResponse) return body.errorResponse;
  if (!body.data || typeof body.data !== 'object' || Array.isArray(body.data)) return NextResponse.json({ error: 'That didn’t work. Reload the page and try again.', code: 'invalid' }, { status: 400 });
  try {
    const done = WRITE[area](actor, id, body.data as Body, siteOrigin(request));
    return done ? answer(await done) : NextResponse.json({ error: 'That didn’t work. Reload the page and try again.', code: 'invalid' }, { status: 400 });
  } catch (error) { return failed(error); }
}

/** Links in emails go to our own address, never to whatever Host somebody sent. */
const siteOrigin = (request: Request) => (process.env.NODE_ENV === 'production' ? process.env.NEXT_PUBLIC_APP_URL || 'https://www.undone.one' : new URL(request.url).origin);
