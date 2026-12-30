import type { CreateRoomInput, CreateRoomResponse, StudyRoomCardDTO } from '@/src/modules/studyroom/shared/studyroom/contracts';
import { SCENE_SOUNDS, sceneNow } from '../data/backgroundCatalog';
import type { BackgroundId } from '../types';

/** Creates a room whose live scene and sound match the scene picked for it. */
export async function createRoom(
  input: Omit<CreateRoomInput, 'initialSceneId' | 'initialAmbiencePresetId' | 'visualPresetId'> & { visualPresetId: BackgroundId }
): Promise<CreateRoomResponse> {
  const res = await fetch('/api/studyroom/rooms', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      ...input,
      initialSceneId: input.visualPresetId,
      initialAmbiencePresetId: SCENE_SOUNDS[input.visualPresetId] ?? null,
    }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(data.error || 'Could not create the room.') as Error & {
      code?: string;
      status?: number;
    };
    err.code = typeof data.code === 'string' ? data.code : undefined;
    err.status = res.status;
    throw err;
  }
  return data as CreateRoomResponse;
}

/**
 * Opens my own room in one step and returns its slug. The name, the scene and who may come in are changed from inside.
 * A room of mine that is still open is used again, so there is never a pile of them.
 */
export async function startOwnRoom(myName: string | null | undefined): Promise<string> {
  const title = `${myName?.trim().split(/\s+/)[0] || 'My'}${myName?.trim() ? '’s' : ''} room`;
  const res = await fetch(`/api/studyroom?tab=my-rooms&format=v2&query=${encodeURIComponent(title)}`);
  if (!res.ok) throw new Error('Could not open your room. Check your connection and try again.');
  const { rooms = [] }: { rooms?: StudyRoomCardDTO[] } = await res.json();
  const mine = rooms.find((room) => room.title === title && room.status === 'OPEN' && room.scopeKind === 'STANDALONE');
  if (mine) return mine.slug;
  const { slug } = await createRoom({ requestId: crypto.randomUUID(), title, scopeKind: 'STANDALONE', listing: 'LISTED', visualPresetId: sceneNow('hill'), publishImmediately: true });
  return slug;
}
