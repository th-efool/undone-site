import { notFound } from 'next/navigation';
import type { Metadata } from 'next';
import { prisma } from '@/src/server/infrastructure/db/postgres/client';
import RoomScreen from '@/src/modules/studyroom/client/studyroom/room/RoomScreen';
import { ensureOpenRooms } from '@/src/modules/studyroom/server/studyroom/open-rooms.service';
import { StudyRoomRealtimeBoundary } from './StudyRoomRealtimeBoundary';

export const metadata: Metadata = {
  title: 'Study Room | Undone',
  description: 'A shared focus room on Undone.',
};

export default async function StudyRoomPage({
  params,
}: {
  params: Promise<{ roomSlug: string }>;
}) {
  const { roomSlug } = await params;

  await ensureOpenRooms();
  const dbRoom = await prisma.studyRoom.findFirst({
    where: {
      OR: [{ slug: roomSlug }, { id: roomSlug }],
    },
    select: { id: true, slug: true, title: true, status: true },
  });

  if (!dbRoom) notFound();

  return (
    <main>
      <StudyRoomRealtimeBoundary>
        <RoomScreen roomSlug={dbRoom.slug || roomSlug} />
      </StudyRoomRealtimeBoundary>
    </main>
  );
}
