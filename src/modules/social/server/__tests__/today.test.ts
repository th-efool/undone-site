import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));
const db = vi.hoisted(() => ({ conversation: { findMany: vi.fn() }, activityDay: { findMany: vi.fn() } }));
const mocks = vi.hoisted(() => ({ ties: vi.fn() }));
vi.mock('@/src/server/infrastructure/db/postgres/client', () => ({ prisma: db }));
vi.mock('../follows', () => ({ tiesOf: mocks.ties }));
vi.mock('../load', () => ({ seedOf: () => 1 }));
for (const path of ['../cards', '../days', '../sitting', '../together']) vi.doMock(path, () => ({}));

const { loadGroupToday } = await import('../today');

const member = (id: string, privacy: object | null = null, timezone = 'UTC') => ({ leftAt: null, user: { id, name: id, username: id, image: null, socialProfile: { timezone, look: null, privacy } } });
const tie = (name: string, shut = false) => ({ tie: name, followsMe: false, asksMe: false, shut });
const day = (userId: string, on = '2026-12-25') => ({ userId, day: on, look: null });

beforeEach(() => {
  vi.resetAllMocks();
  vi.useFakeTimers({ now: new Date('2026-12-25T20:00:00Z') });
});

describe('the photo of a group', () => {
  it('shows whoever lets me see their days, and only counts the others, friends too', async () => {
    db.conversation.findMany.mockResolvedValue([{
      kind: 'GROUP', title: 'Night owls', channel: { id: 'chat' },
      participants: [member('me'), member('friend'), member('quiet', { days: 'me' }), member('followed'), member('open', { days: 'everyone' }), member('stranger'), member('blocked', { days: 'everyone' }), member('shut', { days: 'everyone' })],
    }]);
    mocks.ties.mockResolvedValue(new Map(Object.entries({ me: tie('me'), friend: tie('friends'), quiet: tie('friends'), followed: tie('following'), open: tie('none'), stranger: tie('none'), blocked: tie('blocked'), shut: tie('none', true) })));
    db.activityDay.findMany.mockResolvedValue([day('friend'), day('quiet'), day('stranger'), day('blocked'), day('shut'), day('me', '2026-12-24')]);
    const photo = (await loadGroupToday('me', 'chat'))!;
    expect(photo.people.map(({ id }) => id)).toEqual(['me', 'friend', 'followed', 'open']);
    // The stranger is in too, but that is theirs to tell.
    expect(photo).toMatchObject({ others: 4, in: 1, total: 8, title: 'Night owls' });
    expect(JSON.stringify(photo)).not.toMatch(/quiet|stranger|blocked|shut/);
  });

  it('takes everybody’s own calendar', async () => {
    db.conversation.findMany.mockResolvedValue([{ kind: 'DIRECT', title: null, channel: { id: 'chat' }, participants: [member('me'), member('friend', null, 'Asia/Tokyo')] }]);
    mocks.ties.mockResolvedValue(new Map(Object.entries({ me: tie('me'), friend: tie('friends') })));
    db.activityDay.findMany.mockResolvedValue([day('friend', '2026-12-25'), day('me')]);
    // It is the 26th in Tokyo, where they have not done anything yet.
    expect(await loadGroupToday('me', 'chat')).toMatchObject({ title: 'friend', in: 1, people: [{ id: 'me', in: true }, { id: 'friend', in: false }] });
  });

  it('is nothing when the chat is not mine', async () => {
    db.conversation.findMany.mockResolvedValue([]);
    mocks.ties.mockResolvedValue(new Map());
    db.activityDay.findMany.mockResolvedValue([]);
    expect(await loadGroupToday('me', 'x')).toBeNull();
  });
});
