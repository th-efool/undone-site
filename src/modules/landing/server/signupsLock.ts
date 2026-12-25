import 'server-only';
import { createHash, createHmac, timingSafeEqual } from 'node:crypto';
import { countTry } from '@/src/server/infrastructure/rateLimit';

export const COOKIE = 'signups_key';
export const HOURS = 12;

const same = (a: string, b: string) => timingSafeEqual(createHash('sha256').update(a).digest(), createHash('sha256').update(b).digest());

/** Null when either setting is missing: the page then stays shut. Changing the password shuts every open page. */
function sign(expires: string): string | null {
  const password = process.env.SIGNUPS_PASSWORD?.trim();
  const secret = process.env.AUTH_SECRET || process.env.NEXTAUTH_SECRET;
  return password && secret ? createHmac('sha256', secret).update(`signups:${expires}:${password}`).digest('hex') : null;
}

/** Without a password and a secret there is nothing to open the page with. */
export const isSetUp = (): boolean => sign('0') !== null;

/** The password is short, so guessing is slowed for one address and for everybody together. */
export async function mayTry(ip: string): Promise<boolean> {
  return (await countTry('signups', ip, 10)) && (await countTry('signups', 'everyone', 40));
}

/** A key for the cookie, or null for a wrong password. */
export function unlock(typed: string, now = Date.now()): string | null {
  const password = process.env.SIGNUPS_PASSWORD?.trim();
  if (!password || !same(typed.trim(), password)) return null;
  const expires = String(now + HOURS * 3_600_000);
  const mark = sign(expires);
  return mark && `${expires}.${mark}`;
}

export function isOpen(key: string | undefined, now = Date.now()): boolean {
  const [expires, mark] = key?.split('.') ?? [];
  if (!expires || !mark || !(Number(expires) > now)) return false;
  const expected = sign(expires);
  return expected !== null && same(mark, expected);
}
