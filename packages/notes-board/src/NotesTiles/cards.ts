/** A card on a board: its first line is what one sees, the lines under it are its notes and steps. Pure, no DOM. */
export interface Step { text: string; done: boolean }
export interface CardMore { steps: Step[]; notes: string }
const STEP = /^\s*- \[( |x)\] (.*)$/i;

export const cardTitle = (card: string) => card.split('\n', 1)[0];
export const withTitle = (card: string, title: string) => [title.replace(/\s*\n\s*/g, ' '), ...card.split('\n').slice(1)].join('\n');

export function cardMore(card: string): CardMore {
  const lines = card.split('\n').slice(1);
  return {
    steps: lines.flatMap((line) => { const m = line.match(STEP); return m ? [{ text: m[2], done: m[1] !== ' ' }] : []; }),
    notes: lines.filter((line) => !STEP.test(line)).join('\n').trim(),
  };
}
export const writeCard = (title: string, { steps, notes }: CardMore): string =>
  [title.replace(/\s*\n\s*/g, ' ').trim(), ...steps.filter(({ text }) => text.trim()).map(({ text, done }) => `- [${done ? 'x' : ' '}] ${text.replace(/\n/g, ' ').trim()}`), notes.trim()].filter(Boolean).join('\n');
