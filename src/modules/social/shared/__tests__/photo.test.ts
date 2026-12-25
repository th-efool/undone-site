import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { COMPANY, FACES, OUTFITS, PLACES, pictureOf, placeOf, readLook, thingOf } from '../look';
import { CROWD, arrange, belongs, headline, lineUp } from '../photo';

interface Me { id: string; name: string; done: boolean; streak: number; now: null }
interface Friend extends Me { inFrame: boolean }
const me = (done = true): Me => ({ id: 'me', name: 'Tom', done, streak: 0, now: null });
const friend = (id: string, over: Partial<Friend> = {}): Friend => ({ id, name: id, done: true, inFrame: true, now: null, streak: 0, ...over });
const says = (self: Me, ...friends: Friend[]) => headline([self, ...friends], self).join(' ');

describe('the group photo', () => {
  it('has a drawing for everything somebody can choose, in colour and in pencil', () => {
    const drawings = [false, true].flatMap((pencil) => [
      ...FACES.flatMap((face) => OUTFITS.map((outfit) => pictureOf({ face, outfit }, pencil))), ...COMPANY.map((item) => thingOf(item, pencil)),
    ]);
    expect([...drawings, thingOf('flowers'), ...PLACES.map(placeOf)].filter((path) => !existsSync(join(process.cwd(), 'public', path)))).toEqual([]);
  });

  it('puts me in the middle with my promise next to me, and never more people than fit', () => {
    const friends = ['a', 'b', 'c', 'd'].map((id) => friend(id));
    expect(lineUp(me(), friends, 'd').map(({ id }) => id)).toEqual(['a', 'me', 'd', 'b', 'c']);
    const many = Array.from({ length: 14 }, (_, index) => friend(`f${index}`));
    const crowd = lineUp(me(), many, 'f13');
    expect(crowd).toHaveLength(CROWD);
    expect(crowd.map(({ id }) => id)).toEqual(expect.arrayContaining(['me', 'f13']));
    expect(lineUp(me(), [friend('a', { inFrame: false })], null)).toHaveLength(1);
  });

  it.each([[7, 20], [3, 38]])('shows everybody, %i to a row', (perRow, widest) => {
    for (let count = 1; count <= CROWD; count++) {
      const mine = Math.floor(count / 2);
      const { poses } = arrange(count, mine, { perRow, widest });
      expect(poses[mine].back).toBe(false);
      expect(new Set(poses.map(({ x }) => Math.round(x))).size).toBe(count === 1 ? 1 : poses.length);
      expect(poses.every(({ x }) => x >= 7 && x <= 93)).toBe(true);
    }
  });

  it('leaves out whoever has been quiet for long, but not a new friend', () => {
    expect(belongs('2026-12-23', ['2026-12-18'], '2026-01-01')).toBe(true);
    expect(belongs('2026-12-23', ['2026-12-17'], '2026-01-01')).toBe(false);
    expect(belongs('2026-12-23', [], '2026-12-21')).toBe(true);
    expect(belongs('2026-12-20', ['2026-12-20'], '2026-12-21')).toBe(false);
  });

  it('says who is missing', () => {
    const [ann, bo, cy] = ['Ann', 'Bo', 'Cy'].map((id) => friend(id));
    const out = (one: Friend) => ({ ...one, done: false });
    expect(says(me(), ann, bo, cy)).toBe('All four of you are in');
    expect(says(me(), ann, out(bo), cy)).toBe('Everyone but Bo');
    expect(says(me(false), ann, bo)).toBe('Everyone’s in but you');
    expect(says(me(false), ann, out(bo))).toBe('Ann is in. You’re not');
    expect(says(me(), out(ann))).toBe('Just Ann missing');
    expect(says(me(false), out(ann))).toBe('Nobody’s in yet. You go first');
  });
});

describe('what somebody wears', () => {
  it('is always something that exists, also when nothing or nonsense is saved', () => {
    const look = readLook(null, 'u1');
    expect(readLook({ face: '../x', outfit: 7, company: 'dragon', place: 'mars' }, 'u1')).toEqual(look);
    expect(FACES).toContain(look.face);
  });
});
