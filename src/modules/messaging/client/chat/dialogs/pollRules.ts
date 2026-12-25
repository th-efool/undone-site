import { CHAT_LIMITS, type SendBody } from '../../../shared/chat';

export interface PollDraft { question: string; options: string[]; hidden: boolean; many: boolean; quiz: boolean; right: number | null; why: string }
export const NEW_POLL: PollDraft = { question: '', options: ['', ''], hidden: true, many: false, quiz: false, right: null, why: '' };

/** Writes one answer; as soon as the last one has something in it, there is an empty one under it. */
export function writeOption(draft: PollDraft, index: number, text: string): PollDraft {
  const options = draft.options.map((option, at) => (at === index ? text : option));
  if (options.at(-1)?.trim() && options.length < CHAT_LIMITS.pollOptions) options.push('');
  return { ...draft, options };
}
/** Takes an answer out; the right one of a quiz stays the right one. */
export function dropOption(draft: PollDraft, index: number): PollDraft {
  const options = draft.options.filter((_, at) => at !== index);
  if (options.length < 2 || options.at(-1)?.trim()) options.push('');
  return { ...draft, options, right: draft.right === null || draft.right === index ? null : draft.right - Number(draft.right > index) };
}
/** A quiz has one right answer, so nobody can tick several. */
export const setQuiz = (draft: PollDraft, quiz: boolean): PollDraft => ({ ...draft, quiz, many: quiz ? false : draft.many });

/** What is still missing, or null when it can go. */
export function pollProblem({ question, options, quiz, right }: PollDraft): string | null {
  const written = options.map((option) => option.trim()).filter(Boolean);
  if (!question.trim()) return 'Ask something first.';
  if (written.length < 2) return 'It needs two answers.';
  if (new Set(written.map((option) => option.toLowerCase())).size < written.length) return 'Two answers are the same.';
  return quiz && (right === null || !options[right]?.trim()) ? 'Tick the right answer.' : null;
}
export function pollBody({ question, options, hidden, many, quiz, right, why }: PollDraft): NonNullable<SendBody['poll']> {
  const written = options.flatMap((option, index) => (option.trim() ? [{ text: option.trim(), index }] : []));
  return {
    question: question.trim(), options: written.map(({ text }) => text), hidden, many,
    ...(quiz && { quiz: { right: written.findIndex(({ index }) => index === right), ...(why.trim() && { why: why.trim() }) } }),
  };
}
