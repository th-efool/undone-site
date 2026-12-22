import { afterEach, describe, expect, it, vi } from 'vitest';
import { createRoom } from '../utils/createRoom';
import { openSoloRoom } from '../utils/openSoloRoom';

const reply = (body: unknown, ok = true) => ({ ok, json: async () => body }) as Response;
const solo = { slug: 'my-quiet-room', title: 'My quiet room', listing: 'PRIVATE', status: 'OPEN', scopeKind: 'STANDALONE' };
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

  it('reuses the private room for focusing alone', async () => {
    const fetchMock = vi.fn().mockResolvedValue(reply({ rooms: [{ ...solo, slug: 'x', listing: 'LISTED' }, solo] }));
    vi.stubGlobal('fetch', fetchMock);
    expect(await openSoloRoom()).toBe('my-quiet-room');
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('creates it privately when there is none that is open', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(reply({ rooms: [{ ...solo, status: 'CLOSED' }] }))
      .mockResolvedValueOnce(reply({ slug: 'my-quiet-room-2' }));
    vi.stubGlobal('fetch', fetchMock);
    expect(await openSoloRoom()).toBe('my-quiet-room-2');
    expect(sentBody(fetchMock.mock.calls[1])).toMatchObject({ listing: 'PRIVATE', publishImmediately: true });
  });
});
