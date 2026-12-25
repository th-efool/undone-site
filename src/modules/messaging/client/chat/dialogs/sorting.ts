import { CHAT_LIMITS } from '../../../shared/chat';
import { names } from '../does';
import { size } from '../words';

export interface Item { id: string; file: File; url: string; look: 'photo' | 'film' | 'file' }
export const lookOf = ({ type }: File): Item['look'] => (/^image\/(?!svg|heic|heif|tiff)/.test(type) ? 'photo' : type.startsWith('video/') ? 'film' : 'file');

/** Which of these can go with what is already there, and what to say about the rest. */
export function sortOut(files: File[], already: number): { fit: File[]; problem: string | null } {
  const most = CHAT_LIMITS.fileBytes;
  const large = files.filter((file) => file.size > most);
  const empty = files.filter((file) => !file.size);
  const right = files.filter((file) => file.size && file.size <= most);
  const fit = right.slice(0, CHAT_LIMITS.files - already);
  const problems = [
    large.length === 1 ? `${large[0].name} is ${size(large[0].size)}. ${size(most)} is the most.` : large.length ? `${names(large)} are over ${size(most)}, which is the most.` : null,
    empty.length ? `${names(empty)} ${empty.length === 1 ? 'is' : 'are'} empty.` : null,
    fit.length < right.length ? `Only ${CHAT_LIMITS.files} go at a time.` : null,
  ].filter(Boolean);
  return { fit, problem: problems.join(' ') || null };
}
export function move<T>(list: T[], from: number, to: number): T[] {
  if (from === to || to < 0 || to >= list.length) return list;
  const next = [...list];
  next.splice(to, 0, ...next.splice(from, 1));
  return next;
}
/** A photo sent as a file keeps every pixel and shows as a file, so its kind goes unsaid. */
export const asPlainFile = (file: File) => new File([file], file.name, { type: 'application/octet-stream' });
