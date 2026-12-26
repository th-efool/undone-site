import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));
vi.mock('@/src/server/infrastructure/rateLimit', () => ({ countTry: vi.fn() }));
import { HOURS, isOpen, unlock } from '../signupsLock';

describe('the lock on /signups', () => {
  beforeEach(() => { vi.stubEnv('SIGNUPS_PASSWORD', 'right one'); vi.stubEnv('AUTH_SECRET', 'a-secret'); });
  afterEach(() => vi.unstubAllEnvs());

  it('opens with the right password only', () => {
    expect(isOpen(unlock('right one')!)).toBe(true);
    expect(unlock('wrong')).toBeNull();
    expect(unlock('')).toBeNull();
  });

  it('refuses a missing, made-up or altered key', () => {
    const [expires, mark] = unlock('right one')!.split('.');
    for (const key of [undefined, '', 'x', `${expires}.`, `${expires}.nope`, `${Number(expires) + 1}.${mark}`]) expect(isOpen(key)).toBe(false);
  });

  it('shuts after its hours, and when the password changes', () => {
    const key = unlock('right one', 0)!;
    expect(isOpen(key, HOURS * 3_600_000 - 1)).toBe(true);
    expect(isOpen(key, HOURS * 3_600_000)).toBe(false);
    vi.stubEnv('SIGNUPS_PASSWORD', 'new one');
    expect(isOpen(key, 1)).toBe(false);
  });

  it('stays shut when no password or no secret is set', () => {
    vi.stubEnv('SIGNUPS_PASSWORD', '');
    expect(unlock('')).toBeNull();
    vi.stubEnv('SIGNUPS_PASSWORD', 'right one');
    vi.stubEnv('AUTH_SECRET', ''); vi.stubEnv('NEXTAUTH_SECRET', '');
    expect(unlock('right one')).toBeNull();
  });
});
