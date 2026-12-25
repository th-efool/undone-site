import { beforeEach, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));
const mocks = vi.hoisted(() => ({ findUniqueOrThrow: vi.fn(), update: vi.fn(), find: vi.fn(), remove: vi.fn() }));
vi.mock('@/src/server/infrastructure/db/postgres/client', () => ({ prisma: { user: mocks } }));
vi.mock('@/src/server/infrastructure/db/mongodb/client', () => ({ connectToMongoDB: async () => ({ connection: { db: {} } }) }));
vi.mock('mongoose', async (actual) => {
  const real = (await actual<typeof import('mongoose')>()).default;
  return { default: { mongo: { ObjectId: real.mongo.ObjectId, GridFSBucket: class { find = mocks.find; delete = mocks.remove; } } } };
});
const { readPicture, savePhoto, wearPhoto } = await import('../photos');

/** The first bytes of real pictures, as `file` and browsers read them. */
const webp = (kind: string, tail: number[]) => Buffer.concat([Buffer.from('RIFF\x40\0\0\0WEBP' + kind + '\x20\0\0\0', 'latin1'), Buffer.from(tail), Buffer.alloc(40)]);
const lossy = (width: number, height: number) => webp('VP8 ', [0, 0, 0, 0x9d, 0x01, 0x2a, width & 255, width >> 8, height & 255, height >> 8]);
const extended = (width: number, height: number) => webp('VP8X', [0, 0, 0, 0, (width - 1) & 255, (width - 1) >> 8, 0, (height - 1) & 255, (height - 1) >> 8, 0]);
const lossless = (width: number, height: number) => { const bits = Buffer.alloc(4); bits.writeUInt32LE((width - 1) | ((height - 1) << 14)); return webp('VP8L', [0x2f, ...bits]); };
const jpeg = (width: number, height: number) => Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 4, 1, 1, 0xff, 0xc4, 0, 3, 9, 0xff, 0xc2, 0, 17, 8, height >> 8, height & 255, width >> 8, width & 255, 3, 0, 0, 0]);

beforeEach(() => vi.resetAllMocks());

it('reads what a picture is from its own bytes', () => {
  expect(readPicture(lossy(512, 300))).toEqual({ type: 'image/webp', width: 512, height: 300 });
  expect(readPicture(extended(512, 300))).toEqual({ type: 'image/webp', width: 512, height: 300 });
  expect(readPicture(lossless(512, 300))).toEqual({ type: 'image/webp', width: 512, height: 300 });
  expect(readPicture(jpeg(512, 300))).toEqual({ type: 'image/jpeg', width: 512, height: 300 });
  for (const other of ['<svg xmlns="http://www.w3.org/2000/svg"><script/></svg>', '<html>', '', 'RIFF']) expect(readPicture(Buffer.from(other))).toBeNull();
  // Cut off, and a JPEG whose segments never move on.
  expect(readPicture(Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0xff, 0xff, 0, 0, 0, 0, 0, 0]))).toBeNull();
  expect(readPicture(Buffer.concat([Buffer.from([0xff, 0xd8]), Buffer.alloc(50)]))).toBeNull();
});

it('takes a cropped square only', async () => {
  await expect(savePhoto('sam', Buffer.alloc(600_001))).rejects.toMatchObject({ status: 413 });
  await expect(savePhoto('sam', Buffer.from('<svg/>'))).rejects.toMatchObject({ status: 415 });
  for (const bytes of [jpeg(512, 300), jpeg(32, 32), extended(2048, 2048)]) await expect(savePhoto('sam', bytes)).rejects.toMatchObject({ status: 422 });
});

it('throws away my own old photo, and nothing else', async () => {
  const old = 'a'.repeat(24);
  mocks.findUniqueOrThrow.mockResolvedValueOnce({ image: `/api/people/photo/${old}` });
  mocks.find.mockReturnValue({ next: async () => ({ _id: 'found' }) });
  await wearPhoto('sam', '/api/people/photo/new');
  expect(mocks.update).toHaveBeenCalledWith({ where: { id: 'sam' }, data: { image: '/api/people/photo/new' } });
  expect(mocks.find.mock.calls[0][0]).toMatchObject({ 'metadata.ownerId': 'sam' });
  expect(mocks.remove).toHaveBeenCalledWith('found');
  mocks.findUniqueOrThrow.mockResolvedValueOnce({ image: 'https://lh3.example/photo.jpg' });
  await wearPhoto('sam', null);
  expect(mocks.find).toHaveBeenCalledTimes(1);
});
