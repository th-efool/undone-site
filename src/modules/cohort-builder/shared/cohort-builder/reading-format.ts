/**
 * Reading presentation for retained article/PDF/note text. Pure and inert: produces plain
 * text blocks (never HTML), so the player renders them as React text nodes.
 */

export type ReadingBlock =
  | { kind: 'heading'; level: number; text: string }
  | { kind: 'paragraph'; text: string }
  | { kind: 'list'; items: string[] };

const HEADING = /^(#{1,6})[ \t]+(.+?)\s*#*\s*$/;
const BULLET = /^\s*(?:[-*•]|\d+[.)])\s+(.*)$/;
const GENERIC_HEADING = /^(overview|introduction|summary|background|contents|general)$/i;

/** Removes citation markers like [12], [a], [citation needed] and inline markdown emphasis. */
export function cleanReadingText(text: string): string {
  return text
    .replace(/(?:\[(?:\d+|[a-z]|citation needed|note \d+)\])+(?::\s?\d+(?:[–-]\d+)?)?/gi, '')
    .replace(/(\*\*|__)(.+?)\1/g, '$2')
    .replace(/(^|[^*\w])\*(?!\s)([^*\n]+?)\*(?!\w)/g, '$1$2')
    .replace(/[ \t]{2,}/g, ' ')
    .replace(/ +([.,;:!?])/g, '$1')
    .trim();
}

export function parseReadingBlocks(text: string): ReadingBlock[] {
  const blocks: ReadingBlock[] = [];
  let paragraph: string[] = [];
  let list: string[] = [];
  const flushParagraph = () => {
    const joined = cleanReadingText(paragraph.join(' '));
    if (joined) blocks.push({ kind: 'paragraph', text: joined });
    paragraph = [];
  };
  const flushList = () => {
    const items = list.map(cleanReadingText).filter(Boolean);
    if (items.length) blocks.push({ kind: 'list', items });
    list = [];
  };
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line) { flushParagraph(); flushList(); continue; }
    const heading = HEADING.exec(line);
    if (heading) {
      flushParagraph(); flushList();
      const headingText = cleanReadingText(heading[2]);
      if (headingText) blocks.push({ kind: 'heading', level: heading[1].length, text: headingText });
      continue;
    }
    const bullet = BULLET.exec(raw);
    if (bullet) { flushParagraph(); list.push(bullet[1]); continue; }
    flushList();
    paragraph.push(line);
  }
  flushParagraph(); flushList();
  return blocks;
}

export function readingMinutes(text: string): number {
  const words = text.trim() ? text.trim().split(/\s+/).length : 0;
  return Math.max(1, Math.round(words / 200));
}

function headingsOf(text: string): Array<{ index: number; level: number; text: string }> {
  const out: Array<{ index: number; level: number; text: string }> = [];
  const re = /^(#{1,6})[ \t]+(.+?)\s*#*\s*$/gm;
  for (let m = re.exec(text); m; m = re.exec(text)) {
    const clean = cleanReadingText(m[2]);
    if (clean) out.push({ index: m.index, level: m[1].length, text: clean });
  }
  return out;
}

/**
 * A learner-facing title for a reading chunk: its first specific heading (a generic one such as
 * "Overview" is qualified by its parent), else the nearest heading before it in the source
 * ("X (continued)"), else null so the caller keeps its own fallback.
 */
export function readingChunkTitle(chunkText: string, sourceText?: string, chunkStart?: number): string | null {
  const own = headingsOf(chunkText);
  const before = sourceText !== undefined && chunkStart !== undefined
    ? headingsOf(sourceText.slice(0, chunkStart)) : [];
  if (own.length) {
    const specific = own.find(h => !GENERIC_HEADING.test(h.text));
    const first = own[0];
    if (!GENERIC_HEADING.test(first.text)) return first.text;
    const parent = [...before].reverse().find(h => h.level < first.level && !GENERIC_HEADING.test(h.text))
      ?? own.find(h => h.level < first.level);
    if (parent) return `${parent.text}: ${first.text}`;
    return specific?.text ?? first.text;
  }
  const last = [...before].reverse().find(h => !GENERIC_HEADING.test(h.text));
  return last ? `${last.text} (continued)` : null;
}

/** True for placeholder titles such as "Part 3" or "Part 3: Key Concept". */
export function isPlaceholderTitle(title: string | undefined): boolean {
  return !title || /^part \d+(?::\s*key concept)?$/i.test(title.trim());
}
