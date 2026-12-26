import 'server-only';
import { Prisma } from '@/generated/prisma/client';
import { getUser } from '@/src/server/infrastructure/auth/getUser';
import { isSharedGuestAccount } from '@/src/server/infrastructure/auth/guestAccount';
import { prisma } from '@/src/server/infrastructure/db/postgres/client';
import { DEFAULT_RULES, type ChatRow, type GroupRules, type Role } from '@/src/modules/messaging/shared/chat';
import { ChatError, tieColumns, type Ties } from './people';

export interface Me { id: string; guest: boolean }
export async function chatUser(): Promise<Me | null> {
  const user = await getUser();
  return user?.id ? { id: user.id, guest: isSharedGuestAccount(user) } : null;
}

/** One chat as I am in it: the chat, my place in it, how I keep it, and how I stand to the other person. */
export interface Chat extends Ties {
  id: string;
  kind: ChatRow['kind'];
  counter: number;
  createdAt: Date;
  joinedAt: Date;
  conversationId: string | null;
  cohortId: string | null;
  title: string | null;
  image: string | null;
  about: string | null;
  place: string | null;
  rules: GroupRules;
  role: Role;
  /** DIRECT: the other person. */
  other: string | null;
  askedId: string | null;
  declinedAt: Date | null;
  /** Nothing up to here exists for me: from before I came, or cleared. */
  floor: number;
  read: number;
  pinned: boolean;
  mutedUntil: Date | null;
  archivedAt: Date | null;
  markedUnread: boolean;
  myPlace: string | null;
  draft: string | null;
  restricted: boolean;
}

const readRules = (saved: unknown): GroupRules => ({ ...DEFAULT_RULES, ...(saved && typeof saved === 'object' ? (saved as Partial<GroupRules>) : {}) });
/** The talk of a cohort belongs to whoever runs it. */
const COHORT_RULES: GroupRules = { write: true, media: true, add: false, pin: false, change: false };
export const cohortsOf = (me: Me) => Prisma.sql`SELECT "cohortId" FROM cohort_members WHERE "userId" = ${me.id} AND NOT ${me.guest}::boolean UNION SELECT id FROM cohorts WHERE "creatorId" = ${me.id} AND NOT ${me.guest}::boolean`;

/** The chats somebody is in, or those of `ids` they are in. Membership is decided here and nowhere else. */
export async function chatsOf(me: Me, ids?: string[]): Promise<Chat[]> {
  if (ids && !ids.length) return [];
  const only = ids ? Prisma.sql`AND c.id = ANY(${ids}::text[])` : Prisma.empty;
  const rows = await prisma.$queryRaw<(Omit<Chat, 'rules'> & { rules: unknown })[]>(Prisma.sql`
    WITH mine AS (
      SELECT c.id, c."messageCounter" AS counter, c."createdAt", p."joinedAt", v.id AS "conversationId", NULL::text AS "cohortId",
        CASE WHEN v."directKey" LIKE 'saved:%' THEN 'SAVED' ELSE v.kind::text END AS kind, v.title, v.photo AS image, v.about, v.place, v.rules, p.role,
        CASE WHEN v.kind = 'DIRECT' THEN (SELECT q."userId" FROM conversation_participants q WHERE q."conversationId" = v.id AND q."userId" <> p."userId" LIMIT 1) END AS other,
        v."askedId", v."declinedAt", p."historyVisibleFromSequence" AS "from"
      FROM conversation_participants p JOIN conversations v ON v.id = p."conversationId" JOIN channels c ON c."conversationId" = v.id
      WHERE p."userId" = ${me.id} AND p."leftAt" IS NULL ${only}
      UNION ALL
      SELECT c.id, c."messageCounter", c."createdAt", COALESCE(k."joinedAt", c."createdAt"), NULL, h.id,
        'COHORT', CASE WHEN (SELECT count(*) FROM channels d WHERE d."communityId" = m.id) > 1 THEN h.title || ' #' || c.name ELSE h.title END, h."coverImage", NULL, NULL, NULL,
        CASE WHEN h."creatorId" = ${me.id} THEN 'OWNER' WHEN k.role IN ('CREATOR', 'MODERATOR') THEN 'ADMIN' ELSE 'MEMBER' END, NULL, NULL, NULL,
        -- As in groups, people read from the day they came. Whoever made the cohort was there from the start.
        CASE WHEN h."creatorId" = ${me.id} THEN 0 ELSE COALESCE((SELECT m0."messageSequence" FROM messages m0 WHERE m0."channelId" = c.id AND m0."createdAt" < k."joinedAt" ORDER BY m0."createdAt" DESC LIMIT 1), 0) END
      FROM cohorts h JOIN communities m ON m."cohortId" = h.id AND m."chatEnabled" JOIN channels c ON c."communityId" = m.id
      LEFT JOIN cohort_members k ON k."cohortId" = h.id AND k."userId" = ${me.id}
      WHERE h.id IN (${cohortsOf(me)}) ${only}
    )
    SELECT mine.*, GREATEST(mine."from", s."clearedToSequence", 0) AS floor, COALESCE(s."lastReadSequence", 0) AS read, COALESCE(s."isPinned", false) AS pinned,
      s."mutedUntil", s."archivedAt", COALESCE(s.unread, false) AS "markedUnread", s.place AS "myPlace", s.draft, ${tieColumns(me.id, Prisma.raw('mine.other'))},
      EXISTS (SELECT 1 FROM user_restrictions r WHERE r."userId" = ${me.id} AND (r."expiresAt" IS NULL OR r."expiresAt" > now() AT TIME ZONE 'UTC')) AS restricted
    FROM mine LEFT JOIN channel_user_states s ON s."channelId" = mine.id AND s."userId" = ${me.id}`);
  return rows.map((row) => ({ ...row, rules: row.kind === 'COHORT' ? COHORT_RULES : row.kind === 'GROUP' ? readRules(row.rules) : { ...DEFAULT_RULES, pin: true } }));
}

/** The first message to somebody who has not said yes. Following me back is a yes too. */
export const pending = (chat: Chat) => chat.kind === 'DIRECT' && chat.askedId !== null && !chat.friend && !(chat.askedId === chat.other ? chat.followsMe : chat.following);
/** They wait for my answer. */
export const asksMe = (chat: Chat) => pending(chat) && chat.askedId !== chat.other;
/** Talking freely, both ways. `declinedAt` with nobody asked: they were friends, and that ended. */
export const isOpen = (chat: Chat) => chat.kind !== 'DIRECT' || (!pending(chat) && (chat.friend || chat.followsMe || (chat.counter > 0 && !(chat.declinedAt && !chat.askedId))));

/** Everybody who is in it now. */
export const insiders = (chat: Chat): Prisma.UserWhereInput => (chat.cohortId
  ? { OR: [{ cohortMemberships: { some: { cohortId: chat.cohortId } } }, { cohorts: { some: { id: chat.cohortId } } }] }
  : { conversationMemberships: { some: { conversationId: chat.conversationId!, leftAt: null } } });

export async function enter(me: Me, chatId: string): Promise<Chat> {
  const [chat] = await chatsOf(me, [chatId]);
  if (!chat) throw new ChatError('This chat isn’t here any more.', 404);
  return chat;
}

export const isAdmin = (chat: Chat) => chat.role !== 'MEMBER';
export const allows = (chat: Chat, rule: keyof GroupRules) => isAdmin(chat) || chat.rules[rule];

/** Why I cannot do anything in here, in one line; null when I can. */
const shut = (me: Me, chat: Chat) =>
  me.guest ? 'Make an account to write to people.'
    : chat.restricted ? 'You can’t write at the moment.'
      : chat.blocked ? 'You blocked them. Unblock them to write.'
        : chat.blockedMe ? 'You can’t write to them any more.'
          : chat.kind === 'DIRECT' && !chat.other ? 'They are not on Undone any more.'
            : null;
/** Why I cannot write here. */
export const closed = (me: Me, chat: Chat) =>
  shut(me, chat) ?? (pending(chat) && !asksMe(chat) ? 'You can write more once they say yes.' : !allows(chat, 'write') ? 'Only the people who run this group write here.' : null);

const refuse = (why: string | null) => { if (why) throw new ChatError(why, 403); };
export const mayWrite = (me: Me, chat: Chat) => refuse(closed(me, chat));
/** Reacting, voting, pinning: also where only admins write, but not in a chat that waits for a yes. */
export const mayTouch = (me: Me, chat: Chat) => refuse(shut(me, chat) ?? (!pending(chat) ? null : asksMe(chat) ? 'Say yes to them first.' : 'You can do that once they say yes.'));
/** Changing my own words, which may also wait for a yes. */
export const mayChangeOwn = (me: Me, chat: Chat) => refuse(shut(me, chat) ?? (allows(chat, 'write') ? null : 'Only the people who run this group write here.'));
