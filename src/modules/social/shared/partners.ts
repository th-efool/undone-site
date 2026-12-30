import { addDays, daysBetween } from './rules';

/** More than these nobody can keep an eye on. */
export const MAX_PARTNERS = 12;
/** After so many quiet days a friend counts as missing, and any friend may say hello, not only a partner. */
export const MISSING_DAYS = 5;
/** Somebody who left for good is left alone. */
export const GONE_DAYS = 90;
/** One hello a week from a friend who is no partner. */
export const HELLO_EVERY = 7;
/** Asked again after a no, a partner request is not announced for this long. */
export const QUIET_NO_DAYS = 30;

export interface PartnerRow { partnerById: string | null; partnerAt: Date | null; partnerNoId: string | null }
/** `asked`: I wait for their yes, and a no looks the same. `asking`: they wait for mine. */
export type PartnerState = 'partner' | 'asked' | 'asking' | 'none';
export function partnerState({ partnerById, partnerAt, partnerNoId }: PartnerRow, userId: string): PartnerState {
  if (partnerAt) return 'partner';
  if (!partnerById) return 'none';
  if (partnerById === userId) return 'asked';
  return partnerNoId === userId ? 'none' : 'asking';
}

export const isMissing = (away: number | null): away is number => away !== null && away >= MISSING_DAYS && away <= GONE_DAYS;

/** What the page asks in a popup: pick a partner, or say hello to somebody who is missing. */
export const PROMPTS = ['partner', 'missing'] as const;
export type PromptKind = (typeof PROMPTS)[number];
export type Prompts = Partial<Record<PromptKind, { on: string; times: number }>>;
/** How many days it keeps quiet after each time it was sent away. */
const WAITS = [3, 7, 14, 30];
export function readPrompts(saved: unknown): Prompts {
  const value = (saved && typeof saved === 'object' ? saved : {}) as Record<string, { on?: unknown; times?: unknown } | undefined>;
  return Object.fromEntries(PROMPTS.flatMap((kind) => {
    const { on, times } = value[kind] ?? {};
    return typeof on === 'string' && typeof times === 'number' ? [[kind, { on, times }]] : [];
  }));
}
/** The one popup of today, if any: never two on one day, and rarer each time it was not wanted. */
export function duePrompt(prompts: Prompts, today: string, wanted: Record<PromptKind, boolean>): PromptKind | null {
  if (PROMPTS.some((kind) => prompts[kind]?.on === today)) return null;
  return PROMPTS.find((kind) => {
    const last = prompts[kind];
    return wanted[kind] && (!last || !last.times || daysBetween(last.on, today) >= WAITS[Math.min(last.times, WAITS.length) - 1]);
  }) ?? null;
}
/** After it was shown. `did`: they took it up, so the next one does not have to wait longer. */
export const promptShown = (prompts: Prompts, kind: PromptKind, today: string, did = false): Prompts =>
  ({ ...prompts, [kind]: { on: today, times: did ? 0 : prompts[kind]?.on === today ? prompts[kind].times : (prompts[kind]?.times ?? 0) + 1 } });

export const helloSince = (today: string) => addDays(today, -HELLO_EVERY);
