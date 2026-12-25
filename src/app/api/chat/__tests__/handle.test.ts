import { beforeEach, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));
const user = vi.hoisted(() => vi.fn());
vi.mock('@/src/modules/messaging/server/chat/access', () => ({ chatUser: user }));
vi.mock('@/src/modules/messaging/server/chat/people', () => ({ ChatError: class extends Error { constructor(message: string, readonly status = 400) { super(message); } } }));
import { ChatError } from '@/src/modules/messaging/server/chat/people';
import { MessagingRateLimitError } from '@/src/modules/messaging/server/messaging/contracts';
import { chatRoute } from '../handle';

const run = vi.fn();
const ask = async (method = 'GET', origin = 'http://localhost') => {
  const response = await chatRoute(run)(new Request('http://localhost/api/chat', { method, headers: { origin, host: 'localhost' } }), { params: Promise.resolve({}) });
  return { status: response.status, body: await response.json(), cache: response.headers.get('cache-control') };
};
beforeEach(() => { run.mockReset().mockResolvedValue({ fine: true }); user.mockReset().mockResolvedValue({ id: 'maya', guest: false }); });

it('answers people who are signed in, and keeps it out of shared caches', async () => {
  expect(await ask()).toEqual({ status: 200, body: { fine: true }, cache: 'private, no-store' });
  user.mockResolvedValue(null);
  expect(await ask()).toMatchObject({ status: 401 });
});

it('lets the shared guest account look and nothing else, and no other site write', async () => {
  expect(await ask('POST', 'https://evil.example')).toMatchObject({ status: 403 });
  user.mockResolvedValue({ id: 'guest', guest: true });
  expect(await ask()).toMatchObject({ status: 200 });
  run.mockClear();
  expect(await ask('POST')).toMatchObject({ status: 403, body: { error: 'Make an account to write to people.' } });
  expect(run).not.toHaveBeenCalled();
});

it('says what went wrong in plain words, and nothing about the inside', async () => {
  run.mockRejectedValueOnce(new ChatError('You can’t write here any more.', 403));
  expect(await ask()).toMatchObject({ status: 403, body: { error: 'You can’t write here any more.' } });
  run.mockRejectedValueOnce(new MessagingRateLimitError());
  expect(await ask()).toMatchObject({ status: 429 });
  const quiet = vi.spyOn(console, 'error').mockImplementation(() => undefined);
  run.mockRejectedValueOnce(new Error('relation "messages" does not exist'));
  expect(await ask()).toMatchObject({ status: 500, body: { error: 'That didn’t work. Try again.' } });
  quiet.mockRestore();
});
