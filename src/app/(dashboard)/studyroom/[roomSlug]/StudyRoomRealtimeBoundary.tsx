'use client';

import type { PropsWithChildren } from 'react';
import { useSession } from 'next-auth/react';
import { RealtimeProvider } from '@/src/client/realtime';

/** Scopes Centrifugo realtime connections strictly to active /studyroom/[roomSlug] pages. */
export function StudyRoomRealtimeBoundary({ children }: PropsWithChildren) {
  const { data: session } = useSession();
  const userId = session?.user?.id ?? null;

  return <RealtimeProvider userId={userId}>{children}</RealtimeProvider>;
}
