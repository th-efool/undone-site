import 'server-only';
import mongoose from 'mongoose';
import { connectToMongoDB } from '@/src/server/infrastructure/db/mongodb/client';
import { prisma } from '@/src/server/infrastructure/db/postgres/client';

/** Bytes of chat files in GridFS. Every part of an upload is stored as one GridFS chunk, so parts need no gluing and a range reads only the chunks it touches. */
export const PART_BYTES = 4_000_000;
const NAME = 'chat_files';

let ready: Promise<unknown> | null = null;
async function store() {
  const db = (await connectToMongoDB()).connection.db!;
  const chunks = db.collection(`${NAME}.chunks`);
  ready ??= chunks.createIndex({ files_id: 1, n: 1 }, { unique: true }).catch((error) => { ready = null; throw error; });
  await ready;
  return { chunks, files: db.collection(`${NAME}.files`), bucket: new mongoose.mongo.GridFSBucket(db, { bucketName: NAME }) };
}
const blobId = (key: string) => new mongoose.mongo.ObjectId(key.split(':')[0]);
export const newBlob = () => new mongoose.mongo.ObjectId().toHexString();

export const blobs = {
  /** Sending the same part again replaces it. */
  async putPart(key: string, part: number, bytes: Buffer) {
    const { chunks } = await store();
    await chunks.replaceOne({ files_id: blobId(key), n: part }, { files_id: blobId(key), n: part, data: new mongoose.mongo.Binary(bytes) }, { upsert: true });
  },
  /** False while a part is missing. */
  async finish(key: string, length: number): Promise<boolean> {
    const { chunks, files } = await store();
    if ((await chunks.countDocuments({ files_id: blobId(key) })) !== Math.ceil(length / PART_BYTES)) return false;
    await files.replaceOne({ _id: blobId(key) }, { _id: blobId(key), length, chunkSize: PART_BYTES, uploadDate: new Date(), filename: key }, { upsert: true });
    return true;
  },
  /** Null when the bytes are gone. */
  async read(key: string, range?: { start: number; end: number }) {
    const { bucket, files } = await store();
    if (!(await files.countDocuments({ _id: blobId(key) }, { limit: 1 }))) return null;
    return bucket.openDownloadStream(blobId(key), range && { start: range.start, end: range.end + 1 });
  },
  /** Forwarded files share their bytes: the copy's key is `<blob>:<something>`. So bytes go only with the last row that points at them. */
  async drop(keys: string[]) {
    const ids = [...new Set(keys.map((key) => key.split(':')[0]))].filter((id) => mongoose.mongo.ObjectId.isValid(id));
    if (!ids.length) return;
    const kept = await prisma.chatAttachment.findMany({ where: { OR: ids.map((id) => ({ storageKey: { startsWith: id } })) }, select: { storageKey: true } });
    const gone = ids.filter((id) => !kept.some(({ storageKey }) => storageKey.startsWith(id))).map(blobId);
    if (!gone.length) return;
    const { chunks, files } = await store();
    await files.deleteMany({ _id: { $in: gone } });
    await chunks.deleteMany({ files_id: { $in: gone } });
  },
};
