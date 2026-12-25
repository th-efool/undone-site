import 'server-only';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import mongoose from 'mongoose';
import { connectToMongoDB } from '@/src/server/infrastructure/db/mongodb/client';
import { prisma } from '@/src/server/infrastructure/db/postgres/client';
import { SocialError } from './people';

/** The page crops and shrinks a picture to 512 px before sending it; this is far more than that ever takes. */
export const PHOTO_BYTES = 600_000;
const SIDE = { min: 64, max: 1024 };
const PATH = '/api/people/photo/';
const ID = /^[a-f0-9]{24}$/;

async function bucket() {
  const { connection } = await connectToMongoDB();
  if (!connection.db) throw new Error('Photo storage is unavailable.');
  return new mongoose.mongo.GridFSBucket(connection.db, { bucketName: 'people_photos' });
}

/** What a picture really is, read from its own bytes: neither the name nor the type somebody sends along can be trusted. */
export function readPicture(bytes: Buffer): { type: 'image/webp' | 'image/jpeg'; width: number; height: number } | null {
  if (bytes.length > 30 && bytes.toString('latin1', 0, 4) === 'RIFF' && bytes.toString('latin1', 8, 12) === 'WEBP') {
    const type = 'image/webp';
    const kind = bytes.toString('latin1', 12, 16);
    if (kind === 'VP8 ') return { type, width: bytes.readUInt16LE(26) & 0x3fff, height: bytes.readUInt16LE(28) & 0x3fff };
    if (kind === 'VP8X') return { type, width: bytes.readUIntLE(24, 3) + 1, height: bytes.readUIntLE(27, 3) + 1 };
    if (kind !== 'VP8L') return null;
    const size = bytes.readUInt32LE(21);
    return { type, width: (size & 0x3fff) + 1, height: ((size >> 14) & 0x3fff) + 1 };
  }
  if (bytes.length < 4 || bytes.readUInt16BE(0) !== 0xffd8) return null;
  // Walks the segments of a JPEG up to the one that says how large it is.
  for (let at = 2; at + 9 < bytes.length && bytes[at] === 0xff;) {
    const mark = bytes[at + 1];
    if (mark >= 0xc0 && mark <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(mark)) return { type: 'image/jpeg', height: bytes.readUInt16BE(at + 5), width: bytes.readUInt16BE(at + 7) };
    at += 2 + bytes.readUInt16BE(at + 2);
  }
  return null;
}

/** Stores a square picture and returns its address. */
export async function savePhoto(ownerId: string, bytes: Buffer): Promise<string> {
  if (bytes.length > PHOTO_BYTES) throw new SocialError('That picture is too large.', 413);
  const picture = readPicture(bytes);
  if (!picture) throw new SocialError('That isn’t a picture we can use. Try a JPEG or WebP.', 415);
  if (picture.width !== picture.height || picture.width < SIDE.min || picture.width > SIDE.max) throw new SocialError('That picture has to be cropped to a square first.', 422);
  const output = (await bucket()).openUploadStream(ownerId, { metadata: { ownerId, mediaType: picture.type } });
  try {
    await pipeline(Readable.from([bytes]), output);
  } catch (error) {
    await output.abort().catch(() => undefined);
    throw error;
  }
  return PATH + output.id.toString();
}

export async function readPhoto(id: string): Promise<{ bytes: Buffer; type: string } | null> {
  if (!ID.test(id)) return null;
  const store = await bucket();
  const _id = new mongoose.mongo.ObjectId(id);
  const file = await store.find({ _id }).next();
  if (!file) return null;
  return { bytes: Buffer.concat(await store.openDownloadStream(_id).toArray()), type: String(file.metadata?.mediaType) };
}

/** Gives somebody this photo, or none, and throws the one before away. */
export async function wearPhoto(userId: string, url: string | null) {
  const { image } = await prisma.user.findUniqueOrThrow({ where: { id: userId }, select: { image: true } });
  await prisma.user.update({ where: { id: userId }, data: { image: url } });
  const old = image?.startsWith(PATH) ? image.slice(PATH.length) : '';
  if (!ID.test(old)) return;
  // The new one is in place already; a leftover file is not worth an error.
  await forget(userId, old).catch((error) => console.error('[social] old photo stayed', error));
}
async function forget(ownerId: string, id: string) {
  const store = await bucket();
  const file = await store.find({ _id: new mongoose.mongo.ObjectId(id), 'metadata.ownerId': ownerId }).next();
  if (file) await store.delete(file._id);
}
