import { numeral, type Grade } from './grades';
import { MISSING_DAYS } from './partners';

/**
 * What Undone writes when friends poke each other, and what it says itself. The sender picks nothing but the person;
 * the line is chosen from what is true about both. `{name}` is whoever gets it.
 */
export interface NudgeFacts {
  /** The streak that ends tonight if they do nothing. */
  streak: number;
  /** Days since their last one that counted, 0 when that was yesterday or never. */
  away: number;
  /** Minutes until today counts for them. */
  minutes: number;
  /** The hour where they are. */
  hour: number;
  /** The sender has done today's goal. */
  senderDone: boolean;
  /** Every other partner of the sender is done already. */
  last: boolean;
  /** Both share a goal, and they have not done today’s part. */
  pledge: boolean;
}

type When = (facts: NudgeFacts) => boolean;
const streak: When = (facts) => facts.streak >= 2;
const late: When = (facts) => facts.hour >= 20;
const done: When = (facts) => facts.senderDone;
const away: When = (facts) => facts.away >= 2;
const pledge: When = (facts) => facts.pledge;
const pledgeDone: When = (facts) => facts.pledge && facts.senderDone;
const last: When = (facts) => facts.last;
const always: When = () => true;
/** Gone for days: no jokes about it, and nothing they owe anybody. */
const missing: When = (facts) => facts.away >= MISSING_DAYS;

const LINES: readonly [When, string][] = [
  [last, 'Everyone else is done. I said you were parking.'],
  [last, 'There’s a {name}-shaped gap here. It’s not flattering.'],
  [last, 'You’re the only one still asleep. It’s a cute sleep, but still.'],
  [streak, 'Your {streak}-day streak called. It asked if you’re OK.'],
  [streak, 'I’ve told people about your {streak} days. Please don’t make this awkward.'],
  [streak, 'Somewhere, a {streak}-day streak is looking at the clock. It’s yours.'],
  [streak, 'Day {next} is {minutes} away. You’ve done harder things before breakfast.'],
  [streak, '{streak} days in a row, {name}. We’re not stopping on a day like this.'],
  [late, 'There’s still time. I checked. Twice.'],
  [late, 'One last thing before bed. Your pillow can wait.'],
  [late, 'It’s late and your day isn’t done. I notice these things.'],
  [done, 'Your half of our bead is still missing. I checked.'],
  [done, 'I’ve done mine. I’m not saying anything. I’m just saying.'],
  [done, 'I did mine and now I’m unbearable about it. Come and join me.'],
  [away, 'You stopped right before the good part. How do you sleep?'],
  [away, 'No speech. A little bit today, and you’re back.'],
  [away, 'We kept your seat warm. It’s getting weird. Please come back.'],
  [pledge, 'We said we’d do this together. I’m here. Where are you?'],
  [pledge, 'Our goal is looking at me. I’m looking at you.'],
  [pledgeDone, 'I’ve done my half of today. The other half has your name on it.'],
  [done, 'I moved over for you. Ten minutes and we both get a bead.'],
  [always, 'It’s a few minutes. You’ve spent longer choosing a font.'],
  [always, 'This is a gentle nudge. The next one is identical.'],
  [always, 'Do it now and be smug for the rest of the day.'],
  [always, 'Bare minimum accepted. Celebrated, even.'],
  [always, 'You and me, both done today. Go.'],
  [always, 'Whatever you’re scrolling, it won’t remember you tomorrow.'],
  [always, 'Future you sent me. They’re a bit annoyed.'],
  [always, 'Quick, {name}. Learn something you can bother me with later.'],
];

/** What somebody can answer instead of coming. */
export const EXCUSES = ['I’m on a train', 'Life happened', 'Tomorrow. Properly.', 'I have none and feel wonderful'] as const;

/** What goes with something left for a friend, for whoever has no words of their own. */
export const LEFT_LINES = [
  'You did it. I knew before you did.',
  'This was waiting here all day. So was I.',
  'If you’re reading this, the hard part is over.',
  'Proof that you showed up. Put it next to you.',
  'I carried this all the way here. Be impressed.',
  'For somebody who does what they say.',
] as const;

const CHEERS: readonly string[] = [
  'I saw that. Very good. Carry on.',
  'Look at you, finishing things.',
  'Standing ovation. I’m alone in my kitchen, but still.',
  'You did it again. At this point it’s just who you are.',
  'I’m telling everyone. I hope that’s fine.',
];
const STREAK_CHEERS: readonly string[] = [
  '{streak} days in a row. Do you even know how to stop?',
  'Day {streak}. I’m running out of ways to be impressed.',
];

const BIG_CHEERS: Readonly<Record<string, readonly string[]>> = {
  GRADE: ['Grade {n}. Knew it.', 'Look at you, grade {n}. Do I have to stand up now?', 'Grade {n}! I’d like to say I saw it coming. I did.'],
  STREAK: ['{n} days. That’s not a streak, that’s a personality.', '{n} days in a row. I’m genuinely impressed, and it annoys me.'],
  WON_BACK: ['You went back for it. Of course you did.', '{n} days, back where they belong.'],
  BRACELET: ['A whole bracelet. That’s a lot of days.', 'Finished a bracelet? Show me.'],
  FINISHED: ['You finished a whole course. Who does that? You do.', 'All of it, to the end. I’m proud of you.'],
};

/** What a cheer says. `big`: something they pulled off lately. */
export function cheerLine(streakDays: number, seed: number, big?: { kind: string; data: unknown }): string {
  if (big && BIG_CHEERS[big.kind]) {
    const { grade, days } = (big.data ?? {}) as { grade?: Grade; days?: number };
    return BIG_CHEERS[big.kind][seed % BIG_CHEERS[big.kind].length].replace('{n}', grade ? numeral(grade) : String(days ?? ''));
  }
  const lines = streakDays >= 3 ? [...STREAK_CHEERS, ...CHEERS] : CHEERS;
  return lines[seed % lines.length].replace('{streak}', String(streakDays));
}

const count = (value: number, one: string) => `${value} ${one}${value === 1 ? '' : 's'}`;
const fill = (line: string, facts: NudgeFacts, name: string) =>
  line.replace('{streak}', String(facts.streak)).replace('{next}', String(facts.streak + 1)).replace('{minutes}', count(facts.minutes, 'minute')).replace('{name}', name);

const HELLOS: readonly string[] = [
  'Haven’t seen you in a while, {name}. How are you?',
  'It’s quieter here without you.',
  'No pressure. I just wanted to say hi.',
  'Come and sit with me for ten minutes?',
  'You crossed my mind, so here’s a wave.',
];
const turnedBy = <T,>(list: readonly T[], seed: number) => list.map((_, index) => list[(index + seed) % list.length]);

/** Everything that fits, the most personal first, turned so that it is not the same line every day. */
export function nudgeLines(facts: NudgeFacts, name: string, seed: number): string[] {
  if (missing(facts)) return turnedBy(HELLOS, seed).map((line) => fill(line, facts, name));
  const fitting = LINES.filter(([when]) => when(facts));
  const personal = fitting.filter(([when]) => when !== always);
  return [...turnedBy(personal, seed), ...turnedBy(fitting.filter(([when]) => when === always), seed)].map(([, line]) => fill(line, facts, name));
}

/** The evening reminder, from Undone itself. */
export function reminder({ streak: days, minutes, friend }: { streak: number; minutes: number; friend: string | null }, seed: number): string {
  const time = count(minutes, 'minute');
  const lines = [
    ...(friend ? [`You and ${friend} are in this together. ${time} to go for your half of today.`, `${friend} is counting on you tonight. ${time}, and you’re even.`] : []),
    ...(days >= 2 ? [`${time} between you and day ${days + 1}.`, `Your ${days} days are still safe. ${time} more and they stay that way.`] : []),
  ];
  return lines.length ? lines[seed % lines.length] : `${time} and today counts.`;
}
