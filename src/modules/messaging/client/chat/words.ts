import { CHAT_LIMITS, type ChatMessage, type ChatPerson, type ChatRow, type Service } from '../../shared/chat';
import { ago } from '@/src/modules/social/shared/ago';
import { plain } from './text/format';

const midnight = (at: string | number) => new Date(at).setHours(0, 0, 0, 0);
/** Whole days between then and today: 0 is today, 1 is yesterday. */
const daysAgo = (at: string) => Math.round((midnight(Date.now()) - midnight(at)) / 86_400_000);
const show = (options: Intl.DateTimeFormatOptions) => { const format = new Intl.DateTimeFormat('en-GB', options); return (at: string) => format.format(new Date(at)); };

export const clock = show({ hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
export const dayAndClock = show({ weekday: 'long', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
const weekday = show({ weekday: 'short' });
const date = show({ day: 'numeric', month: 'short' });
const dateAndYear = show({ day: 'numeric', month: 'short', year: 'numeric' });
const longDay = show({ weekday: 'long', day: 'numeric', month: 'long' });
const longDate = show({ day: 'numeric', month: 'long', year: 'numeric' });
const thisYear = (at: string) => new Date(at).getFullYear() === new Date().getFullYear();

/** The time in a row of the list: "12:41", "Yesterday", "Tue", "3 Dec". */
export function rowTime(at: string): string {
  const days = daysAgo(at);
  if (days <= 0) return clock(at);
  if (days === 1) return 'Yesterday';
  return days < 7 ? weekday(at) : thisYear(at) ? date(at) : dateAndYear(at);
}
export function dayName(at: string): string {
  const days = daysAgo(at);
  if (days <= 0) return 'Today';
  return days === 1 ? 'Yesterday' : thisYear(at) ? longDay(at) : longDate(at);
}
export const sameDay = (a: string, b: string) => midnight(a) === midnight(b);

export const lastHere = (at: string) => `last here ${ago(at).replace('just now', 'a moment ago')}`;
export const minutes = (seconds: number) => `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, '0')}`;
export const size = (bytes: number) => bytes < 1_000_000 ? `${Math.max(1, Math.round(bytes / 1000))} KB` : `${(bytes / 1_000_000).toFixed(bytes < 10_000_000 ? 1 : 0)} MB`;
export const people = (count: number) => `${count} ${count === 1 ? 'person' : 'people'}`;
export const and = (names: string[]) => names.join(', ').replace(/, ([^,]*)$/, ' and $1');

/** What happened, in plain words: "Lena let Tom in". */
export function serviceLine({ what, who, whom, text }: Service, me?: string): string {
  const one = !who ? 'Somebody' : who.id === me ? 'You' : who.name;
  const others = and(whom.map((person) => (person.id === me ? 'you' : person.name)));
  switch (what) {
    case 'made': return `${one} started the group`;
    case 'joined': return others ? `${one} let ${others} in` : `${one} joined`;
    case 'joined-by-link': return `${one} came in with the link`;
    case 'added': return `${one} added ${others}`;
    case 'left': return `${one} left`;
    case 'removed': return `${one} removed ${others}`;
    case 'renamed': return `${one} called the group “${text ?? ''}”`;
    case 'photo': return `${one} changed the picture`;
    case 'pinned': return text ? `${one} pinned “${plain(text)}”` : `${one} pinned a message`;
    case 'place': return `${one} changed the wallpaper`;
    case 'owner': { const owner = others || one; return /^you$/i.test(owner) ? 'You are the owner now' : `${owner} is the owner now`; }
    case 'public': return `${one} opened this cohort to everybody. New people can’t read what was written before they came`;
    case 'friends': return `You and ${[...whom, who].find((person) => person && person.id !== me)?.name ?? 'a friend'} are friends now`;
  }
}

/** A message in one line, for the list and quotes. */
export function inShort({ kind, text, files, service, image }: { kind: ChatMessage['kind']; text: string; files?: number; service?: Service | null; image?: string | null }, me?: string): string {
  if (kind === 'SERVICE') return service ? serviceLine(service, me) : '';
  if (kind === 'VOICE') return 'Voice message';
  const words = plain(text);
  if (kind === 'POLL') return words ? `Poll: ${words}` : 'Poll';
  if (words) return words;
  if (image) return files && files > 1 ? `${files} photos` : 'Photo';
  if (files) return files > 1 ? `${files} files` : 'File';
  return kind === 'CARD' ? 'Something between you' : 'Message deleted';
}
export const isPicture = ({ type }: { type: string }) => type.startsWith('image/') || type.startsWith('video/');
export const messageInShort = (message: ChatMessage, me?: string) => message.gone ? 'Message deleted'
  : inShort({ kind: message.kind, service: message.service, text: message.poll?.question ?? message.text, files: message.files.length, image: message.files.find(isPicture)?.url }, me);

/** A message can be changed for two days. */
export const mayStillChange = ({ at }: { at: string }) => Date.now() - Date.parse(at) < CHAT_LIMITS.editMinutes * 60_000;
export const isGroup = ({ kind }: Pick<ChatRow, 'kind'>) => kind === 'GROUP' || kind === 'COHORT';
/** Readable on white; the same person always has the same one. */
const COLOURS = ['#b4553a', '#1f7a6d', '#7a4fa3', '#1f5fa8', '#8f5a12', '#9a3a6b', '#4a6b1f'];
export const colourOf = ({ id }: Pick<ChatPerson, 'id'>) => COLOURS[[...id].reduce((sum, letter) => (sum * 31 + letter.charCodeAt(0)) >>> 0, 5) % COLOURS.length];
