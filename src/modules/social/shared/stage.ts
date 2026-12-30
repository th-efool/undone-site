import { addDays, daysBetween } from './rules';

/** The badges still ask who could have been there: a friend counts for this many days after their last one, or after becoming one. */
export const QUIET_DAYS = 5;
/** So many creatures fit where only a few can be shown. */
export const FEW = 10;

const WORDS = ['none', 'one', 'both', 'all three', 'all four', 'all five', 'all six', 'all seven', 'all eight', 'all nine', 'all ten'];
/** "all seven", "both". */
export const allOf = (count: number) => WORDS[count] ?? `all ${count}`;
export const listOf = (names: readonly string[]) => (names.length < 3 ? names.join(' and ') : names.length === 3 ? `${names[0]}, ${names[1]} and ${names[2]}` : `${names[0]}, ${names[1]} and ${names.length - 2} more`);
export const belongs = (day: string, doneDays: readonly string[], since: string) =>
  since <= day && (daysBetween(since, day) < QUIET_DAYS || doneDays.some((done) => done >= addDays(day, -QUIET_DAYS) && done <= day));

/** What the stage says about itself; the second half is the one that matters. `people`: me and my partners. */
export function headline(people: readonly { id: string; name: string; in: boolean; room: unknown }[], me: string): [plain: string, loud: string] {
  const say = (list: typeof people) => [...list].sort((a, b) => Number(b.id === me) - Number(a.id === me)).map((one) => (one.id === me ? 'You' : one.name));
  const are = (list: typeof people) => (list.length > 1 || list[0].id === me ? 'are' : 'is');
  if (people.length < 2) return ['It’s quiet', 'in here'];
  const [studying, up, missing] = [people.filter(({ room }) => room), people.filter((one) => one.in), people.filter((one) => !one.in)];
  if (studying.length) return [listOf(say(studying)), `${are(studying)} studying`];
  if (!missing.length) return people.length === 2 ? [`${listOf(say(people))} are`, 'both done'] : ['Everybody’s', 'done today'];
  if (!up.length) return ['Nobody’s', 'done yet'];
  if (missing.length === 1 && people.length > 2) return missing[0].id === me ? ['Everybody’s done', 'but you'] : ['Everybody’s done but', missing[0].name];
  return [listOf(say(up)), `${are(up)} done today`];
}
