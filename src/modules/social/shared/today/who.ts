import { TOGETHER, type Running, type Seat, type Today, type TodayPerson } from '../cards';
import type { Look } from '../look';
import { listOf } from '../photo';
import { isOver, leftOf, minutesText } from './time';

/** Who stands, in pencil, where somebody could still come. */
export const NOBODY: { id: string; look: Look }[] = [
  { id: 'free-1', look: { face: 'bun', outfit: 'coat', company: null, place: 'quay' } },
  { id: 'free-2', look: { face: 'parting', outfit: 'raincoat', company: null, place: 'quay' } },
];
/** Who has not stood up. */
export const here = ({ seats }: { seats: Seat[] }) => seats.filter(({ left }) => !left);
/** Later than this the server lets nobody sit down any more. */
export const LAST_CALL_MS = 120_000;
export const mayJoin = (clock: Pick<Running, 'seats' | 'endsAt'>, me: string, now: number) => clock.seats.length < TOGETHER.seats && leftOf(clock.endsAt, now) > LAST_CALL_MS && !clock.seats.some((seat) => seat.userId === me && !seat.left);
type Crowd = Pick<Today, 'people' | 'running' | 'me'>;

const clockOf = (person: TodayPerson, running: Running[], now: number) => running.find(({ id, endsAt }) => id === person.runningId && !isOver(endsAt, now));
export const callMe = (person: { id: string; name: string }, me: string) => (person.id === me ? 'You' : person.name);
/** "Kai and Nora", "You and Kai", never "Kai and you". */
export const together = (people: { id: string; name: string }[], me: string) => listOf([...people].sort((a, b) => Number(b.id === me) - Number(a.id === me)).map((person) => callMe(person, me)));

/** People at the same clock who stand next to each other share one label. */
export function atItNow({ people, running, me }: Crowd, now: number): { clock: Running; from: number; to: number; names: string }[] {
  const groups: { clock: Running; from: number; to: number }[] = [];
  people.forEach((person, index) => {
    const clock = clockOf(person, running, now);
    const last = groups.at(-1);
    if (!clock) return;
    if (last?.clock === clock && last.to === index - 1) last.to = index;
    else groups.push({ clock, from: index, to: index });
  });
  return groups.map((group) => ({ ...group, names: together(people.slice(group.from, group.to + 1), me.id) }));
}

/** Clocks of people from my groups who do not stand in my photo, so there is no button under anybody for them. */
export const elsewhere = ({ people, running, me }: Crowd, now: number) =>
  (me.guest ? [] : running.filter((clock) => mayJoin(clock, me.id, now) && !people.some(({ runningId }) => runningId === clock.id)));

export type OneThing =
  | { kind: 'get-in' | 'dress' | 'open' | 'nudge' | 'cheer' }
  | { kind: 'join'; clock: Running; many: boolean }
  /** Nothing to press, only to read. */
  | { kind: 'said'; text: string }
  | null;

/** The one thing worth doing about somebody right now. */
export function oneThing(person: TodayPerson, { people, running, me }: Crowd, now: number): OneThing {
  const clock = clockOf(person, running, now);
  if (person.id === me.id) return { kind: clock ? 'open' : person.in ? 'dress' : 'get-in' };
  if (clock) {
    // One button for all who sit at it, under the first of them.
    const first = people.find(({ runningId }) => runningId === clock.id)?.id === person.id;
    return first && !me.guest && mayJoin(clock, me.id, now) ? { kind: 'join', clock, many: here(clock).length > 1 } : null;
  }
  if (person.in) return person.cheered ? { kind: 'said', text: 'Flowers sent' } : { kind: 'cheer' };
  if (person.excuse) return { kind: 'said', text: 'Excused' };
  if (person.nudged) return { kind: 'said', text: 'Nudged' };
  return person.lines.length && !me.guest ? { kind: 'nudge' } : null;
}

/** The small line under a name. */
export function lineOf(person: TodayPerson, running: Running[], now: number): string {
  const clock = clockOf(person, running, now);
  if (clock) return `${minutesText(leftOf(clock.endsAt, now))} to go`;
  return person.excuse && !person.in ? `“${person.excuse}”` : person.line;
}
