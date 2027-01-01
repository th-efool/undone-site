import mongoose, { Schema, type Model } from 'mongoose';

/** Who has a shared note open. Forgotten by itself a minute after they stop asking. */
export interface ISharedNotePresence {
  sharedNoteId: string;
  userId: string;
  name: string;
  image: string | null;
  at: string | null;
  writing: boolean;
  seenAt: Date;
}

const SharedNotePresenceSchema = new Schema<ISharedNotePresence>({
  sharedNoteId: { type: String, required: true },
  userId: { type: String, required: true },
  name: { type: String, required: true },
  image: { type: String, default: null },
  at: { type: String, default: null },
  writing: { type: Boolean, default: false },
  seenAt: { type: Date, required: true },
}, { collection: 'shared_note_presence' });
SharedNotePresenceSchema.index({ sharedNoteId: 1, userId: 1 }, { unique: true });
SharedNotePresenceSchema.index({ seenAt: 1 }, { expireAfterSeconds: 60 });

export const SharedNotePresence: Model<ISharedNotePresence> =
  mongoose.models.SharedNotePresence || mongoose.model<ISharedNotePresence>('SharedNotePresence', SharedNotePresenceSchema);
