import { apiUrl } from '@/src/shared/api/apiUrl';
import type {
  ChatDetails, ChatHome, ChatMessage, ChatPerson, ChatRow, ChatSearch, ChatSync, FilePart, GroupAction, GroupPreview, MessageAction, MessagePage, MyChatPatch, NewGroup, OpenWho, RequestAnswer, SendBody, Shelf, ShelfPage,
} from '../../shared/chat';

/** What went wrong, in words the page may show. */
export class ChatError extends Error {
  constructor(message: string, readonly status: number) { super(message); }
}

async function call<T>(path: string, method = 'GET', body?: unknown, signal?: AbortSignal): Promise<T> {
  let response: Response;
  try {
    response = await fetch(apiUrl(`/api/chat${path}`), { method, signal, credentials: 'include', ...(body !== undefined && { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }) });
  } catch (error) {
    if (signal?.aborted) throw error;
    throw new ChatError('You seem to be offline.', 0);
  }
  const data = await response.json().catch(() => null);
  if (!response.ok) throw new ChatError(data?.error || 'That didn’t work. Try again.', response.status);
  return data as T;
}

const PART = 4_000_000;
/** Sends a file in parts of 4 MB, because one request may not be larger. */
export async function upload(chatId: string, file: File, facts: { width?: number; height?: number; seconds?: number; wave?: number[] } = {}, onProgress?: (share: number) => void, signal?: AbortSignal): Promise<FilePart> {
  const parts = Math.max(1, Math.ceil(file.size / PART));
  let id = '';
  for (let part = 0; part < parts; part++) {
    const form = new FormData();
    form.set('file', file.slice(part * PART, (part + 1) * PART, file.type), file.name);
    form.set('name', file.name);
    form.set('type', file.type);
    form.set('bytes', String(file.size));
    for (const [key, value] of Object.entries(facts)) if (value !== undefined) form.set(key, Array.isArray(value) ? JSON.stringify(value) : String(value));
    const query = parts === 1 ? '' : `?part=${part}&parts=${parts}${id && `&upload=${id}`}`;
    const response = await fetch(apiUrl(`/api/chat/${chatId}/files${query}`), { method: 'POST', body: form, credentials: 'include', signal }).catch((error) => {
      if (signal?.aborted) throw error;
      throw new ChatError('You seem to be offline.', 0);
    });
    const data = await response.json().catch(() => null);
    if (!response.ok) throw new ChatError(data?.error || 'That file didn’t go through.', response.status);
    id = data.id;
    onProgress?.((part + 1) / parts);
    if (part === parts - 1) return data as FilePart;
  }
  throw new ChatError('That file is empty.', 400);
}

export const chatApi = {
  home: () => call<ChatHome>(''),
  sync: (since: string, open: string | null, signal?: AbortSignal) => call<ChatSync>(`/sync?${new URLSearchParams({ since, ...(open && { open }) })}`, 'GET', undefined, signal),
  details: (id: string) => call<ChatDetails>(`/${id}`),
  messages: (id: string, where: { before?: number; after?: number; around?: number } = {}) => call<MessagePage>(`/${id}/messages?${new URLSearchParams(Object.entries(where).map(([key, value]) => [key, String(value)]))}`),
  send: (id: string, body: SendBody) => call<ChatMessage | { scheduled: { id: string; text: string; sendAt: string } }>(`/${id}/messages`, 'POST', body),
  act: (body: MessageAction) => call<{ messages?: ChatMessage[]; sent?: { chatId: string; message: ChatMessage }[] }>('/act', 'POST', body),
  mine: (id: string, patch: MyChatPatch) => call<{ chat: ChatRow | null }>(`/${id}/mine`, 'PATCH', patch),
  open: (who: OpenWho) => call<{ chat: ChatRow }>('/open', 'POST', who),
  newGroup: (group: NewGroup) => call<{ chat: ChatRow; invited: ChatPerson[] }>('/group', 'POST', group),
  group: (id: string, action: GroupAction) => call<{ details: ChatDetails | null }>(`/${id}/group`, 'POST', action),
  answer: (id: string, answer: RequestAnswer) => call<{ chat: ChatRow | null }>(`/requests/${id}`, 'POST', answer),
  search: (q: string, inside?: string, signal?: AbortSignal) => call<ChatSearch>(`/search?${new URLSearchParams({ q, ...(inside && { in: inside }) })}`, 'GET', undefined, signal),
  shelf: (id: string, kind: Shelf, before?: number) => call<ShelfPage>(`/${id}/shelf?${new URLSearchParams({ kind, ...(before && { before: String(before) }) })}`),
  seen: (id: string, messageId: string) => call<{ people: { person: ChatPerson; at: string | null }[] }>(`/${id}/seen/${messageId}`),
  preview: (code: string) => call<GroupPreview>(`/join/${encodeURIComponent(code)}`),
  join: (code: string) => call<{ state: GroupPreview['state']; chat: ChatRow | null }>(`/join/${encodeURIComponent(code)}`, 'POST', {}),
  dropFile: (id: string) => call<unknown>(`/files/${id}`, 'DELETE'),
};
