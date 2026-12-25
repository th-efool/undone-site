import { describe, expect, it, vi } from 'vitest';
import MessagePage from '../page';

const { redirect } = vi.hoisted(() => ({ redirect: vi.fn() }));
vi.mock('next/navigation', () => ({ redirect }));
const leads = async (query: Record<string, string | undefined>) => { await MessagePage({ searchParams: Promise.resolve(query) }); return redirect.mock.lastCall?.[0]; };

describe('/message', () => {
  it('leads to /social', async () => expect(await leads({})).toBe('/social'));
  it('keeps what the link asked for', async () => expect(await leads({ to: 'u1', text: 'hey & hi', chat: undefined })).toBe('/social?to=u1&text=hey+%26+hi'));
  it('opens the talk of a cohort', async () => expect(await leads({ community: 'h1' })).toBe('/social?cohort=h1'));
});
