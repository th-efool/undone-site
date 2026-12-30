'use client';

import React from 'react';
import { useRouter } from 'next/navigation';
import RoomNotice from './components/RoomNotice';

/** An address without a room behind it. */
export function NoRoom() {
  const router = useRouter();
  return <RoomNotice backgroundId="lake-lodge" title="This room isn’t here" text="It may have been closed, or the link is an old one." actions={[{ label: 'See other rooms', onPress: () => router.push('/studyroom') }]} />;
}
