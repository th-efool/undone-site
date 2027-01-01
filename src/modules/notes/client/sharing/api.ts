import { apiUrl } from '@/src/shared/api/apiUrl';
import { sharedApi, type ArchivePage, type Audience, type MySharing, type NoteKind, type SentContent, type SentInvite, type SharedContentInput, type SharedNoteView, type SharedState } from '@/src/modules/notes/shared/sharing';

import { liveApi, type LiveAnswer, type LiveInput } from '@/src/modules/notes/shared/live';

const FAILED = 'That didn’t work. Try again.';
export class ShareError extends Error {
  constructor(message: string, readonly status: number) {
    super(message);
    this.name = 'ShareError';
  }
}

async function ask<T>(path: string, method = 'GET', body?: Blob | string): Promise<T> {
  // The browser only finishes a small request for a page that is closing.
  const size = body instanceof Blob ? body.size : (body?.length ?? 0) * 3;
  const response = await fetch(apiUrl(path), {
    method, body, credentials: 'include', keepalive: method !== 'GET' && size < 60_000,
    ...(typeof body === 'string' && { headers: { 'Content-Type': 'application/json' } }),
  }).catch(() => { throw new ShareError('You’re offline. Try again when you’re back.', 0); });
  const answer = await response.json().catch(() => null);
  if (!response.ok || !answer) throw new ShareError(typeof answer?.error === 'string' ? answer.error : FAILED, response.ok ? 500 : response.status);
  return answer as T;
}

const ROOT = '/api/notes/shared';
export const shareApi = {
  mine: () => ask<MySharing>(ROOT),
  start: (noteId: string, kind: NoteKind) => ask<SharedState>(ROOT, 'POST', JSON.stringify({ noteId, kind })),
  read: (id: string) => ask<SharedNoteView>(sharedApi(id)),
  send: (id: string, content: SharedContentInput) => ask<SentContent>(sharedApi(id), 'PUT', JSON.stringify(content)),
  sendPicture: (id: string, hash: string, bytes: Blob) => ask<{ ok: true }>(`${sharedApi(id)}/pictures/${hash}`, 'POST', bytes),
  live: (id: string, input: LiveInput) => ask<LiveAnswer>(liveApi(id), 'POST', JSON.stringify(input)),
  leave: (id: string) => ask<{ ok: true }>(`${sharedApi(id)}/me`, 'DELETE'),
  audience: (id: string, who: Audience) => ask<{ note: SharedState | null; invite?: SentInvite }>(sharedApi(id), 'PATCH', JSON.stringify(who)),
  stop: (id: string) => ask<{ note: SharedState | null }>(sharedApi(id), 'DELETE'),
  takeOut: (id: string, cohortId: string) => ask<{ ok: true }>(`${sharedApi(id)}/cohorts/${encodeURIComponent(cohortId)}`, 'DELETE'),
  countSave: (id: string) => ask<{ saves: number }>(`${sharedApi(id)}/save`, 'POST'),
  archives: (cohortId: string, query: Record<string, string>) => ask<ArchivePage>(`${ROOT}/cohort/${encodeURIComponent(cohortId)}?${new URLSearchParams(query)}`),
};
export const pictureUrl = (id: string, hash: string) => apiUrl(`${sharedApi(id)}/pictures/${hash}`);
