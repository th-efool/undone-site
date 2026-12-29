/** Study cards made from ordinary notes: `Question :: Answer`, or a highlighted word to be hidden. Pure, no DOM. */

export interface StudyCard {
  /** Same words, same card, so its history survives edits elsewhere in the note. */
  key: string;
  question: string;
  answer: string;
}

/** How a card is remembered: which step it is on, and the day it comes back. */
export interface Memory {
  step: number;
  due: string;
}

export type Grade = 'again' | 'good' | 'easy';

const STEPS = [1, 3, 7, 16, 35, 80, 180];

/** `lines` keep their highlights as `==word==`. */
export function cardsIn(lines: readonly string[], heading = ''): StudyCard[] {
  return lines.flatMap((line) => {
    const pair = line.match(/^(.+?)\s*::\s*(.+)$/);
    const plain = (text: string) => text.replace(/==/g, '').trim();
    if (pair) return [{ key: plain(pair[1]), question: plain(pair[1]), answer: plain(pair[2]) }];
    return [...line.matchAll(/==([^=]+)==/g)].map((mark) => {
      const hidden = `${line.slice(0, mark.index)}_____${line.slice(mark.index + mark[0].length)}`;
      const question = plain(hidden);
      return { key: `${question}|${mark[1]}`, question: question === '_____' && heading ? `${heading}: _____` : question, answer: mark[1].trim() };
    });
  });
}

const dayKey = (now: Date, ahead = 0) => {
  const day = new Date(now.getFullYear(), now.getMonth(), now.getDate() + ahead);
  return `${day.getFullYear()}-${String(day.getMonth() + 1).padStart(2, '0')}-${String(day.getDate()).padStart(2, '0')}`;
};

export const isDue = (memory: Memory | undefined, now = new Date()) => !memory || memory.due <= dayKey(now);

export function remember(memory: Memory | undefined, grade: Grade, now = new Date()): Memory {
  if (grade === 'again') return { step: 0, due: dayKey(now) };
  const step = Math.min(STEPS.length, (memory?.step ?? 0) + (grade === 'easy' ? 2 : 1));
  return { step, due: dayKey(now, STEPS[step - 1]) };
}

export const daysUntil = (grade: Exclude<Grade, 'again'>, memory?: Memory) =>
  STEPS[Math.min(STEPS.length, (memory?.step ?? 0) + (grade === 'easy' ? 2 : 1)) - 1];
