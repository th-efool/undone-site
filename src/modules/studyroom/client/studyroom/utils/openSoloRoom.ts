import type { StudyRoomCardDTO, StudyRoomDiscoveryResponse } from '@/src/modules/studyroom/shared/studyroom/contracts';
import { createRoom } from './createRoom';

const SOLO_ROOM_TITLE = 'My quiet room';

/**
 * Returns the slug of the person's own private room. It is created once and reused after that,
 * so focusing alone every day does not eat into the limit on open rooms.
 */
export async function openSoloRoom(): Promise<string> {
  const res = await fetch(`/api/studyroom?tab=my-rooms&format=v2&query=${encodeURIComponent(SOLO_ROOM_TITLE)}`);
  if (!res.ok) throw new Error('Could not open your room. Check your connection and try again.');
  const { rooms }: Partial<StudyRoomDiscoveryResponse> = await res.json();
  const existing = rooms?.find(
    (room: StudyRoomCardDTO) =>
      room.title === SOLO_ROOM_TITLE && room.listing === 'PRIVATE' && room.status === 'OPEN' && room.scopeKind === 'STANDALONE'
  );
  if (existing) return existing.slug;

  const created = await createRoom({
    requestId: crypto.randomUUID(),
    title: SOLO_ROOM_TITLE,
    scopeKind: 'STANDALONE',
    listing: 'PRIVATE',
    visualPresetId: 'library',
    publishImmediately: true,
  });
  return created.slug;
}
