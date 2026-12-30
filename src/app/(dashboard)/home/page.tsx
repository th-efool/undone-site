import { Suspense } from 'react';
import { Metadata } from 'next';
import { getUser } from '@/src/server/infrastructure/auth/getUser';
import { isSharedGuestAccount } from '@/src/server/infrastructure/auth/guestAccount';
import { Home } from '@/src/modules/feed-home/client/home';
import { HomeLoading } from '@/src/modules/feed-home/client/home/HomeLoading';
import { redirect } from 'next/navigation';
import { loadHomeForUser } from '@/src/modules/feed-home/server/home/home.service';
import { readMine } from '@/src/modules/cohort/server/manage';
import { doorOf, type HomeDoor } from '@/src/modules/cohort/shared/manage';
import { SHARE_IMAGE } from '@/src/shared/lib/shareImage';

export const metadata: Metadata = {
  title: 'Dashboard',
  description: 'View your progress, active quests, and stats on your Undone dashboard.',
  openGraph: {
    title: 'Undone > Dashboard',
    description: 'View your progress, active quests, and stats on your Undone dashboard.',
    url: 'https://www.undone.one/home',
    type: 'website',
    images: [SHARE_IMAGE],
  },
  twitter: {
    card: 'summary_large_image',
    images: [SHARE_IMAGE],
    title: 'Undone > Dashboard',
    description: 'View your progress, active quests, and stats on your Undone dashboard.',
  },
};

/** Home never waits long for this, and never fails with it. */
async function readDoor(userId: string): Promise<HomeDoor | null> {
  const late = new Promise<null>((done) => { setTimeout(done, 1200, null); });
  const door = readMine({ userId, via: 'web' }).then(doorOf).catch((error: unknown) => { console.error('[home] the cohorts they run did not load', error); return null; });
  return Promise.race([door, late]);
}

async function HomeCohortsLoader({ userId, guest, userName }: { userId: string; guest: boolean; userName?: string }) {
  const [{ activeCohorts, recentlyCompleted, continueLater, progress }, door] = await Promise.all([loadHomeForUser(userId, guest), guest ? undefined : readDoor(userId)]);
  return (
    <Home
      activeCohorts={activeCohorts}
      recentlyCompleted={recentlyCompleted}
      continueLater={continueLater}
      progress={progress}
      userName={userName}
      door={door}
    />
  );
}

export default async function home() {
  const user = await getUser();
  const userId = user?.id;

  if (!userId) {
    redirect('/auth');
  }

  const userName = user?.name || undefined;

  return (
    <Suspense fallback={<HomeLoading />}>
      <HomeCohortsLoader userId={userId} guest={isSharedGuestAccount(user)} userName={userName} />
    </Suspense>
  );
}
