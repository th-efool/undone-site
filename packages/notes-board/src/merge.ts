/** Puts two people's changes to the same thing together. What only one of them changed is taken; where both did, nothing written is lost. */
type Plain = Record<string, unknown>;
const isPlain = (value: unknown): value is Plain => typeof value === 'object' && value !== null && !Array.isArray(value);

/** The same text for the same value, whatever order its keys are in. */
export function canonical(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map((one) => canonical(one ?? null)).join(',')}]`;
  if (!isPlain(value)) return JSON.stringify(value) ?? 'null';
  return `{${Object.keys(value).filter((key) => value[key] !== undefined).sort().map((key) => `${JSON.stringify(key)}:${canonical(value[key])}`).join(',')}}`;
}
const same = (a: unknown, b: unknown) => a === b || canonical(a) === canonical(b);

/** For each line of `from`, where it stands in `to`, or -1. */
function matches(from: readonly string[], to: readonly string[]): number[] {
  const best = Array.from({ length: from.length + 1 }, () => new Uint16Array(to.length + 1));
  for (let i = from.length - 1; i >= 0; i -= 1) for (let j = to.length - 1; j >= 0; j -= 1) best[i][j] = from[i] === to[j] ? best[i + 1][j + 1] + 1 : Math.max(best[i + 1][j], best[i][j + 1]);
  const found: number[] = [];
  for (let i = 0, j = 0; i < from.length; i += 1) {
    while (j < to.length && from[i] !== to[j] && best[i][j + 1] >= best[i + 1][j]) j += 1;
    found.push(j < to.length && from[i] === to[j] ? j++ : -1);
  }
  return found;
}

/** Where both changed neighbouring lines: what only one of them touched is still told apart. Else mine come first and theirs follow. */
function settle(was: readonly string[], ours: readonly string[], other: readonly string[]): string[] {
  if (was.length && ours.length === was.length && other.length === was.length) {
    return was.flatMap((line, n) => (ours[n] === line ? [other[n]] : other[n] === line || other[n] === ours[n] ? [ours[n]] : [ours[n], other[n]]));
  }
  /** One kept the lines and added around them, the other changed them. */
  const within = (long: readonly string[], changed: readonly string[]) => {
    const from = was.length ? long.findIndex((_, n) => was.every((line, k) => long[n + k] === line)) : -1;
    return from < 0 ? null : [...long.slice(0, from), ...changed, ...long.slice(from + was.length)];
  };
  return within(other, ours) ?? within(ours, other) ?? [...ours, ...other.filter((line) => !ours.includes(line) && !was.includes(line))];
}

/** Line by line. */
export function mergeLines(base: readonly string[], mine: readonly string[], theirs: readonly string[]): string[] {
  const [inMine, inTheirs] = [matches(base, mine), matches(base, theirs)];
  const out: string[] = [];
  let [b, m, t] = [0, 0, 0];
  for (let at = 0; at <= base.length; at += 1) {
    const end = at === base.length;
    if (!end && (inMine[at] < 0 || inTheirs[at] < 0)) continue;
    const was = base.slice(b, at);
    const ours = mine.slice(m, end ? undefined : inMine[at]);
    const other = theirs.slice(t, end ? undefined : inTheirs[at]);
    const [a, c, d] = [ours.join('\n'), other.join('\n'), was.join('\n')];
    if (a === c || c === d && other.length === was.length) out.push(...ours);
    else if (a === d && ours.length === was.length) out.push(...other);
    else out.push(...settle(was, ours, other));
    if (end) break;
    out.push(base[at]);
    [b, m, t] = [at + 1, inMine[at] + 1, inTheirs[at] + 1];
  }
  return out;
}

/** The lines of a note: each block is one. */
const blocks = (html: string) => html.split(/(?=<(?:div|h[1-6]|ul|ol|blockquote|pre|p|table)\b)/).filter(Boolean);
export const mergeHtml = (base: string, mine: string, theirs: string) => mergeLines(blocks(base), blocks(mine), blocks(theirs)).join('');

/** Words that are merged line by line; everything else is one value. */
const TEXTS = new Set(['html', 'description', 'text', 'originalText']);
const withIds = (value: unknown): value is (Plain & { id: string })[] => Array.isArray(value) && value.length > 0 && value.every((one) => isPlain(one) && typeof one.id === 'string');

/** `base` is what both began from; without it, what differs is taken as changed by both. Mine wins where only one can. */
export function merge3<T>(base: unknown, mine: T, theirs: T, key = ''): T {
  if (same(mine, theirs)) return mine;
  if (base !== undefined && same(mine, base)) return theirs;
  if (base !== undefined && same(theirs, base)) return mine;
  if (isPlain(mine) && isPlain(theirs)) {
    const from = isPlain(base) ? base : {};
    const out: Plain = {};
    for (const name of new Set([...Object.keys(mine), ...Object.keys(theirs)])) {
      const value = name in mine && name in theirs ? merge3(from[name], mine[name], theirs[name], name)
        // Only one has it: it was added there, or taken away by the other.
        : name in mine ? (name in from && same(mine[name], from[name]) ? undefined : mine[name])
          : (name in from && same(theirs[name], from[name]) ? undefined : theirs[name]);
      if (value !== undefined) out[name] = value;
    }
    return out as T;
  }
  if (typeof mine === 'string' && typeof theirs === 'string' && TEXTS.has(key)) {
    const was = typeof base === 'string' ? base : '';
    return (key === 'html' ? mergeHtml(was, mine, theirs) : mergeLines(was.split('\n'), mine.split('\n'), theirs.split('\n')).join('\n')) as T;
  }
  if (withIds(mine) && withIds(theirs)) {
    const was = new Map((withIds(base) ? base : []).map((one) => [one.id, one]));
    const [ours, other] = [new Map(mine.map((one) => [one.id, one])), new Map(theirs.map((one) => [one.id, one]))];
    const kept = mine.flatMap((one) => {
      const there = other.get(one.id);
      if (there) return [merge3(was.get(one.id), one, there)];
      return was.has(one.id) && same(one, was.get(one.id)) ? [] : [one];
    });
    return [...kept, ...theirs.filter((one) => !ours.has(one.id) && !(was.has(one.id) && same(one, was.get(one.id))))] as T;
  }
  return mine;
}
