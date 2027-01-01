import { z } from 'zod';
import {
  kanbanChecklistItemSchema,
  kanbanCustomFieldSchema,
  kanbanCustomFieldValueSchema,
  kanbanHueSchema,
  kanbanLabelSchema,
  kanbanRepeatSchema,
} from './personal-workspace/contracts';

/** One request stays under the 4.5 MB our host lets through. */
export const SHARE_LIMITS = { contentBytes: 4_300_000, pictureBytes: 4_000_000, pictureSide: 1600, pictures: 60, noteBytes: 40_000_000, previewBytes: 150_000, page: 24, notes: 500 } as const;

export type NoteKind = 'canvas' | 'kanban';
export const PICTURE_HASH = /^[0-9a-f]{64}$/;
/** How a note points at a picture: on this device and in what is shared. */
const PICTURE_LINK = /^asset:\/\/([0-9a-f]{64})$/;
export const pictureIn = (link: unknown): string | null => (typeof link === 'string' && PICTURE_LINK.exec(link)?.[1]) || null;

/** What a shared drawing may hold. Not `iframe`: it runs whatever is written in it. */
export const DRAWN = ['rectangle', 'diamond', 'ellipse', 'line', 'arrow', 'freedraw', 'text', 'image', 'embeddable', 'frame', 'magicframe'] as const;
const webLink = (link: unknown) => (typeof link === 'string' && /^(https?:\/\/|mailto:)/i.test(link) ? link : null);

/** A note goes out whole, but not how well its owner knows the study cards in it. The reader checks the rest. */
function withoutStudy(tile: unknown) {
  if (!tile || typeof tile !== 'object') return {};
  const shown: Record<string, unknown> = { ...tile };
  delete shown.sr;
  return { tile: shown };
}

const elementSchema = z.looseObject({
  id: z.string().max(100), type: z.enum(DRAWN), x: z.number(), y: z.number(), width: z.number(), height: z.number(),
  text: z.string().optional(), originalText: z.string().optional(), fileId: z.string().max(200).nullish(), isDeleted: z.boolean().optional(),
}).transform(({ link, customData: _customData, tile, ...element }) => ({ ...element, ...withoutStudy(tile), link: element.type === 'embeddable' && pictureIn(link) ? (link as string) : webLink(link) }));

const sharedColumnSchema = z.object({
  id: z.string().min(1),
  title: z.string(),
  order: z.number().int(),
  hue: kanbanHueSchema.optional(),
  limit: z.number().int().nonnegative().optional(),
  folded: z.boolean().optional(),
  finishes: z.boolean().optional(),
});

const cardSchema = z.object({
  id: z.string().min(1),
  columnId: z.string().min(1),
  title: z.string(),
  description: z.string().optional(),
  order: z.number().int(),
  cover: z.string().optional(),
  priority: z.enum(['low', 'medium', 'high', 'urgent']).optional(),
  type: z.string().optional(),
  deadline: z.string().optional(),
  dueDate: z.string().optional(),
  checklists: z.array(kanbanChecklistItemSchema).optional(),
  tags: z.array(z.string()).optional(),
  labelIds: z.array(z.string()).optional(),
  minutes: z.number().nonnegative().optional(),
  spentMinutes: z.number().nonnegative().optional(),
  plannedAt: z.string().optional(),
  doneAt: z.string().optional(),
  hiddenUntil: z.string().optional(),
  repeat: kanbanRepeatSchema.optional(),
  fields: z.record(z.string(), kanbanCustomFieldValueSchema).optional(),
}).transform((card) => ({ ...card, cover: pictureIn(card.cover) ? card.cover : undefined }));

/** What others read of a note. Nothing that was erased, and no address a page of ours should not open. */
export const sharedBodySchema = z.discriminatedUnion('kind', [
  z.object({
    kind: z.literal('canvas'),
    elements: z.array(elementSchema).transform((all) => all.filter((element) => !element.isDeleted && (element.type !== 'embeddable' || element.link))),
    background: z.string().max(40).default(''),
    /** Which picture an image on the page shows. */
    files: z.record(z.string().max(200), z.string().regex(PICTURE_HASH)),
  }),
  z.object({
    kind: z.literal('kanban'),
    columns: z.array(sharedColumnSchema),
    cards: z.array(cardSchema),
    labels: z.array(kanbanLabelSchema).optional(),
    background: z.string().max(40).optional(),
    dayLimitMinutes: z.number().int().min(15).max(1440).optional(),
    customFields: z.array(kanbanCustomFieldSchema).optional(),
  }),
]);
export type SharedBody = z.output<typeof sharedBodySchema>;

export const contentSchema = z.object({
  /** The version this was made from. */
  version: z.number().int().min(1),
  /** When the note was last changed on its owner's device. */
  editedAt: z.iso.datetime(),
  title: z.string().max(300),
  /** A small picture of the page, in base64. */
  preview: z.string().max(Math.ceil(SHARE_LIMITS.previewBytes * 1.4)).nullable(),
  body: sharedBodySchema,
});
export type SharedContentInput = z.input<typeof contentSchema>;

export const picturesOf = (body: SharedBody): string[] => [...new Set(body.kind === 'canvas'
  ? body.elements.flatMap((element) => (element.type === 'image' ? body.files[element.fileId ?? ''] : pictureIn(element.link)) ?? [])
  : body.cards.flatMap((card) => pictureIn(card.cover) ?? []))];

/** Somebody let in by name. */
export interface NotePerson extends SharedOwner { canEdit: boolean }
export interface NoteInvite { email: string; canEdit: boolean }
/** How an invitation went. The link works once, for whoever opens it: only its owner is given it, to hand over when no email went out. */
export interface SentInvite { email: string; sent: boolean; link: string }
/** Somebody else's note that I was let into. */
export interface NoteWithMe { id: string; title: string; kind: NoteKind; owner: SharedOwner; canEdit: boolean; updatedAt: string }
/** Who may read and change it. Each is left alone when it is not named. */
export interface Audience { open?: boolean; /** Somebody by email, friend or not. `null` takes the invitation back. */ email?: { address: string; canEdit: boolean | null }; cohorts?: string[]; /** `null` takes them out. */ person?: { id: string; canEdit: boolean | null } }

/** What its owner knows about a shared note. */
export interface SharedState {
  id: string;
  noteId: string;
  open: boolean;
  people: NotePerson[];
  /** Asked by email, and not in yet. */
  invites: NoteInvite[];
  cohorts: string[];
  /** Cohorts whose people took it down. */
  hidden: string[];
  version: number;
  editedAt: string | null;
}
export interface MySharing { /** The shared account: it reads, and shares nothing. */ guest?: boolean; notes: SharedState[]; withMe?: NoteWithMe[]; /** Whom I can let in by name. */ friends?: SharedOwner[]; /** What my plan allows. */ plan?: { editors: number }; cohorts: { id: string; title: string; /** Anybody can join it, so anybody can read what is in it. */ public: boolean }[] }
export type SentContent = { version: number } | { missing: string[] } | { stale: { version: number; editedAt: string | null } };

export interface SharedOwner { id: string; name: string; username: string | null; image: string | null }
export interface SharedHead { id: string; title: string; kind: NoteKind; mine: boolean; owner: SharedOwner; noteId?: string; canEdit?: boolean }
export interface SharedNoteView extends SharedHead { version: number; body: SharedBody; /** The type of every picture. */ pictures: Record<string, string> }

export interface ArchiveNote { id: string; title: string; kind: NoteKind; owner: SharedOwner; sharedAt: string; saves: number; mine: boolean; preview: string | null }
export interface ArchivePage { notes: ArchiveNote[]; total: number }

export const shownTitle = ({ title, kind, owner }: Pick<SharedHead, 'title' | 'kind' | 'owner'>) => title || `${owner.name}’s ${kind === 'kanban' ? 'board' : 'drawing'}`;
/** Somebody besides its owner may change it, so what they wrote is taken in before anything is sent. */
export const isTogether = (state?: Pick<SharedState, 'people' | 'invites'>) => Boolean(state && [...state.people, ...state.invites].some(({ canEdit }) => canEdit));
export const isUntitled = (title: string) => /^(untitled( (note|board))?( copy)*)?$/i.test(title.trim());

/** Its own title; without one, the first words written in it; without any, nothing. */
export function titleOf(title: string, body: SharedBody): string {
  if (!isUntitled(title)) return title.trim();
  const words = body.kind === 'canvas'
    ? body.elements.filter(({ type }) => type === 'text').sort((a, b) => a.y - b.y || a.x - b.x).map(({ originalText, text }) => originalText ?? text)
    : [...body.cards].sort((a, b) => a.order - b.order).map((card) => card.title);
  return words.find((text) => text?.trim())?.trim().split('\n')[0].slice(0, 80) ?? '';
}

export const sharedPath = (id: string) => `/notes/s/${encodeURIComponent(id)}`;
export const joinPath = (token: string) => `/notes/join/${encodeURIComponent(token)}`;
export const sharedApi = (id: string) => `/api/notes/shared/${encodeURIComponent(id)}`;
