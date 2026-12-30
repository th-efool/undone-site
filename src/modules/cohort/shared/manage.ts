import { z } from 'zod';
import { PEDAGOGICAL_DIMENSIONS, type PedagogicalDimension } from '@/src/modules/cohort-builder/shared/curriculum/pedagogicalVector.types';

/** Running a cohort that is already live: what the pages, the API and the AI tools agree on. */

export type ManagerRole = 'owner' | 'co-manager' | 'moderator';
export type Role = ManagerRole | 'learner';
export const ROLE_NAMES: Record<Role, string> = { owner: 'Owner', 'co-manager': 'Co-manager', moderator: 'Moderator', learner: 'Learner' };
export const ROLE_LINES: Record<Role, string> = {
  owner: 'Everything, and the only one who can hand over, archive or delete',
  'co-manager': 'Edits the cohort, invites people and looks after moderators',
  moderator: 'Looks after people, events and shared notes. Can’t edit the cohort',
  learner: 'Learns here',
};
/** Each step holds everything before it. */
export const RIGHTS = { look: 'see how it is going', people: 'look after people', edit: 'edit this cohort', run: 'decide who gets in and who helps', own: 'hand over, archive or delete' } as const;
export type Right = keyof typeof RIGHTS;
export const MAY: Record<ManagerRole, readonly Right[]> = {
  moderator: ['look', 'people'],
  'co-manager': ['look', 'people', 'edit', 'run'],
  owner: ['look', 'people', 'edit', 'run', 'own'],
};
export const may = (role: ManagerRole, right: Right) => MAY[role].includes(right);

/** What a key given to an AI tool opens on live cohorts. */
export const KEY_CAN = ['look', 'edit', 'people'] as const;
export type KeyCan = (typeof KEY_CAN)[number];
export const KEY_CAN_LINES: Record<KeyCan, { title: string; line: string }> = {
  look: { title: 'Look', line: 'Read lessons, scores, numbers and history' },
  edit: { title: 'Edit', line: 'Change details and scores, prepare lesson changes' },
  people: { title: 'Look after people', line: 'Invite, change roles, remove up to five, plan events' },
};

/** How that is written on the key. A key for all cohorts also reaches the drafts in the studio; one for a single cohort reaches nothing else. */
const LIVE_SCOPES = { look: 'live:read', edit: 'live:edit', people: 'live:people' } as const satisfies Record<KeyCan, string>;
export interface KeyAccess { can: KeyCan[]; /** Null: every cohort its person runs. */ cohorts: string[] | null }
export const keyScopes = ({ can, cohorts }: KeyAccess): string[] => {
  const all = KEY_CAN.filter((one) => one === 'look' || can.includes(one)).map((one) => LIVE_SCOPES[one]);
  return [...all, ...(cohorts ? cohorts.map((id) => `cohort:${id}`) : ['cohorts:read', ...(can.includes('edit') ? ['cohorts:write'] : [])])];
};
/** Null: a key from before, or one for notes. It never opens a live cohort. */
export const accessOf = (scopes: readonly string[]): KeyAccess | null => {
  const can = KEY_CAN.filter((one) => scopes.includes(LIVE_SCOPES[one]));
  if (!can.length) return null;
  const cohorts = scopes.filter((scope) => scope.startsWith('cohort:')).map((scope) => scope.slice(7));
  return { can, cohorts: cohorts.length ? cohorts : null };
};

export const LIMITS = {
  title: 120, subtitle: 200, description: 5000, topic: 60, language: 40, item: 160, items: 12, tag: 30, tags: 16,
  seasons: 60, lessons: 400, lessonTitle: 200, lessonDescription: 2000, reading: 60_000, piecesPerCall: 200, opsPerCall: 60,
  summary: 600, note: 1000, pieceTitle: 200, emailsPerCall: 20, peoplePerCall: 100, claudeRemoves: 5, pageSize: 50,
} as const;

// ---- Problems -------------------------------------------------------------------------------------------------------

export type ProblemCode = 'not_found' | 'not_allowed' | 'stale' | 'invalid' | 'too_many' | 'failed';
export interface Problem { code: ProblemCode; error: string }

// ---- Details --------------------------------------------------------------------------------------------------------

const line = (max: number) => z.string().trim().max(max);
const lines = (max: number, count: number) => z.array(line(max)).max(count)
  .transform((items) => items.filter((item, index) => item && items.findIndex((other) => other.toLowerCase() === item.toLowerCase()) === index));
export const LEVELS = ['BEGINNER', 'INTERMEDIATE', 'ADVANCED'] as const;
export const LEVEL_NAMES: Record<(typeof LEVELS)[number], string> = { BEGINNER: 'Beginner', INTERMEDIATE: 'Some experience', ADVANCED: 'Advanced' };

export const detailsPatch = z.object({
  title: line(LIMITS.title).min(3, 'A title needs at least 3 letters.'),
  subtitle: line(LIMITS.subtitle).nullable(),
  description: line(LIMITS.description).nullable(),
  coverImage: z.string().trim().max(2000).regex(/^https:\/\/[^\s"'<>\\]+$/, 'A cover needs an address that starts with https://').nullable(),
  difficulty: z.enum(LEVELS),
  language: line(LIMITS.language).nullable(),
  primaryTopic: line(LIMITS.topic).nullable(),
  tags: lines(LIMITS.tag, LIMITS.tags),
  requirements: lines(LIMITS.item, LIMITS.items),
  learningOutcomes: lines(LIMITS.item, LIMITS.items),
}).partial().strict();
export type DetailsPatch = z.infer<typeof detailsPatch>;
export type Details = Required<DetailsPatch>;
export const DETAIL_NAMES: Record<keyof Details, string> = {
  title: 'the title', subtitle: 'the short line', description: 'the description', coverImage: 'the cover', difficulty: 'the level',
  language: 'the language', primaryTopic: 'the topic', tags: 'the search words', requirements: 'what people need first', learningOutcomes: 'what people learn',
};
export interface DetailsPage {
  details: Details;
  /** What the editor saw. Sent back with a change; when the cohort moved on meanwhile, the change is refused. */
  seen: string;
  pictures: string[];
  painted: string;
  learners: number;
  lessons: number;
  minutes: number;
  search: { title: string; description: string; url: string; listed: boolean };
}

// ---- People ---------------------------------------------------------------------------------------------------------

export const STATES = ['new', 'learning', 'quiet', 'finished'] as const;
export type State = (typeof STATES)[number];
export const STATE_NAMES: Record<State, string> = { new: 'Not started', learning: 'Learning', quiet: 'Quiet', finished: 'Finished' };
export interface PersonLine {
  id: string; name: string; username: string | null; image: string | null; role: Role; me: boolean;
  joinedAt: string;
  /** How much of what is published now they finished, 0 to 100. */
  done: number;
  /** Null when they keep their days to themselves. */
  state: State | null;
  /** The viewer may remove them or change their role. */
  mine: boolean;
}
export interface PeoplePage { people: PersonLine[]; next: string | null; total: number; matching: number }
export interface RemovedPerson { id: string; name: string; image: string | null; at: string }
export interface InviteLine { id: string; email: string; by: string; sentAt: string; until: string; state: 'waiting' | 'joined' | 'ended' }

// ---- Lessons --------------------------------------------------------------------------------------------------------

export type LessonKind = 'VIDEO' | 'ARTICLE' | 'ASSIGNMENT' | 'QUIZ' | 'LIVE';
export interface DraftPiece { id: string; title: string; text?: string; minutes: number }
/** What a brand-new lesson brings; the pieces of a live one stay in the database. */
export interface FreshLesson {
  videoId: string | null; videoUrl: string | null; sourceUrl: string | null; thumbnailUrl: string | null; duration: number; chunks: Record<string, unknown>[];
}
export interface DraftLesson {
  id: string; title: string; description: string; hidden: boolean; kind: LessonKind; minutes: number;
  pieces: number;
  /** Rewritten pieces of a lesson that is live. */
  edits?: Record<string, { title?: string; text?: string }>;
  fresh?: FreshLesson;
  videoId?: string | null;
  /** Only in what the page reads: it is not live yet. */
  isNew?: true;
  /** From a source that may not be shown to everybody. */
  restricted?: true;
}
export interface DraftSeason { id: string; title: string; lessons: DraftLesson[]; isNew?: true }
export type Outline = DraftSeason[];
export type LessonChangeKind = 'added' | 'removed' | 'hidden' | 'shown' | 'renamed' | 'moved' | 'rewritten';
export interface LessonChange { kind: LessonChangeKind; text: string; /** The lesson it is about, while that is still in the list. */ of?: string }
export interface LessonsPage {
  outline: Outline;
  /** Null: nothing waits. */
  draft: { revision: number; by: string; at: string; changes: LessonChange[]; effects: string[]; stale: boolean } | null;
  /** Lessons somebody has learned from. Hide these instead of deleting. */
  used: string[];
  canEdit: boolean;
  chat: boolean;
}

// ---- Scores ---------------------------------------------------------------------------------------------------------

export type Scores = Record<PedagogicalDimension, number>;
export const DIMENSIONS = PEDAGOGICAL_DIMENSIONS;
/** In a learner's words, low end and high end. */
export const DIMENSION_WORDS: Record<PedagogicalDimension, { name: string; low: string; high: string }> = {
  cognitive_load: { name: 'Effort', low: 'Easy to follow', high: 'Needs full attention' },
  practicality_actionability: { name: 'Hands-on', low: 'To understand', high: 'To do right away' },
  visual_dependence: { name: 'Eyes on screen', low: 'Fine to only listen', high: 'You must see it' },
  scaffolding_guidance: { name: 'Guidance', low: 'Expects you to know', high: 'Step by step' },
  linearity_dependency: { name: 'Needs the ones before', low: 'Works by itself', high: 'Only in order' },
  novelty_divergence: { name: 'Surprise', low: 'Familiar', high: 'New angle' },
  abstraction_depth: { name: 'Theory', low: 'Concrete', high: 'Abstract' },
  pacing_density: { name: 'Pace', low: 'Slow and roomy', high: 'Dense and quick' },
  rigor_formality: { name: 'Precision', low: 'Relaxed', high: 'Formal' },
  interactivity_agency: { name: 'Taking part', low: 'Watch or read', high: 'You try things' },
  breadth_scope: { name: 'Width', low: 'One small thing', high: 'The big picture' },
  emotional_energy: { name: 'Energy', low: 'Calm', high: 'Lively' },
};
const score = z.number().min(0).max(1);
export const pieceEdit = z.object({
  lessonId: z.string().min(1).max(200),
  pieceId: z.string().min(1).max(300),
  /** Some or all of the twelve; the others stay as they are. */
  scores: z.partialRecord(z.enum(PEDAGOGICAL_DIMENSIONS), score).optional(),
  title: line(LIMITS.pieceTitle).min(1).optional(),
  summary: line(LIMITS.summary).nullable().optional(),
  note: line(LIMITS.note).nullable().optional(),
  /** How good this piece is, 1 to 5. Null: no opinion. */
  rating: z.number().min(1).max(5).nullable().optional(),
  key: z.boolean().optional(),
  /** Only makes sense after the piece before it. */
  inOrder: z.boolean().optional(),
  /** Back to the automatic values, before anything else in this edit. */
  reset: z.boolean().optional(),
  /** `mark` of the piece as it was read. A different one now: refused. */
  mark: z.string().max(40).optional(),
}).strict();
export type PieceEdit = z.infer<typeof pieceEdit>;
export const pieceEdits = z.array(pieceEdit).min(1).max(LIMITS.piecesPerCall);
export interface PieceValues { scores: Scores; title: string; summary: string | null; note: string | null; rating: number | null; key: boolean; inOrder: boolean }
export interface PieceLine extends PieceValues {
  id: string; minutes: number; mark: string;
  /** The automatic values, once somebody changed any of them. */
  auto: PieceValues | null;
  /** Start of the text, for readings. */
  text: string | null;
}
export interface ScoredLesson { id: string; title: string; season: string; seasonId: string; hidden: boolean; kind: LessonKind; pieces: PieceLine[] }
export interface ScoresPage { lessons: ScoredLesson[]; total: number; changed: number; canEdit: boolean }

// ---- Overview -------------------------------------------------------------------------------------------------------

export type StatusName = 'live' | 'private' | 'offline' | 'archived';
export const STATUS_NAMES: Record<StatusName, string> = { live: 'Open to everybody', private: 'By invite', offline: 'Offline', archived: 'Archived' };
export interface NextStep { key: string; title: string; line: string; to: string }
export interface Numbers {
  joined: number; joinedWeek: number; learning: number; started: number; finished: number;
  /** Everybody who joined, once. `private`: they keep their days to themselves, and are neither new nor finished. */
  states: Record<State | 'private', number>;
  /** How many learners finished at least one piece in each of the last eight weeks, this one last. */
  weeks: number[];
  /** In curriculum order. `stopped`: this is the last lesson they finished or opened, and they are quiet since. */
  lessons: { id: string; title: string; season: string; opened: number; finished: number; stopped: number }[];
}
export interface HistoryLine {
  id: string; at: string; by: { id: string; name: string; image: string | null }; via: 'web' | 'claude'; key: string | null;
  area: Area; what: string;
  items: { label: string; before: string | null; after: string | null }[];
  undo: 'can' | 'done' | 'no';
}
export const AREAS = ['details', 'lessons', 'feed', 'people', 'together', 'settings'] as const;
export type Area = (typeof AREAS)[number];
export const AREA_NAMES: Record<Area, string> = { details: 'Details', lessons: 'Lessons', feed: 'Feed', people: 'People', together: 'Together', settings: 'Settings' };
export interface HistoryPage { lines: HistoryLine[]; next: string | null; people: { id: string; name: string }[] }

export interface CohortLine {
  id: string; title: string; pictures: string[]; painted: string; role: ManagerRole; status: StatusName;
  joined: number; learning: number; lessons: number; waiting: string | null; waitingTo: string | null;
}
export interface Mine {
  cohorts: CohortLine[];
  /** Different people who learned in any of them in the last seven days. */
  learning: number;
}
/** From how many people on a number may stand on Home: fewer would point at somebody. */
export const ENOUGH = 5;
/** What Home says about the cohorts somebody runs. */
export interface HomeDoor {
  /** Archived ones are not among them. */
  runs: string[];
  needs: number;
  /** The only thing that waits. With more of them the list says which. */
  one: { title: string; line: string; to: string } | null;
  /** 0 when they are too few to be told. */
  learning: number;
}
export function doorOf({ cohorts, learning }: Mine): HomeDoor {
  const open = cohorts.filter((cohort) => cohort.status !== 'archived' || cohort.waiting);
  const needs = open.filter((cohort) => cohort.waiting && cohort.waitingTo);
  const [first] = needs;
  return { runs: open.map((cohort) => cohort.id), needs: needs.length, one: needs.length === 1 ? { title: first.title, line: first.waiting!, to: first.waitingTo! } : null, learning: learning >= ENOUGH ? learning : 0 };
}
/** What stands around every page of one cohort. */
export type ManageHead = Pick<CohortLine, 'id' | 'title' | 'pictures' | 'painted' | 'role' | 'status'>;
export interface OverviewPage { id: string; title: string; role: ManagerRole; status: StatusName; numbers: Numbers; next: NextStep[]; latest: HistoryLine[]; requests: RequestLine[] }
export interface SettingsPage {
  door: Door; status: StatusName; chat: boolean | null; title: string;
  /** What going offline, archiving or deleting would take away from people. */
  counts: { learners: number; lessons: number; events: number };
  /** Who could take over, and the offer that waits. */
  heirs: { id: string; name: string; image: string | null }[];
  offer: { id: string; to: string; until: string } | null;
}
export interface Doors { visibility: 'PUBLIC' | 'PRIVATE' | 'INVITE_ONLY'; online: boolean; archived: boolean }
export const DOORS = { everybody: 'Everybody', invited: 'People with an invite', nobody: 'Nobody new' } as const;
export type Door = keyof typeof DOORS;

/** Who may say yes to what an AI tool prepared. An offer (`own`) is for one person. */
export const DECIDES: Record<Exclude<RequestKind, 'own'>, Right> = {
  'publish-lessons': 'edit', 'open-to-everybody': 'run', 'go-offline': 'run', 'go-online': 'run', archive: 'own', delete: 'own', 'hand-over': 'own', 'remove-people': 'people',
};

// ---- Asked by an AI tool, decided by a person ---------------------------------------------------------------------------

export const REQUEST_KINDS = ['publish-lessons', 'open-to-everybody', 'go-offline', 'go-online', 'archive', 'delete', 'hand-over', 'remove-people', 'own'] as const;
export type RequestKind = (typeof REQUEST_KINDS)[number];
export interface RequestLine {
  id: string; kind: RequestKind; title: string; line: string; note: string | null; at: string; until: string;
  by: string; key: string | null;
  /** The viewer may decide it. */
  mine: boolean;
}

export const managePath = (cohortId: string, page: '' | 'lessons' | 'details' | 'feed' | 'people' | 'together' | 'ai' | 'history' | 'settings' = '') =>
  `/cohort/manage/${encodeURIComponent(cohortId)}${page ? `/${page}` : ''}`;
