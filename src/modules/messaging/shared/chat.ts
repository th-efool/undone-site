/** The messages page: everything the server sends and takes. Chats are `Channel` rows; `id` is always the channel's. */

/** Where the chats live. `?chat=`, `&m=<seq>`, `?to=<userId>`, `?cohort=<id>`, `&text=`, `?join=<code>`. */
export const SOCIAL_PATH = '/social';
export const cohortChatPath = (cohortId: string) => `${SOCIAL_PATH}?cohort=${encodeURIComponent(cohortId)}`;
/** Whose chat to open: somebody's, my own notes, or the one of a cohort I am in. */
export type OpenWho = { userId: string } | { saved: true } | { cohortId: string };

export const PLACES = ['canal', 'beach', 'mountains', 'night', 'meadow'] as const;
export type Place = (typeof PLACES)[number];
export const QUICK_REACTIONS = ['👍', '❤️', '😂', '🔥', '😮', '😢'] as const;
export const CHAT_LIMITS = {
  text: 4000, files: 10, fileBytes: 25_000_000, dayBytes: 250_000_000, members: 200, pins: 5, title: 60, about: 200,
  /** Minutes after sending in which a message can be changed, and taken back for everybody. */
  editMinutes: 48 * 60, takeBackMinutes: 48 * 60,
  pollOptions: 10, pollText: 100, pollQuestion: 255, voiceSeconds: 300, forward: 100, seenByMembers: 100, seenByDays: 7,
} as const;
/** Same sender, same day, at most this far apart: one run of bubbles. */
export const RUN_SECONDS = 121;

export interface ChatPerson {
  id: string;
  /** First name. */
  name: string;
  fullName: string;
  username: string | null;
  image: string | null;
}
export type Role = 'OWNER' | 'ADMIN' | 'MEMBER';
/** What plain members may do; owners and admins may do all of it. */
export interface GroupRules {
  write: boolean;
  media: boolean;
  add: boolean;
  pin: boolean;
  change: boolean;
}
export const DEFAULT_RULES: GroupRules = { write: true, media: true, add: true, pin: false, change: false };

export interface FilePart {
  id: string;
  name: string;
  type: string;
  bytes: number;
  /** `/api/chat/files/<id>`. */
  url: string;
  width: number | null;
  height: number | null;
}
export interface PollPart {
  question: string;
  options: { text: string; votes: number; mine: boolean; /** Only when votes are not hidden; up to three. */ who: ChatPerson[] }[];
  /** Nobody sees who voted for what. */
  hidden: boolean;
  many: boolean;
  /** A quiz: the right option, sent once I have answered. */
  quiz: { right: number | null; why: string | null } | null;
  closed: boolean;
  total: number;
}
export type ServiceKind =
  | 'made' | 'joined' | 'joined-by-link' | 'added' | 'left' | 'removed' | 'renamed' | 'photo' | 'pinned' | 'place' | 'owner' | 'friends' | 'public';
export interface Service {
  what: ServiceKind;
  who: ChatPerson | null;
  /** Who it happened to, or the new name. */
  whom: ChatPerson[];
  text: string | null;
}
export interface ChatMessage {
  id: string;
  chatId: string;
  /** Position in the chat; gaps are possible. */
  seq: number;
  /** What the sender's page called it before the server knew it. */
  clientId: string | null;
  /** CARD: something between friends (`social/shared/cards.ts`), such as a nudge or a promise. */
  kind: 'TEXT' | 'VOICE' | 'POLL' | 'SERVICE' | 'CARD';
  author: ChatPerson;
  mine: boolean;
  text: string;
  at: string;
  editedAt: string | null;
  /** Taken back for everybody: only the empty place is left. */
  gone: boolean;
  replyTo: { id: string; seq: number; author: ChatPerson; text: string; kind: ChatMessage['kind']; image: string | null; gone: boolean } | null;
  forwardedFrom: ChatPerson | null;
  files: FilePart[];
  voice: { url: string; seconds: number; wave: number[] } | null;
  poll: PollPart | null;
  service: Service | null;
  card: unknown | null;
  reactions: { emoji: string; count: number; mine: boolean; /** Up to three. */ who: ChatPerson[] }[];
  pinned: boolean;
  silent: boolean;
  /** Members it mentions. */
  mentions: { id: string; username: string }[];
  /** Everybody else has read up to here (own messages). */
  read: boolean;
}
export interface ChatRow {
  id: string;
  /** SAVED: notes to myself. COHORT: the talk of a group that learns together. */
  kind: 'DIRECT' | 'GROUP' | 'SAVED' | 'COHORT';
  title: string;
  /** Group or cohort picture; for DIRECT the other person's. */
  image: string | null;
  /** DIRECT only. */
  person: (ChatPerson & { here: boolean; lastHere: string | null; friend: boolean; blocked: boolean }) | null;
  /** The first few others in a group, for its picture when it has none. */
  faces: ChatPerson[];
  members: number;
  last: { id: string; text: string; kind: ChatMessage['kind']; author: ChatPerson; mine: boolean; at: string; read: boolean; service: Service | null; files: number; image: string | null } | null;
  unread: number;
  /** Marked by hand. */
  markedUnread: boolean;
  mentioned: boolean;
  pinned: boolean;
  /** Null: not muted. */
  mutedUntil: string | null;
  archived: boolean;
  draft: string | null;
  place: Place;
  typing: ChatPerson[];
  /** I may write here. When not, `closed` says why in one line. */
  canWrite: boolean;
  closed: string | null;
  /** DIRECT: they have not said yes to my first message. */
  waiting: boolean;
  /** Orders the list. */
  movedAt: string;
}
/** Somebody I could talk to but never did: a friend with no messages yet. */
export interface FreshFriend {
  person: ChatPerson & { here: boolean; lastHere: string | null };
  since: string;
}
export interface ChatRequest {
  /** Chat asks: one message from somebody I do not follow. Group asks: an invitation. Join: somebody wants into my group. Owner: somebody wants me to run theirs. */
  kind: 'CHAT' | 'GROUP' | 'JOIN' | 'OWNER';
  id: string;
  person: ChatPerson;
  /** The message, or the group's name. */
  text: string;
  /** People we both know. */
  mutual: number;
  at: string;
}
/** GET /api/chat */
export interface ChatHome {
  me: ChatPerson;
  /** Signed in with the shared guest account: can look, cannot write. */
  guest: boolean;
  chats: ChatRow[];
  fresh: FreshFriend[];
  requests: ChatRequest[];
  /** Pass to `sync`. */
  cursor: string;
}
/** GET /api/chat/sync?since=&open= — only what changed. Omitted parts did not. */
export interface ChatSync {
  cursor: string;
  chats?: ChatRow[];
  /** Chats that are no longer mine. */
  goneChats?: string[];
  fresh?: FreshFriend[];
  requests?: ChatRequest[];
  /** New or changed messages of the open chat. */
  messages?: ChatMessage[];
  hidden?: string[];
  typing?: { chatId: string; people: ChatPerson[] }[];
  here?: { id: string; here: boolean; lastHere: string | null }[];
}
/** GET /api/chat/[id]/messages?before=seq | after=seq | around=seq — 40 at a time, oldest first. */
export interface MessagePage {
  messages: ChatMessage[];
  older: boolean;
  newer: boolean;
  /** I had read up to here when I opened it. */
  readSeq: number;
}
export interface GroupMember {
  person: ChatPerson;
  role: Role;
  here: boolean;
  lastHere: string | null;
  friend: boolean;
}
export interface GroupLink {
  code: string;
  expiresAt: string | null;
  maxUses: number | null;
  uses: number;
  approval: boolean;
}
/** GET /api/chat/[id]: what the panel on the right shows. */
export interface ChatDetails {
  chat: ChatRow;
  about: string | null;
  myRole: Role;
  rules: GroupRules;
  members: GroupMember[];
  link: GroupLink | null;
  joining: ChatRequest[];
  pins: ChatMessage[];
  mutual: { people: ChatPerson[]; total: number };
  counts: { media: number; files: number; links: number; voice: number };
  scheduled: { id: string; text: string; sendAt: string }[];
  createdAt: string;
}
export type Shelf = 'media' | 'files' | 'links' | 'voice';
/** GET /api/chat/[id]/shelf?kind=&before= */
export interface ShelfPage {
  items: { messageId: string; seq: number; at: string; author: ChatPerson; file: FilePart | null; link: { url: string; host: string; text: string } | null; voice: ChatMessage['voice'] }[];
  more: boolean;
}
/** GET /api/chat/search?q=&in= */
export interface ChatSearch {
  chats: ChatRow[];
  people: ChatPerson[];
  messages: { id: string; chatId: string; seq: number; title: string; author: ChatPerson; text: string; at: string }[];
  /** Inside one chat: all matches, newest first. */
  total: number;
}
/** What a link to a group shows before joining. GET /api/chat/join/[code] */
export interface GroupPreview {
  title: string;
  about: string | null;
  image: string | null;
  faces: ChatPerson[];
  members: number;
  friends: ChatPerson[];
  /** `member`: already in it. `asked`: waiting for an admin. */
  state: 'open' | 'approval' | 'member' | 'asked' | 'full' | 'over';
  chatId: string | null;
}

export interface SendBody {
  clientId: string;
  text?: string;
  replyTo?: string;
  /** Uploaded file ids. */
  files?: string[];
  /** One uploaded audio file. */
  voice?: string;
  poll?: { question: string; options: string[]; hidden: boolean; many: boolean; quiz?: { right: number; why?: string } };
  silent?: boolean;
  /** ISO time: keep it until then. */
  sendAt?: string;
}
/** POST /api/chat/act — one message or several. */
export type MessageAction =
  | { action: 'edit'; messageId: string; text: string }
  /** `everyone`: also take it back from the others. */
  | { action: 'delete'; messageIds: string[]; everyone: boolean }
  | { action: 'react'; messageId: string; emoji: string; on: boolean }
  | { action: 'pin'; messageId: string; on: boolean }
  | { action: 'vote'; messageId: string; options: number[] }
  | { action: 'close-poll'; messageId: string }
  | { action: 'forward'; messageIds: string[]; chatIds: string[]; text?: string; clientId: string }
  | { action: 'report'; messageId: string; reason: string }
  | { action: 'send-now' | 'unschedule'; scheduledId: string };
/** PATCH /api/chat/[id]/mine — how I keep this chat. Nobody else sees it. */
export interface MyChatPatch {
  readSeq?: number;
  typing?: true;
  draft?: string | null;
  pinned?: boolean;
  /** ISO time, `forever`, or null for loud again. */
  mutedUntil?: string | null;
  archived?: boolean;
  markedUnread?: boolean;
  /** Null: back to the chat's own. */
  place?: Place | null;
  /** Empty the chat for me. */
  clear?: true;
}
/** POST /api/chat/group */
export interface NewGroup {
  clientId: string;
  title: string;
  people: string[];
  place?: Place;
  photo?: string;
  rules?: Partial<GroupRules>;
}
/** POST /api/chat/[id]/group */
export type GroupAction =
  | { action: 'change'; title?: string; about?: string; photo?: string | null; place?: Place; rules?: Partial<GroupRules> }
  | { action: 'add'; people: string[] }
  | { action: 'remove'; userId: string }
  | { action: 'role'; userId: string; role: 'ADMIN' | 'MEMBER' }
  /** Asks them to run it; it changes hands when they say yes. */
  | { action: 'owner'; userId: string }
  /** Making a new link ends the old one. */
  | { action: 'link'; hours: number | null; maxUses: number | null; approval: boolean }
  | { action: 'end-link' }
  | { action: 'answer-join'; userId: string; accept: boolean }
  | { action: 'leave' }
  | { action: 'delete' };
/** POST /api/chat/requests/[id] */
/** `waits`: I said yes, and the people who run the group have to let me in now. */
export interface Answered { chat: ChatRow | null; waits?: boolean }
export type RequestAnswer = { kind: ChatRequest['kind']; userId?: string; answer: 'accept' | 'delete' | 'block' };
