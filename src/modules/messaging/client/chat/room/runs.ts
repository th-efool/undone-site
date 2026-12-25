import { RUN_SECONDS } from '../../../shared/chat';
import type { Shown } from '../store';
import { sameDay } from '../words';

/** Bubbles of one person that belong together. `line`: this is the first thing I have not read. */
export interface Run { key: string; service: boolean; messages: Shown[]; line: boolean }
export interface Day { day: string; runs: Run[] }

/** The same while a message is on its way and after the server has it, so the bubble stays the same one. */
export const keyOf = ({ clientId, id }: Shown) => clientId ?? id;

/** Messages by day, and in each day the ones that belong together: same person, at most two minutes apart. */
export function group(messages: Shown[], lineSeq: number | null): Day[] {
  const days: Day[] = [];
  let before: Shown | null = null;
  for (const message of messages) {
    if (!before || !sameDay(before.at, message.at)) { days.push({ day: message.at, runs: [] }); before = null; }
    const { runs } = days[days.length - 1];
    const service = message.kind === 'SERVICE';
    const line = message.seq === lineSeq;
    const goesOn = before && !line && !service && before.kind !== 'SERVICE' && before.author.id === message.author.id && Date.parse(message.at) - Date.parse(before.at) <= RUN_SECONDS * 1000;
    if (goesOn) runs[runs.length - 1].messages.push(message);
    else runs.push({ key: keyOf(message), service, messages: [message], line });
    before = message;
  }
  return days;
}

/** Where the "New" line goes: the first message from somebody else that I had not read, or null. */
export const firstNew = (messages: Shown[], readSeq: number): number | null => messages.find(({ seq, mine, state, kind }) => seq > readSeq && !mine && !state && kind !== 'SERVICE')?.seq ?? null;
