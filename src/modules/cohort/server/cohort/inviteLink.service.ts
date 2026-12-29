import 'server-only';
import { randomBytes } from 'node:crypto';
import { cache } from 'react';
import { prisma } from '@/src/server/infrastructure/db/postgres/client';
import type { Audience, InvitePreview } from '@/src/modules/cohort/shared/invite';
import { cohortOfInvite } from '@/src/modules/cohort/server/manage/people';
import { setDoor } from '@/src/modules/cohort/server/manage/settings';

/** Whoever runs a cohort hands out its link. Opening and closing the door is for the owner and co-managers. */
const RUNS = ['CREATOR', 'MODERATOR'];
/** A link that got passed around stops by itself. */
const LINK_DAYS = 30;
const stillOpen = () => ({ OR: [{ inviteExpiresAt: null }, { inviteExpiresAt: { gt: new Date() } }] });

/** Who can get into a cohort, for somebody who can see it. Only those who run it learn the code. */
export async function getAudience(userId: string, cohortId: string): Promise<Audience | null> {
  const cohort = await prisma.cohort.findFirst({
    where: { id: cohortId, isPublished: true },
    select: { visibility: true, inviteCode: true, inviteExpiresAt: true, creatorId: true, _count: { select: { members: true } }, members: { where: { userId }, select: { role: true } } },
  });
  if (!cohort) return null;
  const runs = cohort.creatorId === userId || cohort.members.some(({ role }) => RUNS.includes(role));
  if (!runs && !cohort.members.length && cohort.visibility !== 'PUBLIC') return null;
  const until = cohort.inviteExpiresAt;
  const open = runs && !!cohort.inviteCode && !(until && until <= new Date());
  return { visibility: cohort.visibility, code: open ? cohort.inviteCode : null, until: open && until ? until.toISOString() : null, learners: cohort._count.members, runs, decides: cohort.creatorId === userId || cohort.members.some(({ role }) => role === 'CREATOR') };
}

/** One link for everybody, for a month. Making it is what turns a private cohort into an invite-only one. */
export async function openInviteLink(userId: string, cohortId: string): Promise<Audience | null> {
  const cohort = await getAudience(userId, cohortId);
  if (!cohort?.runs) return null;
  if (cohort.visibility === 'PRIVATE') {
    if (!cohort.decides) return null;
    await setDoor({ userId, via: 'web' }, cohortId, 'invited');
  } else if (cohort.visibility === 'INVITE_ONLY' && !cohort.code) {
    await prisma.cohort.updateMany({
      where: { id: cohortId, visibility: 'INVITE_ONLY', OR: [{ inviteCode: null }, { inviteExpiresAt: { lte: new Date() } }] },
      data: { inviteCode: randomBytes(12).toString('base64url'), inviteExpiresAt: new Date(Date.now() + LINK_DAYS * 86_400_000) },
    });
  }
  return getAudience(userId, cohortId);
}

/** The link stops working; everybody already in stays in. */
export async function closeInviteLink(userId: string, cohortId: string): Promise<Audience | null> {
  const cohort = await getAudience(userId, cohortId);
  if (!cohort?.decides) return null;
  if (cohort.visibility === 'INVITE_ONLY') await setDoor({ userId, via: 'web' }, cohortId, 'nobody');
  return getAudience(userId, cohortId);
}

export const isInviteCode = async (cohortId: string, code: string) =>
  (await prisma.cohort.count({ where: { id: cohortId, inviteCode: code, visibility: 'INVITE_ONLY', isPublished: true, ...stillOpen() } })) > 0;

/** What an invited person sees before joining: the whole path, but none of its pieces. */
export const getInvitePreview = cache(async (code: string): Promise<InvitePreview | null> => {
  // Sent to one person by email, or the link for everybody.
  const personal = await cohortOfInvite(code);
  const cohort = await prisma.cohort.findFirst({
    where: personal ? { id: personal, isPublished: true } : { inviteCode: code, isPublished: true, OR: [{ visibility: 'PUBLIC' }, { visibility: 'INVITE_ONLY', ...stillOpen() }] },
    select: {
      id: true, visibility: true, title: true, subtitle: true, description: true, coverImage: true, learningOutcomes: true, creator: { select: { name: true, image: true } }, _count: { select: { members: true } },
      seasons: { orderBy: { order: 'asc' }, select: { title: true, lessons: { where: { isPublished: true }, orderBy: { order: 'asc' }, select: { id: true, title: true, duration: true } } } },
    },
  });
  if (!cohort) return null;
  const { _count, coverImage, learningOutcomes, seasons, creator, visibility, ...rest } = cohort;
  return {
    ...rest, isPublic: visibility === 'PUBLIC', cover: coverImage, outcomes: learningOutcomes, learners: _count.members, creator: { name: creator.name ?? 'Somebody', image: creator.image },
    seasons, minutes: Math.round(seasons.flatMap((season) => season.lessons).reduce((sum, lesson) => sum + (lesson.duration ?? 0), 0) / 60),
  };
});
