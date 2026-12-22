import type { CreateRoomInput, CreateRoomResponse } from '@/src/modules/studyroom/shared/studyroom/contracts';
import { SCENE_SOUNDS } from '../data/backgroundCatalog';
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
  if (!res.ok) throw new Error(data.error || 'Could not create the room.');
  return data as CreateRoomResponse;
}
