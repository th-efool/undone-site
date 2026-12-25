import 'server-only';

/** Clocks two friends ran next to each other, before the study rooms took over. Their prints stay in the album. */
export const BESIDE = 5 * 60_000;
/** No sign of life for this long before the end, and somebody had left. */
const GONE_MS = 4 * 60_000;

type Times = { joinedAt: Date; seenAt: Date; leftAt: Date | null };
/** How long somebody was there: until it rang, they stood up, or the last sign of life of whoever just went silent. */
export function stay(endsAt: Date, { joinedAt, seenAt, leftAt }: Times): number {
  const silent = endsAt.getTime() - seenAt.getTime() > GONE_MS;
  const to = Math.min(endsAt.getTime(), (leftAt ?? (silent ? seenAt : endsAt)).getTime());
  return Math.max(0, to - joinedAt.getTime());
}
