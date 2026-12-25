import { queryOptions } from '@tanstack/react-query';
import { SOCIAL_PATH } from '@/src/modules/messaging/shared/chat';
import { apiUrl } from '@/src/shared/api/apiUrl';
import type { ListKind, MyProfilePatch, MyProfileSettings, PeopleAction, PeopleList, PeoplePage, PersonCard, PersonProfile, PersonRow } from '../people';
import type { TieState } from './ties';

async function call<T>(path: string, init: RequestInit = {}): Promise<T> {
  const response = await fetch(apiUrl(`/api/people${path}`), { credentials: 'include', ...init }).catch((error) => {
    if (init.signal?.aborted) throw error;
    throw new Error('You seem to be offline.');
  });
  const body = await response.json().catch(() => null);
  if (!response.ok) throw new Error(body?.error ?? 'That didn’t work. Try again.');
  return body as T;
}
const send = (method: string, body: unknown): RequestInit => ({ method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });

const formOf = (photo: Blob) => { const form = new FormData(); form.set('photo', photo, 'photo'); return form; };

export const peopleApi = {
  act: (action: PeopleAction) => call<TieState>('/act', send('POST', action)),
  page: () => call<PeoplePage>(''),
  search: (query: string, signal?: AbortSignal) => call<PersonRow[]>(`/search?q=${encodeURIComponent(query)}`, { signal }),
  person: (who: string) => call<PersonProfile>(`/${encodeURIComponent(who)}`),
  card: (id: string) => call<PersonCard>(`/card/${encodeURIComponent(id)}`),
  list: (who: string, kind: ListKind, cursor: string) => call<PeopleList>(`/${encodeURIComponent(who)}/list?${new URLSearchParams({ kind, ...(cursor && { cursor }) })}`),
  save: (patch: MyProfilePatch) => call<MyProfileSettings>('/me', send('PATCH', patch)),
  /** Null takes the photo away. */
  photo: (photo: Blob | null) => call<{ url: string | null }>('/photo', photo ? { method: 'POST', body: formOf(photo) } : { method: 'DELETE' }),
  checkUsername: (name: string, signal?: AbortSignal) => call<{ free: boolean; why: string | null }>(`/username?name=${encodeURIComponent(name)}`, { signal }),
};

/** One person, by username or id, known for a minute. */
export const personQuery = (who: string) => queryOptions({ queryKey: ['people', 'person', who], queryFn: () => peopleApi.person(who), staleTime: 60_000, retry: false });
/** What the hover card says, known for a minute. */
export const cardQuery = (id: string) => queryOptions({ queryKey: ['people', 'card', id], queryFn: () => peopleApi.card(id), staleTime: 60_000, retry: false });
/** Their page. */
export const pageOf = ({ id, username }: { id: string; username: string | null }) => `/u/${encodeURIComponent(username ?? id)}`;
/** A chat with them, with something already written if there is anything to say. */
export const writeTo = (id: string, text?: string) => `${SOCIAL_PATH}?${new URLSearchParams({ to: id, ...(text && { text }) })}`;
