import type { OpenRoom, OpenRoomNow } from '@/src/modules/studyroom/shared/studyroom/openRooms';

export type RhythmFilter = 'all' | 'short' | 'long' | 'active';

/** Filters always-open rooms by round length or live occupancy. */
export function filterOpenRooms(
  rooms: readonly OpenRoom[],
  live: readonly OpenRoomNow[],
  filter: RhythmFilter,
): OpenRoom[] {
  if (filter === 'all') return [...rooms];
  if (filter === 'short') return rooms.filter((room) => room.focusMinutes <= 30);
  if (filter === 'long') return rooms.filter((room) => room.focusMinutes > 30);
  const activeSlugs = new Set(live.filter((entry) => entry.here > 0).map((entry) => entry.slug));
  return rooms.filter((room) => activeSlugs.has(room.slug));
}

/** Formats a timeline scrub/step offset in minutes alongside its wall-clock time. */
export function formatPullOffset(minutes: number, baseNow: number): string {
  const rounded = Math.round(minutes);
  if (rounded <= 0) return 'Now';
  const target = new Date(baseNow + rounded * 60_000).toLocaleTimeString([], {
    hour: 'numeric',
    minute: '2-digit',
  });
  return `+${rounded} min · ${target}`;
}
