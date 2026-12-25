import 'server-only';
import { prisma } from '@/src/server/infrastructure/db/postgres/client';
import { isSharedGuestAccount } from '@/src/server/infrastructure/auth/guestAccount';
import type { Person } from '@/src/modules/social/shared/contracts';
import { readLook, type Look } from '@/src/modules/social/shared/look';
import { chatLink } from './cards';
import { personSelect, toPerson } from './people';

/** Same pair, same day, same first line; the next day another one. */
export const seedOf = (...parts: string[]) => [...parts.join(':')].reduce((sum, letter) => (sum * 31 + letter.charCodeAt(0)) >>> 0, 7);

/** Whose link this is, for the page it opens. */
export async function loadFriendInvite(code: string): Promise<(Person & { look: Look }) | null> {
  const profile = await prisma.socialProfile.findUnique({ where: { friendCode: code }, include: { user: { select: { ...personSelect, email: true } } } });
  if (!profile || isSharedGuestAccount(profile.user)) return null;
  return { ...toPerson(profile.user), look: readLook(profile.look, profile.userId) };
}

/** Notes about something in a chat say so in `entityId`; the chat itself counts them. */
const IN_A_CHAT = `${chatLink('')}%`;
/** For the dot on the menu and for the push worker: chats with something new, people waiting for an answer, and notes. */
export async function loadPulse(userId: string) {
  const [[{ unread }], latest] = await Promise.all([
    prisma.$queryRaw<{ unread: number }[]>`SELECT (
      (SELECT COUNT(*) FROM notifications WHERE "userId" = ${userId} AND NOT "isRead" AND "scopeType" = 'social' AND type <> 'follow_request' AND COALESCE("entityId", '') NOT LIKE ${IN_A_CHAT})
      + (SELECT COUNT(*) FROM follows WHERE "followeeId" = ${userId} AND "acceptedAt" IS NULL)
      + (SELECT COUNT(*) FROM conversation_participants p JOIN conversations v ON v.id = p."conversationId" JOIN channels c ON c."conversationId" = v.id
        LEFT JOIN channel_user_states s ON s."channelId" = c.id AND s."userId" = p."userId"
        WHERE p."userId" = ${userId} AND p."leftAt" IS NULL AND s."archivedAt" IS NULL AND NOT (v."askedId" IS NOT DISTINCT FROM p."userId" AND v."declinedAt" IS NOT NULL)
          AND (s."mutedUntil" IS NULL OR s."mutedUntil" < now() AT TIME ZONE 'UTC')
          AND (s.unread OR EXISTS (SELECT 1 FROM messages m WHERE m."channelId" = c.id AND m."messageSequence" > GREATEST(s."lastReadSequence", s."clearedToSequence", p."historyVisibleFromSequence", 0)
            AND m."authorId" <> p."userId" AND m.kind <> 'SERVICE' AND m."deletedAt" IS NULL)))
    )::int AS unread`,
    prisma.notification.findFirst({ where: { userId, scopeType: 'social', isRead: false }, orderBy: { createdAt: 'desc' }, select: { id: true, title: true, body: true, entityId: true } }),
  ]);
  return { unread, latest: latest && { id: latest.id, title: latest.title, body: latest.body, href: latest.entityId?.startsWith('/') ? latest.entityId : null } };
}
/** Everything there was to tell has been seen. */
export const readNotes = (userId: string) =>
  prisma.notification.updateMany({ where: { userId, scopeType: 'social', isRead: false }, data: { isRead: true, readAt: new Date() } });
