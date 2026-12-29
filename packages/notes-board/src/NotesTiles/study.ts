/** Study cards made from ordinary notes: `Question :: Answer`, or a highlighted word to be hidden. Pure, no DOM. */

export interface StudyCard {
  /** Which covered part of a picture is asked for. */
  cover?: number;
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

/** Days until a card comes back. Before an exam the steps shrink, so each card is seen again in time. */
function gap(step: number, now: Date, exam?: string | null): number {
  const usual = STEPS[step - 1];
  if (!exam) return usual;
  const [y, m, d] = exam.split('-').map(Number);
  const left = Math.round((new Date(y, m - 1, d).getTime() - new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime()) / 864e5);
  return left > 1 ? Math.max(1, Math.min(usual, left - 1, Math.ceil(left * 0.4))) : usual;
}
const stepAfter = (grade: Exclude<Grade, 'again'>, memory?: Memory) => Math.min(STEPS.length, (memory?.step ?? 0) + (grade === 'easy' ? 2 : 1));

export function remember(memory: Memory | undefined, grade: Grade, now = new Date(), exam?: string | null): Memory {
  if (grade === 'again') return { step: 0, due: dayKey(now) };
  const step = stepAfter(grade, memory);
  return { step, due: dayKey(now, gap(step, now, exam)) };
}

export const daysUntil = (grade: Exclude<Grade, 'again'>, memory?: Memory, exam?: string | null, now = new Date()) => gap(stepAfter(grade, memory), now, exam);

/** The same card asked from the other side, with a memory of its own. */
export const turned = (card: StudyCard): StudyCard => ({ key: `<${card.key}`, question: card.answer, answer: card.question });

/** What is asked today: the shakiest first, and never more than somebody can do. The rest simply waits. */
export function today<T extends { memory?: Memory }>(cards: readonly T[], most: number, now = new Date()): T[] {
  return cards.filter((card) => isDue(card.memory, now)).sort((a, b) => Number(!a.memory) - Number(!b.memory) || (a.memory?.step ?? 0) - (b.memory?.step ?? 0)).slice(0, most);
}

/** Whether a typed answer is right, small slips aside. */
export function sameAnswer(typed: string, answer: string): boolean {
  const flat = (text: string) => text.toLowerCase().normalize('NFKD').replace(/[^\p{L}\d]/gu, '');
  const [a, b] = [flat(typed), flat(answer)];
  if (!a || !b) return false;
  if (a === b) return true;
  if (b.length < 5 || /\d/.test(b) || Math.abs(a.length - b.length) > 1) return false;
  let [i, j, slips] = [0, 0, 0];
  while (i < a.length && j < b.length) {
    if (a[i] === b[j]) { i += 1; j += 1; continue; }
    slips += 1;
    if (a.length >= b.length) i += 1;
    if (b.length >= a.length) j += 1;
  }
  return slips + (a.length - i) + (b.length - j) <= 1;
}
