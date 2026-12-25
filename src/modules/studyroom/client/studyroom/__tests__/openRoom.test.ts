import { afterEach, describe, expect, it, vi } from 'vitest';
import { createRoom, startOwnRoom } from '../utils/createRoom';

const reply = (body: unknown, ok = true) => ({ ok, json: async () => body }) as Response;
const own = { slug: 'lenas-room', title: 'Lena’s room', status: 'OPEN', scopeKind: 'STANDALONE' };
const sentBody = (call: unknown[]) => JSON.parse((call[1] as RequestInit).body as string);

describe('opening rooms', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('creates a room whose live scene and sound match the chosen scene', async () => {
    const fetchMock = vi.fn().mockResolvedValue(reply({ slug: 'den' }));
    vi.stubGlobal('fetch', fetchMock);
    await createRoom({ requestId: 'q', title: 'Den', scopeKind: 'STANDALONE', visualPresetId: 'forest', publishImmediately: true });
    expect(sentBody(fetchMock.mock.calls[0])).toMatchObject({
      visualPresetId: 'forest',
      initialSceneId: 'forest',
      initialAmbiencePresetId: 'forest',
    });
  });

  it('passes on the server reason when a room is refused', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(reply({ error: 'Too many open rooms' }, false)));
    await expect(createRoom({ requestId: 'q', title: 'Den', scopeKind: 'STANDALONE', visualPresetId: 'forest' })).rejects.toThrow(
      'Too many open rooms'
    );
  });

  it('goes back into my own room when it is still open', async () => {
    const fetchMock = vi.fn().mockResolvedValue(reply({ rooms: [{ ...own, slug: 'x', title: 'Lena’s room for exams' }, own] }));
    vi.stubGlobal('fetch', fetchMock);
    expect(await startOwnRoom('Lena Okafor')).toBe('lenas-room');
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('opens one named after me when there is none, without asking anything', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(reply({ rooms: [{ ...own, status: 'CLOSED' }] }))
      .mockResolvedValueOnce(reply({ slug: 'lenas-room-2' }));
    vi.stubGlobal('fetch', fetchMock);
    expect(await startOwnRoom('Lena Okafor')).toBe('lenas-room-2');
    expect(sentBody(fetchMock.mock.calls[1])).toMatchObject({ title: 'Lena’s room', listing: 'LISTED', publishImmediately: true });
  });

  it('calls it "My room" for somebody without a name', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(reply({ rooms: [{ ...own, slug: 'my-room', title: 'My room' }] })));
    expect(await startOwnRoom(null)).toBe('my-room');
  });
});
