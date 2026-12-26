import { Suspense } from 'react';
import { Metadata } from 'next';
import { getUser } from '@/src/server/infrastructure/auth/getUser';
import { isSharedGuestAccount } from '@/src/server/infrastructure/auth/guestAccount';
import { Home } from '@/src/modules/feed-home/client/home';
import { HomeLoading } from '@/src/modules/feed-home/client/home/HomeLoading';
import { redirect } from 'next/navigation';
import { loadHomeForUser } from '@/src/modules/feed-home/server/home/home.service';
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

async function HomeCohortsLoader({ userId, guest, userName }: { userId: string; guest: boolean; userName?: string }) {
  const { activeCohorts, recentlyCompleted, continueLater, progress } = await loadHomeForUser(userId, guest);
  return (
    <Home
      activeCohorts={activeCohorts}
      recentlyCompleted={recentlyCompleted}
      continueLater={continueLater}
      progress={progress}
      userName={userName}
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
