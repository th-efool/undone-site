import { describe, expect, it, vi } from 'vitest';
import { withLiveAccount } from '../liveAccount';

const guest = { id: 'guest-now', name: 'Guest Explorer', email: 'guest@undone.com', username: 'guest-undone' };
const usersWith = (find: (where: { id?: string; email?: string }) => unknown) =>
  ({ findUnique: vi.fn(async ({ where }) => find(where)), upsert: vi.fn(async () => guest) }) as never as Parameters<typeof withLiveAccount>[1] & { findUnique: ReturnType<typeof vi.fn> };

describe('withLiveAccount', () => {
  it('keeps a sign-in whose account exists, and asks the database once', async () => {
    const users = usersWith(() => ({ id: 'ada' }));
    const token = { sub: 'ada', email: 'ada@example.test' };
    expect(await withLiveAccount(token, users)).toBe(token);
    expect(await withLiveAccount(token, users)).toBe(token);
    expect(users.findUnique).toHaveBeenCalledOnce();
  });
  it('moves the shared guest of an old database to the guest account of this one', async () => {
    const users = usersWith(({ email }) => (email === guest.email ? guest : null));
    expect(await withLiveAccount({ sub: 'guest-before', email: guest.email, exp: 9 }, users)).toEqual({ sub: 'guest-now', email: guest.email, exp: 9, name: guest.name, username: guest.username });
  });
  it('signs out anybody else whose account is gone', async () => {
    expect(await withLiveAccount({ sub: 'gone', email: 'gone@example.test' }, usersWith(() => null))).toBeNull();
  });
  it('leaves the sign-in alone when the database does not answer', async () => {
    const token = { sub: 'who', email: 'who@example.test' };
    expect(await withLiveAccount(token, usersWith(() => { throw new Error('down'); }))).toBe(token);
  });
});
