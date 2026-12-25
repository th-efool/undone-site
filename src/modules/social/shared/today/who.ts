import type { Today, TodayPerson } from '../cards';
import type { Look } from '../look';
import { listOf } from '../photo';

/** Who stands, in pencil, where somebody could still come. */
export const NOBODY: { id: string; look: Look }[] = [
  { id: 'free-1', look: { face: 'bun', outfit: 'coat', company: null, place: 'quay' } },
  { id: 'free-2', look: { face: 'parting', outfit: 'raincoat', company: null, place: 'quay' } },
];
type Crowd = Pick<Today, 'people' | 'me'>;
type Room = NonNullable<TodayPerson['room']>;

export const callMe = (person: { id: string; name: string }, me: string) => (person.id === me ? 'You' : person.name);
/** "Kai and Nora", "You and Kai", never "Kai and you". */
export const together = (people: { id: string; name: string }[], me: string) => listOf([...people].sort((a, b) => Number(b.id === me) - Number(a.id === me)).map((person) => callMe(person, me)));

/** People in the same study room who stand next to each other share one label. */
export function studyingNow({ people, me }: Crowd): { room: Room; from: number; to: number; names: string }[] {
  const groups: { room: Room; from: number; to: number }[] = [];
  people.forEach(({ room }, index) => {
    const last = groups.at(-1);
    if (!room) return;
    if (last?.room.slug === room.slug && last.to === index - 1) last.to = index;
    else groups.push({ room, from: index, to: index });
  });
  return groups.map((group) => ({ ...group, names: together(people.slice(group.from, group.to + 1), me.id) }));
}

export type OneThing =
  | { kind: 'get-in' | 'dress' | 'nudge' | 'cheer' }
  | { kind: 'join'; room: Room; many: boolean }
  /** Nothing to press, only to read. */
  | { kind: 'said'; text: string }
  | null;

/** The one thing worth doing about somebody right now. */
export function oneThing(person: TodayPerson, { people, me }: Crowd): OneThing {
  if (person.id === me.id) return { kind: person.in ? 'dress' : 'get-in' };
  const { room } = person;
  if (room) {
    const inside = people.filter((one) => one.room?.slug === room.slug);
    // One button for all of them, under the first; none when I am in there already.
    return inside.some(({ id }) => id === me.id) || inside[0]?.id !== person.id ? null : { kind: 'join', room, many: inside.length > 1 };
  }
  if (person.in) return person.cheered ? { kind: 'said', text: 'Flowers sent' } : { kind: 'cheer' };
  if (person.excuse) return { kind: 'said', text: 'Excused' };
  if (person.nudged) return { kind: 'said', text: 'Nudged' };
  return person.lines.length && !me.guest ? { kind: 'nudge' } : null;
}

/** The small line under a name. */
export const lineOf = (person: TodayPerson) => (person.excuse && !person.in && !person.room ? `“${person.excuse}”` : person.line);
