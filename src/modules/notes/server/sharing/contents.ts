import 'server-only';
import type { Readable } from 'node:stream';
import mongoose from 'mongoose';
import { connectToMongoDB } from '@/src/server/infrastructure/db/mongodb/client';
import { SharedNoteContent, type ISharedNoteContent } from '@/src/server/database/mongo/models/SharedNoteContent';
import { SharedNotePresence, type ISharedNotePresence } from '@/src/server/database/mongo/models/SharedNotePresence';

const NAME = 'shared_note_pictures';
async function pictures() {
  const db = (await connectToMongoDB()).connection.db!;
  return { files: db.collection(`${NAME}.files`), bucket: new mongoose.mongo.GridFSBucket(db, { bucketName: NAME }) };
}
/** Its pictures are named `<note>/<hash>`; ids and hashes have only letters and digits. */
const ofNote = (id: string) => ({ filename: { $regex: `^${id.replace(/[^\w-]/g, '')}/` } });

export type StoredBody = { version: number; body: string; marks?: string };
export type StoredPicture = { hash: string; type: string; bytes: number };
/** The bytes behind shared notes. Never decides who may see them: `sharing.ts` does. */
export const contents = {
  async get(id: string): Promise<{ version: number; body: string } | null> {
    await connectToMongoDB();
    return SharedNoteContent.findOne({ sharedNoteId: id }).select({ version: 1, body: 1 }).lean<{ version: number; body: string }>().exec();
  },
  /** The note, only when it is newer than this. Most questions end here, without the note being read. */
  async newer(id: string, version: number): Promise<StoredBody | null> {
    await connectToMongoDB();
    return SharedNoteContent.findOne({ sharedNoteId: id, version: { $gt: version } }).select({ version: 1, body: 1, marks: 1 }).lean<StoredBody>().exec();
  },
  /** Some of it changed; what is not named stays. */
  async change(id: string, change: Partial<Omit<ISharedNoteContent, 'sharedNoteId'>>) {
    await connectToMongoDB();
    await SharedNoteContent.updateOne({ sharedNoteId: id }, { $set: change }).exec();
  },
  async put(id: string, content: Omit<ISharedNoteContent, 'sharedNoteId'>) {
    await connectToMongoDB();
    await SharedNoteContent.replaceOne({ sharedNoteId: id }, { sharedNoteId: id, ...content }, { upsert: true }).exec();
  },
  /** What there is, without the note itself. */
  async about(ids: string[]): Promise<Map<string, { version: number; editedAt: Date; previewType: string | null }>> {
    if (!ids.length) return new Map();
    await connectToMongoDB();
    const found = await SharedNoteContent.find({ sharedNoteId: { $in: ids } }).select({ sharedNoteId: 1, version: 1, editedAt: 1, previewType: 1 }).lean<Omit<ISharedNoteContent, 'body' | 'preview'>[]>().exec();
    return new Map(found.map(({ sharedNoteId, version, editedAt, previewType }) => [sharedNoteId, { version, editedAt, previewType }]));
  },
  async preview(id: string): Promise<{ bytes: Buffer; type: string } | null> {
    await connectToMongoDB();
    const found = await SharedNoteContent.findOne({ sharedNoteId: id }).select({ preview: 1, previewType: 1 }).exec();
    return found?.preview && found.previewType ? { bytes: found.preview, type: found.previewType } : null;
  },
  /** The same note under another id. */
  async move(id: string, next: string) {
    await connectToMongoDB();
    await SharedNoteContent.updateOne({ sharedNoteId: id }, { sharedNoteId: next }).exec();
    const { files, bucket } = await pictures();
    for (const { _id, filename } of await files.find(ofNote(id)).toArray()) await bucket.rename(_id, `${next}/${filename.split('/')[1]}`);
  },
  async drop(id: string) {
    await connectToMongoDB();
    await Promise.all([SharedNoteContent.deleteOne({ sharedNoteId: id }).exec(), SharedNotePresence.deleteMany({ sharedNoteId: id }).exec()]);
    await contents.keepPictures(id, []);
  },

  /** I am here, and who else is. `null`: I am gone. */
  async here(id: string, me: Pick<ISharedNotePresence, 'userId' | 'name' | 'image'>, where: { at: string | null; writing: boolean } | null, since: Date): Promise<ISharedNotePresence[]> {
    await connectToMongoDB();
    const mine = { sharedNoteId: id, userId: me.userId };
    if (!where) { await SharedNotePresence.deleteOne(mine).exec(); return []; }
    const [, others] = await Promise.all([
      SharedNotePresence.updateOne(mine, { $set: { name: me.name, image: me.image, ...where, seenAt: new Date() } }, { upsert: true }).exec(),
      SharedNotePresence.find({ sharedNoteId: id, userId: { $ne: me.userId }, seenAt: { $gt: since } }).limit(25).lean<ISharedNotePresence[]>().exec(),
    ]);
    return others;
  },

  async pictures(id: string): Promise<StoredPicture[]> {
    const { files } = await pictures();
    const found = await files.find(ofNote(id)).toArray();
    return found.map((file) => ({ hash: file.filename.split('/')[1], type: file.metadata?.type, bytes: file.length }));
  },
  async putPicture(id: string, hash: string, type: string, bytes: Buffer) {
    const { bucket } = await pictures();
    await new Promise<void>((resolve, reject) => {
      bucket.openUploadStream(`${id}/${hash}`, { metadata: { type } }).on('finish', () => resolve()).on('error', reject).end(bytes);
    });
  },
  async picture(id: string, hash: string): Promise<{ stream: Readable; type: string; bytes: number } | null> {
    const { files, bucket } = await pictures();
    const file = await files.findOne({ filename: `${id}/${hash}` });
    return file && { stream: bucket.openDownloadStream(file._id), type: file.metadata?.type, bytes: file.length };
  },
  /** Deletes the pictures that are not among these. */
  async keepPictures(id: string, hashes: string[]) {
    const { files, bucket } = await pictures();
    const gone = await files.find({ $and: [ofNote(id), { filename: { $nin: hashes.map((hash) => `${id}/${hash}`) } }] }, { projection: { _id: 1 } }).toArray();
    for (const { _id } of gone) await bucket.delete(_id);
  },
};
