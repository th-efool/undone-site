import 'server-only';
import { prisma } from '@/src/server/infrastructure/db/postgres/client';
import { reminder } from '@/src/modules/social/shared/nudges';
import { addDays, dayIn, hourIn, minutesLeft, streakNow } from '@/src/modules/social/shared/rules';
import { seedOf } from './load';
import { firstName, personSelect, tell } from './people';

const EVENING = { from: 17, to: 23 };
const AT_ONCE = 10;

/** Once a day, to people who still have something to lose tonight: a streak, or their half of a pledge. */
export async function remindEverybody(now = new Date()): Promise<number> {
  const yesterdayAtLatest = addDays(now.toISOString().slice(0, 10), -4);
  const profiles = await prisma.socialProfile.findMany({
    where: {
      OR: [
        { streak: { gte: 2 }, lastDoneDay: { gte: yesterdayAtLatest } },
        { user: { pledges: { some: { completedAt: null, pledge: { status: 'ACTIVE', endsAt: { gt: now } } } } } },
      ],
    },
    include: {
      user: {
        select: {
          pledges: {
            where: { completedAt: null, pledge: { status: 'ACTIVE', endsAt: { gt: now } } }, take: 1,
            select: { lastDay: true, pledge: { select: { members: { select: { user: { select: personSelect } } } } } },
          },
        },
      },
    },
  });
  const awake = profiles.filter(({ timezone }) => { const hour = hourIn(timezone, now); return hour >= EVENING.from && hour <= EVENING.to; });
  if (!awake.length) return 0;

  const ids = awake.map(({ userId }) => userId);
  const [days, told] = await Promise.all([
    prisma.activityDay.findMany({ where: { userId: { in: ids }, day: { gte: yesterdayAtLatest } } }),
    prisma.notification.findMany({ where: { userId: { in: ids }, type: 'reminder', createdAt: { gt: new Date(now.getTime() - 30 * 3_600_000) } }, select: { userId: true, entityId: true } }),
  ]);

  let sent = 0;
  const remind = async (profile: (typeof awake)[number]) => {
    const { userId } = profile;
    const today = dayIn(profile.timezone, now);
    const day = days.find((row) => row.userId === userId && row.day === today) ?? { pieces: 0, seconds: 0, goal: profile.goal, done: false };
    if (day.done || told.some((note) => note.userId === userId && note.entityId === today)) return;
    const open = profile.user.pledges[0];
    const friend = open && open.lastDay !== today ? open.pledge.members.find(({ user }) => user.id !== userId)?.user : undefined;
    const streak = streakNow(profile, today);
    if (!friend && streak < 2) return;
    await tell(userId, {
      type: 'reminder', ref: today, title: 'Today isn’t over yet',
      body: reminder({ streak, minutes: minutesLeft(day), friend: friend ? firstName(friend) : null }, seedOf(userId, today)),
    });
    sent += 1;
  };
  for (let index = 0; index < awake.length; index += AT_ONCE) await Promise.all(awake.slice(index, index + AT_ONCE).map(remind));
  return sent;
}
