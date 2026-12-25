import { describe, expect, it } from 'vitest';
import { OPEN_ROOMS, levelOf, openRoomOf, roundAt } from '../openRooms';

const at = (time: string) => Date.parse(`2026-12-26T${time}:00Z`);
const [lodge, , town] = OPEN_ROOMS;

describe('always-open rooms', () => {
  it('works the round out from the time of day, the same for everybody', () => {
    expect(roundAt(lodge, at('10:20'))).toEqual({ phase: 'focus', startedAt: at('10:00'), endsAt: at('10:50') });
    expect(roundAt(lodge, at('10:50'))).toEqual({ phase: 'break', startedAt: at('10:50'), endsAt: at('11:00') });
    expect(roundAt(town, at('10:14'))).toEqual({ phase: 'break', startedAt: at('10:10'), endsAt: at('10:15') });
  });

  it('is only open to all when nobody owns it', () => {
    expect(openRoomOf({ slug: 'lake-lodge', ownerId: null })).toBe(lodge);
    expect(openRoomOf({ slug: 'lake-lodge', ownerId: 'maya' })).toBeNull();
    expect(openRoomOf({ slug: 'den', ownerId: null })).toBeNull();
  });
});

describe('levelOf', () => {
  it('needs an hour for level 2 and half an hour more each time', () => {
    expect(levelOf(59)).toEqual({ level: 1, into: 59, needs: 60 });
    expect(levelOf(60)).toEqual({ level: 2, into: 0, needs: 90 });
    expect(levelOf(155)).toEqual({ level: 3, into: 5, needs: 120 });
  });
});
