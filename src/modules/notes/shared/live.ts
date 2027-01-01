import { z } from 'zod';
import { SHARE_LIMITS, type NoteKind, type SharedBody } from './sharing';

/**
 * Several people on one shared note, without a server that stays connected: a note is a set of parts, each with its own version.
 * A page sends the parts it changed and the version it knows, and gets back the parts that are newer.
 */
export type Parts = Map<string, unknown>;

/** How often a page asks, in milliseconds. Never while nobody looks at it. */
export const PACE = { together: 2_000, alone: 15_000, quiet: 45_000, quietAfter: 4 * 60_000 } as const;
/** After this long without a word, somebody has left. */
export const HERE_MS = 50_000;
export const MOST_PARTS = 2_000;

export function toParts(body: SharedBody): Parts {
  const parts: Parts = new Map();
  if (body.kind === 'canvas') {
    for (const element of body.elements) parts.set(`e/${element.id}`, element);
    for (const [id, hash] of Object.entries(body.files)) parts.set(`f/${id}`, hash);
    parts.set('page', { background: body.background });
  } else {
    const { kind: _kind, columns, cards, labels, ...page } = body;
    for (const column of columns) parts.set(`c/${column.id}`, column);
    for (const card of cards) parts.set(`k/${card.id}`, card);
    for (const label of labels ?? []) parts.set(`l/${label.id}`, label);
    parts.set('page', page);
  }
  return parts;
}

/** Back to a note. Whoever calls this checks it with `sharedBodySchema`. */
export function fromParts(kind: NoteKind, parts: Parts): unknown {
  const of = (prefix: string) => [...parts].filter(([key]) => key.startsWith(prefix));
  const page = (parts.get('page') ?? {}) as object;
  if (kind === 'canvas') return { ...page, kind, elements: of('e/').map(([, value]) => value), files: Object.fromEntries(of('f/').map(([key, value]) => [key.slice(2), value])) };
  const labels = of('l/').map(([, value]) => value);
  return { ...page, kind, columns: of('c/').map(([, value]) => value), cards: of('k/').map(([, value]) => value), ...(labels.length && { labels }) };
}

/** A short name for what a part says. An element's own counter is not part of that. */
export function markOf(value: unknown): string {
  const write = (one: unknown, top = false): string => {
    if (Array.isArray(one)) return `[${one.map((each) => write(each ?? null)).join()}]`;
    if (typeof one !== 'object' || one === null) return JSON.stringify(one) ?? 'null';
    const plain = one as Record<string, unknown>;
    return `{${Object.keys(plain).filter((key) => plain[key] !== undefined && !(top && (key === 'version' || key === 'versionNonce'))).sort().map((key) => `${key}:${write(plain[key])}`).join()}}`;
  };
  let [a, b] = [0xdeadbeef, 0x41c6ce57];
  for (const letter of write(value, true)) {
    const code = letter.codePointAt(0)!;
    a = Math.imul(a ^ code, 2654435761);
    b = Math.imul(b ^ code, 1597334677);
  }
  return ((a >>> 0) * 4096 + ((b >>> 0) & 4095)).toString(36) + (b >>> 12).toString(36);
}

/** When each part was last changed or taken away. Parts that are not named are as old as `start`. */
export interface Marks { start: number; changed: Record<string, number>; gone: Record<string, number> }

const key = z.string().min(1).max(220).regex(/^(page|[efckl]\/[^]+)$/);
export const liveSchema = z.object({
  /** The newest version this page knows; 0 for none. */
  version: z.number().int().min(0),
  puts: z.record(key, z.unknown()).default({}),
  dels: z.array(key).max(MOST_PARTS).default([]),
  /** Only its owner names it and draws its picture. */
  title: z.string().max(300).optional(),
  preview: z.string().max(Math.ceil(SHARE_LIMITS.previewBytes * 1.4)).optional(),
  /** Where I am: a note on the page or a card. `null` says goodbye. */
  here: z.object({ at: z.string().max(200).nullable(), writing: z.boolean() }).nullable().optional(),
}).refine(({ puts }) => Object.keys(puts).length <= MOST_PARTS);
export type LiveInput = z.input<typeof liveSchema>;

export interface Peer { id: string; name: string; image: string | null; /** The note on the page they are at. */ at: string | null; writing: boolean }
export interface LiveAnswer {
  version: number;
  /** `puts` is the whole note: what is not in it is gone. */
  all?: true;
  puts: Record<string, unknown>;
  dels: string[];
  /** Pictures to send first; nothing was taken. */
  missing?: string[];
  people: Peer[];
  canEdit: boolean;
}

/** One colour a person, the same for everybody. All of them hold white words. */
const COLORS = ['#1a6468', '#a82a1d', '#21527a', '#8c2a4f', '#8a4a06', '#5b3fa0', '#2f6b34', '#a0336f'];
export const peerColor = (id: string) => COLORS[[...id].reduce((sum, letter) => (sum * 31 + letter.charCodeAt(0)) >>> 0, 7) % COLORS.length];

export const liveApi = (id: string) => `/api/notes/shared/${encodeURIComponent(id)}/live`;
