/**
 * Everything people can collect. Worked out from what already happened (`server/badges.ts`), never taken away again.
 * Each has a picture, `public/images/people/badges/<key>.webp`; a badge nobody has yet is that picture in pencil, a surprise is a closed door.
 */
export interface BadgeKind {
  key: string;
  name: string;
  /** What is counted, for one and for more. */
  unit: readonly [one: string, more: string];
  /** How many it takes, and what we say then. */
  tiers: readonly (readonly [count: number, line: string])[];
  /** Nobody is told about it before somebody has it. */
  surprise?: true;
}

const ALL = [
  { key: 'on-a-roll', name: 'On a Roll', unit: ['day in a row', 'days in a row'], tiers: [[7, 'A whole week without a gap.'], [30, 'Thirty in a row. The neighbours are talking.'], [100, 'A hundred in a row. Somebody call the papers.'], [365, 'A year. Every single day of it.']] },
  { key: 'still-here', name: 'Still Here', unit: ['day', 'days'], tiers: [[10, 'Ten days. Gaps are fine, coming back counts.'], [50, 'Fifty days, and still turning up.'], [200, 'Two hundred days. Part of the furniture.'], [500, 'Five hundred. They should name a chair after you.']] },
  { key: 'not-even-sunday', name: 'Not Even Sunday', unit: ['full week', 'full weeks'], tiers: [[1, 'Monday to Sunday, no day off.'], [5, 'Five full weeks. Sunday has given up.'], [20, 'Twenty full weeks. What is a weekend?']] },
  { key: 'overdid-it', name: 'Overdid It', unit: ['huge day', 'huge days'], tiers: [[1, 'Three days’ worth in one go.'], [5, 'Five huge days. Please have some water.'], [25, 'Twenty-five. We are not worried. You are worried.']] },
  { key: 'where-were-we', name: 'Where Were We?', unit: ['comeback', 'comebacks'], tiers: [[1, 'Gone for a week, then back as if nothing happened.']], surprise: true },
  { key: 'look-who-it-is', name: 'Look Who It Is', unit: ['streak won back', 'streaks won back'], tiers: [[1, 'Lost a streak and went back for it.'], [3, 'Three streaks brought home.']] },
  { key: 'before-the-kettle', name: 'Before the Kettle', unit: ['early morning', 'early mornings'], tiers: [[1, 'Done before seven. The kettle was still cold.'], [7, 'Seven early mornings. The birds know you.'], [30, 'Thirty. You wake the rooster.']] },
  { key: 'should-be-asleep', name: 'Should Be Asleep', unit: ['late night', 'late nights'], tiers: [[1, 'Done between midnight and four. Go to bed.']], surprise: true },
  { key: 'by-a-whisker', name: 'By a Whisker', unit: ['close call', 'close calls'], tiers: [[1, 'In with minutes left on the clock.']], surprise: true },
  { key: 'plus-one', name: 'Plus One', unit: ['person', 'people'], tiers: [[1, 'Somebody came because of you.'], [3, 'Three people came because of you.'], [10, 'Ten people. This is your party now.']] },
  { key: 'same-frame', name: 'Same Frame', unit: ['day with the same friend', 'days with the same friend'], tiers: [[7, 'A week of photos with the same friend.'], [30, 'Thirty photos together. You blink at the same time.'], [100, 'A hundred photos together. That fills an album.']] },
  { key: 'everybody-look-up', name: 'Everybody Look Up', unit: ['full photo', 'full photos'], tiers: [[1, 'Three or more, and nobody missing.'], [7, 'Seven photos with nobody missing.'], [30, 'Thirty full photos. How do you do it?']] },
  { key: 'pull-up-a-chair', name: 'Pull Up a Chair', unit: ['evening', 'evenings'], tiers: [[1, 'An evening next to a friend.'], [10, 'Ten evenings side by side.'], [50, 'Fifty evenings. The chair has your shape.']] },
  { key: 'left-you-something', name: 'Left You Something', unit: ['thing left', 'things left'], tiers: [[1, 'Left something for a friend to find.'], [10, 'Ten little surprises.'], [50, 'Fifty. Better than the postman.']] },
  { key: 'worth-a-nudge', name: 'Worth a Nudge', unit: ['nudge that worked', 'nudges that worked'], tiers: [[1, 'One nudge, and they came.'], [10, 'Ten nudges that worked.'], [50, 'Fifty. People come when you call.']] },
  { key: 'took-the-hint', name: 'Took the Hint', unit: ['hint taken', 'hints taken'], tiers: [[1, 'Got nudged and got up.'], [10, 'Ten hints taken, hardly any sighing.'], [50, 'Fifty. You could also just come by yourself.']] },
  { key: 'the-dog-ate-it', name: 'The Dog Ate It', unit: ['excuse', 'excuses'], tiers: [[10, 'Ten excuses, each better than the last.']], surprise: true },
  { key: 'good-as-my-word', name: 'Good as My Word', unit: ['promise kept', 'promises kept'], tiers: [[1, 'Said it, did it.'], [5, 'Five promises kept.'], [20, 'Twenty. You could sell insurance.']] },
  { key: 'same-again', name: 'Same Again?', unit: ['promise with the same friend', 'promises with the same friend'], tiers: [[2, 'Kept one together, then did it again.'], [5, 'Five with the same friend. You two.']] },
  { key: 'got-everyone-here', name: 'Got Everyone Here', unit: ['friend', 'friends'], tiers: [[5, 'Five friends in one place.'], [15, 'Fifteen friends. Bring more chairs.'], [40, 'Forty friends. Rent a hall.']] },
  { key: 'full-boat', name: 'Full Boat', unit: ['person in your group', 'people in your group'], tiers: [[5, 'You made a group and five people are in it.'], [20, 'Twenty on board.'], [50, 'Fifty. Everybody to the middle, please.']] },
  { key: 'pen-pals', name: 'Pen Pals', unit: ['day of writing', 'days of writing'], tiers: [[7, 'Seven days of writing to each other.'], [30, 'Thirty days of letters.'], [100, 'A hundred days. Keep them in a shoebox.']] },
] as const satisfies readonly BadgeKind[];

export type BadgeKey = (typeof ALL)[number]['key'];
export const BADGES: readonly (BadgeKind & { key: BadgeKey })[] = ALL;
/** How far somebody is with each. */
export type BadgeCounts = Record<BadgeKey, number>;

export const badgeOf = (key: string): BadgeKind | undefined => BADGES.find((badge) => badge.key === key);
/** The tier that many are worth; 0 for not yet. */
export const tierOf = ({ tiers }: Pick<BadgeKind, 'tiers'>, count: number) => tiers.filter(([needed]) => count >= needed).length;
/** "18 of 30 days in a row", and how far that is from 0 to 1. Null when there is nothing left to get. */
export function nextStep({ tiers, unit }: Pick<BadgeKind, 'tiers' | 'unit'>, count: number): { text: string; share: number } | null {
  const next = tiers.find(([needed]) => count < needed)?.[0];
  return next ? { text: `${count} of ${next} ${unit[next === 1 ? 0 : 1]}`, share: count / next } : null;
}
