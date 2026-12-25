import type { GroupLink } from '../../../shared/chat';
import { day, moment } from '../does';

const HOUR = 3_600_000;

export const MUTES = [{ value: 1, label: 'For an hour' }, { value: 8, label: 'For 8 hours' }, { value: 24, label: 'For a day' }, { value: 72, label: 'For 3 days' }, { value: null, label: 'Until I turn it back on' }] as const;
/** What the server wants to hear: a time, or `forever`. */
export const muteUntil = (hours: number | null, now = Date.now()) => (hours === null ? 'forever' : new Date(now + hours * HOUR).toISOString());

export const LINK_HOURS = [{ value: 24, label: '1 day' }, { value: 168, label: '7 days' }, { value: 720, label: '30 days' }, { value: null, label: 'No end' }] as const;
export const LINK_USES = [{ value: 1, label: 'One' }, { value: 10, label: '10' }, { value: 50, label: '50' }, { value: null, label: 'Anybody' }] as const;
export const linkOver = ({ expiresAt, maxUses, uses }: GroupLink, now = Date.now()) => (!!expiresAt && Date.parse(expiresAt) <= now) || (maxUses !== null && uses >= maxUses);
/** "Works until 3 January. 2 of 10 came in. You say yes first." */
export function linkFacts(link: GroupLink) {
  const { expiresAt, maxUses, uses, approval } = link;
  return [
    linkOver(link) ? 'It doesn’t work any more' : expiresAt ? `Works until ${day(expiresAt)}` : 'Works until you end it',
    maxUses === null ? (uses ? `${uses} came in with it` : 'Nobody used it yet') : `${uses} of ${maxUses} came in`,
    ...(approval ? ['You say yes first'] : []),
  ].map((fact) => `${fact}.`).join(' ');
}

export type Quick = 'hour' | 'tonight' | 'tomorrow' | 'own';
/** Ready-made times; tonight only while there is a tonight left. */
export function quickTimes(now = new Date()): { value: Exclude<Quick, 'own'>; label: string; at: Date }[] {
  const at = (days: number, hours: number) => { const date = new Date(now); date.setDate(date.getDate() + days); date.setHours(hours, 0, 0, 0); return date; };
  const tonight = at(0, 20);
  return [
    { value: 'hour', label: 'In an hour', at: new Date(now.getTime() + HOUR) },
    ...(tonight.getTime() - now.getTime() > 5 * 60_000 ? [{ value: 'tonight' as const, label: 'Tonight at 20:00', at: tonight }] : []),
    { value: 'tomorrow', label: 'Tomorrow at 9:00', at: at(1, 9) },
  ];
}
export const LATEST_DAYS = 365;
export function timeProblem(at: Date, now = Date.now()) {
  if (Number.isNaN(at.getTime())) return 'Pick a day and a time.';
  if (at.getTime() < now + 60_000) return 'That is already over. Pick a later time.';
  return at.getTime() > now + LATEST_DAYS * 24 * HOUR ? 'A year from now is the longest it can wait.' : null;
}
export const sendsAt = (at: Date) => `Send ${moment(at.toISOString())}`;
