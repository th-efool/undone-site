import { describe, it, expect } from 'vitest';
import { OPEN_ROOMS } from '@/src/modules/studyroom/shared/studyroom/openRooms';
import { filterOpenRooms, formatPullOffset } from '../utils/lobbyFilter';

describe('lobbyFilter', () => {
  it('filters always-open rooms by rhythm and occupancy', () => {
    const live = [
      { slug: 'harbour', here: 2, faces: [] },
      { slug: 'snow-cabin', here: 1, faces: [] },
    ];

    expect(filterOpenRooms(OPEN_ROOMS, live, 'all').map((r) => r.slug)).toEqual(OPEN_ROOMS.map((r) => r.slug));
    expect(filterOpenRooms(OPEN_ROOMS, live, 'short').map((r) => r.slug)).toEqual(['harbour', 'rainy-town']);
    expect(filterOpenRooms(OPEN_ROOMS, live, 'long').map((r) => r.slug)).toEqual(['lake-lodge', 'snow-cabin', 'night-shift']);
    expect(filterOpenRooms(OPEN_ROOMS, live, 'active').map((r) => r.slug)).toEqual(['harbour', 'snow-cabin']);
  });

  it('formats timeline pull offset with wall-clock time', () => {
    const base = new Date(2026, 11, 31, 10, 0, 0).getTime();
    expect(formatPullOffset(0, base)).toBe('Now');
    expect(formatPullOffset(-15, base)).toBe('Now');
    const formatted = formatPullOffset(30, base);
    expect(formatted).toContain('+30 min ·');
  });
});
