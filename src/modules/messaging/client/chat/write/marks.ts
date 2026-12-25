import { CHAT_LIMITS } from '../../../shared/chat';

export interface Change { from: number; to: number; text: string; /** What is selected afterwards. */ start: number; end: number }

/** Puts a mark such as `**` around the selected words, or takes it off again. */
export function mark(text: string, start: number, end: number, sign: string): Change | null {
  while (start < end && /\s/.test(text[start])) start += 1;
  while (end > start && /\s/.test(text[end - 1])) end -= 1;
  if (start === end) return null;
  const words = text.slice(start, end);
  const long = sign.length;
  if (words.length > 2 * long && words.startsWith(sign) && words.endsWith(sign)) return { from: start, to: end, text: words.slice(long, -long), start, end: end - 2 * long };
  if (text.slice(start - long, start) === sign && text.slice(end, end + long) === sign) return { from: start - long, to: end + long, text: words, start: start - long, end: end - long };
  return { from: start, to: end, text: `${sign}${words}${sign}`, start: start + long, end: end + long };
}

/** What is being typed right before the caret that can be finished: a name after "@", an emoji after ":". */
export function unfinished(text: string, caret: number): { sign: '@' | ':'; word: string; from: number } | null {
  const found = /(?:^|[\s(])([@:])([\p{L}\p{N}_]*)$/u.exec(text.slice(Math.max(0, caret - 40), caret));
  if (!found || (found[1] === ':' && found[2].length < 2)) return null;
  return { sign: found[1] as '@' | ':', word: found[2].toLowerCase(), from: caret - found[2].length - 1 };
}

/** Longer than one message may be: several, cut where a line or a word ends. */
export function split(text: string, most: number = CHAT_LIMITS.text): string[] {
  const parts: string[] = [];
  let rest = text.trim();
  while (rest.length > most) {
    const cut = Math.max(rest.lastIndexOf('\n', most), rest.lastIndexOf(' ', most));
    const at = cut > most / 2 ? cut : most;
    parts.push(rest.slice(0, at).trim());
    rest = rest.slice(at).trim();
  }
  return rest ? [...parts, rest] : parts;
}
