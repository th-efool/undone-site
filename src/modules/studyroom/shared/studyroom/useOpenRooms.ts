import { useQuery } from '@tanstack/react-query';
import type { OpenRoomNow } from './openRooms';

/** Who is in the always-open rooms. The doors work even when this does not answer. */
export function useOpenRooms() {
  const { data } = useQuery({
    queryKey: ['studyroom', 'open'], staleTime: 20_000, refetchInterval: 45_000, retry: false,
    queryFn: async ({ signal }): Promise<OpenRoomNow[]> => {
      const res = await fetch('/api/studyroom/open', { signal });
      if (!res.ok) throw new Error('The rooms did not answer');
      return ((await res.json()) as { rooms: OpenRoomNow[] }).rooms;
    },
  });
  return data ?? [];
}
