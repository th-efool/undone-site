import type { Today, TodayFriend, TodayPerson } from '../cards';
import { listOf } from '../stage';

type Crowd = Pick<Today, 'people' | 'me'>;
type Room = NonNullable<TodayPerson['room']>;

export const callMe = (person: { id: string; name: string }, me: string) => (person.id === me ? 'You' : person.name);
/** "Kai and Nora", "You and Kai", never "Kai and you". */
export const together = (people: { id: string; name: string }[], me: string) => listOf([...people].sort((a, b) => Number(b.id === me) - Number(a.id === me)).map((person) => callMe(person, me)));

/** Whoever sits in the same study room sits together, where the first of them stands; everybody else stands alone. */
export function studyingNow(people: readonly TodayPerson[]): { room: Room | null; people: TodayPerson[] }[] {
  const groups: { room: Room | null; people: TodayPerson[] }[] = [];
  for (const one of people) {
    const with_ = one.room && groups.find(({ room }) => room?.slug === one.room!.slug);
    if (with_) with_.people.push(one); else groups.push({ room: one.room, people: [one] });
  }
  return groups;
}

export type Touch =
  | { kind: 'me' | 'nudge' | 'cheer' }
  | { kind: 'join'; room: Room }
  /** Nothing to do now, only something to read. `short`: the same in two words. */
  | { kind: 'said'; text: string; short: string };

/** What touching a partner does, whether by a tap or by carrying myself over to them. */
export function touchOf(person: TodayPerson, { me, people }: Crowd): Touch {
  const { name } = person;
  if (person.id === me.id) return { kind: 'me' };
  if (person.room) return people.find(({ id }) => id === me.id)?.room?.slug === person.room.slug ? { kind: 'said', text: `You’re in ${person.room.title} with ${name}.`, short: 'Here with you' } : { kind: 'join', room: person.room };
  if (me.guest) return { kind: 'said', text: 'You’re looking around as a guest. Make an account to nudge friends.', short: 'Not as a guest' };
  if (person.in) return person.cheered ? { kind: 'said', text: `${name} has your high five already.`, short: 'High fived already' } : { kind: 'cheer' };
  if (person.excuse) return { kind: 'said', text: `${name} says: “${person.excuse}”`, short: 'Not today' };
  if (person.nudged || !person.lines.length) return { kind: 'said', text: `You nudged ${name} today. Once is enough.`, short: 'Nudged already' };
  return { kind: 'nudge' };
}
export const touchWords = (touch: Touch, name: string) => ({ me: 'Your creature', nudge: `Nudge ${name}`, cheer: `High five ${name}`, join: `Study with ${name}`, said: 'short' in touch ? touch.short : '' })[touch.kind];

/** What several people can be told at once: the lines all of them share, or for one person every line. Empty: each gets their own first one. */
export const linesFor = (people: readonly Pick<TodayPerson | TodayFriend, 'lines'>[]) => (people.length ? people[0].lines.filter((line) => people.every(({ lines }) => lines.includes(line))) : []);

/** "2 of 6 done today", "Both done today". */
export const inWords = (count: number, total: number) => (count === total ? (total === 2 ? 'Both done today' : `All ${total} done today`) : count === 0 ? 'Nobody’s done yet' : `${count} of ${total} done today`);
