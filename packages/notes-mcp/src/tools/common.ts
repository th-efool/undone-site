import type { z } from 'zod';
import { hashOf, NotesError, type NoteRecord } from '../storage/types';
import type { place } from './schemas';

export type Place = z.infer<typeof place>;
export const placeOf = (one: { archived?: boolean; away?: boolean }): Place => (one.archived ? 'trash' : one.away ? 'archive' : 'active');
/** `away` is only there when it is true, as the app writes it. */
export function put<T extends { archived?: boolean; away?: boolean }>(one: T, where?: Place): T {
  if (!where) return one;
  const { away: _, ...rest } = one;
  return { ...rest, archived: where === 'trash', ...(where === 'archive' && { away: true }) } as T;
}
export const KIND = { canvas: 'page', kanban: 'board', markdown: 'text' } as const;
export const seenOf = (note: NoteRecord) => hashOf(note).slice(0, 12);
export const checkSeen = (note: NoteRecord, seen?: string) => {
  if (seen && seen !== seenOf(note)) throw new NotesError(`"${note.title}" was changed since you read it. Read it again first.`);
};
const later = (before?: string) => new Date(Math.max(Date.now(), (Date.parse(before ?? '') || 0) + 1)).toISOString();
export const touched = <T extends { updatedAt?: string }>(one: T): T => ({ ...one, updatedAt: later(one.updatedAt) });
