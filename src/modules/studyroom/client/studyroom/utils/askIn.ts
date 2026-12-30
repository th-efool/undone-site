import { apiUrl } from '@/src/shared/api/apiUrl';

const post = async <T>(path: string, body: object): Promise<T> => {
  const response = await fetch(apiUrl(`/api/chat${path}`), { method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  const answer = await response.json().catch(() => null);
  if (!response.ok) throw new Error(answer?.error ?? 'The invitation didn’t go out. Try again.');
  return answer as T;
};

/** Writes to a friend where I sit. They are told, never pulled in. */
export async function askIn(userId: string, { title, url }: { title: string; url: string }): Promise<void> {
  const { chat } = await post<{ chat: { id: string } }>('/open', { userId });
  await post(`/${encodeURIComponent(chat.id)}/messages`, { clientId: crypto.randomUUID(), text: `I’m in ${title}. Come and study with me: ${url}` });
}
