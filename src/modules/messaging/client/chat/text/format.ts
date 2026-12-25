/** What people type becomes these pieces; `Text.tsx` draws them. Nothing here ever makes HTML. */
export type Piece =
  | string
  | { type: 'bold' | 'italic' | 'struck' | 'spoiler'; inside: Piece[] }
  | { type: 'code' | 'block'; text: string }
  | { type: 'link'; href: string; text: string }
  | { type: 'name'; username: string };

const PAIRS = [['||', 'spoiler'], ['**', 'bold'], ['~~', 'struck'], ['_', 'italic']] as const;
const LINK = /^(?:https?:\/\/|www\.)[^\s<>"`]+/i;
const NAME = /^@([a-z0-9_]{3,30})(?![a-z0-9_])/i;
const WORD = /[\p{L}\p{N}_]/u;

/** A full stop or bracket after an address belongs to the sentence, not to the address. */
function trimLink(link: string): string {
  let end = link.length;
  while (end) {
    const letter = link[end - 1];
    const open = letter === ')' ? '(' : letter === ']' ? '[' : null;
    const so = link.slice(0, end);
    if (open ? so.split(letter).length <= so.split(open).length : !'.,;:!?\'*_~|'.includes(letter)) break;
    end -= 1;
  }
  return link.slice(0, end);
}

/** Where the mark opened at `at` closes, or -1. `snake_case_names` open nothing. */
function closing(text: string, at: number, mark: string): number {
  const from = at + mark.length;
  if (!text[from] || /\s/.test(text[from]) || (mark === '_' && WORD.test(text[at - 1] ?? ''))) return -1;
  for (let end = text.indexOf(mark, from + 1); end > 0; end = text.indexOf(mark, end + 1)) {
    if (!/\s/.test(text[end - 1]) && !(mark === '_' && WORD.test(text[end + 1] ?? ''))) return end;
  }
  return -1;
}

/** Reads `**bold**`, `_italic_`, `~~struck~~`, `||spoiler||`, code, links and @names. Marks without an end stay as they were typed. */
export function parse(text: string): Piece[] {
  const pieces: Piece[] = [];
  let letters = '';
  let at = 0;
  const add = (piece: Piece, length: number) => { if (letters) pieces.push(letters); letters = ''; pieces.push(piece); at += length; };

  while (at < text.length) {
    const letter = text[at];
    const startsWord = !WORD.test(text[at - 1] ?? '');
    if (letter === '`') {
      const block = text.startsWith('```', at) ? text.indexOf('```', at + 3) : -1;
      const code = block > 0 ? text.slice(at + 3, block).replace(/^[a-z0-9+#-]*\n/i, '').replace(/\n$/, '') : '';
      if (code.trim()) { add({ type: 'block', text: code }, block + 3 - at); if (text[at] === '\n') at += 1; continue; }
      const short = /^`([^`\n]+)`/.exec(text.slice(at));
      if (short) { add({ type: 'code', text: short[1] }, short[0].length); continue; }
    } else if (startsWord && 'hHwW'.includes(letter)) {
      const link = trimLink(LINK.exec(text.slice(at))?.[0] ?? '');
      if (/\.|localhost/.test(link)) { add({ type: 'link', href: /^www/i.test(link) ? `https://${link}` : link, text: link.replace(/^(https?:\/\/)?(www\.)?/i, '').replace(/\/$/, '') }, link.length); continue; }
    } else if (startsWord && letter === '@') {
      const name = NAME.exec(text.slice(at, at + 32));
      if (name) { add({ type: 'name', username: name[1] }, name[0].length); continue; }
    } else {
      const pair = PAIRS.find(([mark]) => text.startsWith(mark, at));
      if (pair) {
        const [mark, type] = pair;
        const end = closing(text, at, mark);
        if (end > 0) add({ type, inside: parse(text.slice(at + mark.length, end)) }, end + mark.length - at);
        else { letters += mark; at += mark.length; }
        continue;
      }
    }
    letters += letter;
    at += 1;
  }
  if (letters) pieces.push(letters);
  return pieces;
}

/** One line without marks, for the list, quotes and pins. A spoiler stays hidden there too. */
export function plain(text: string): string {
  const say = (pieces: Piece[]): string => pieces.map((piece) => {
    if (typeof piece === 'string') return piece;
    if (piece.type === 'name') return `@${piece.username}`;
    if (!('inside' in piece)) return piece.text;
    const words = say(piece.inside);
    return piece.type === 'spoiler' ? '▒'.repeat(Math.min(12, words.length)) : words;
  }).join('');
  return say(parse(text)).replace(/\s+/g, ' ').trim();
}

const EMOJI = /^(?:\p{Extended_Pictographic}|\p{Regional_Indicator}{2}|[0-9#*]\uFE0F?\u20E3)/u;
/** How many emoji a message is made of when it holds nothing else and at most three; otherwise 0. */
export function onlyEmoji(text: string): number {
  const tight = text.replace(/\s/g, '');
  if (!tight || tight.length > 60 || !EMOJI.test(tight)) return 0;
  const letters = [...new Intl.Segmenter().segment(tight)];
  return letters.length <= 3 && letters.every(({ segment }) => EMOJI.test(segment)) ? letters.length : 0;
}
