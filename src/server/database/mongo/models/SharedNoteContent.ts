import mongoose, { Schema, type Model } from 'mongoose';

/** What others read of a shared note. Who may read it is in Postgres (`shared_notes`). */
export interface ISharedNoteContent {
  sharedNoteId: string;
  version: number;
  editedAt: Date;
  /** JSON: a drawing's keys are not always allowed as MongoDB field names. */
  body: string;
  /** When each part of it last changed, as JSON (`Marks` in `shared/live.ts`). Older notes have none. */
  marks?: string;
  preview: Buffer | null;
  previewType: string | null;
}

const SharedNoteContentSchema = new Schema<ISharedNoteContent>({
  sharedNoteId: { type: String, required: true, unique: true },
  version: { type: Number, required: true },
  editedAt: { type: Date, required: true },
  body: { type: String, required: true },
  marks: { type: String },
  preview: { type: Buffer, default: null },
  previewType: { type: String, default: null },
}, { collection: 'shared_note_contents' });

export const SharedNoteContent: Model<ISharedNoteContent> =
  mongoose.models.SharedNoteContent || mongoose.model<ISharedNoteContent>('SharedNoteContent', SharedNoteContentSchema);
