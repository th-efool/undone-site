import mongoose, { Schema, type Model } from 'mongoose';

/** Who changed what in a live cohort, with what is needed to take it back. Kept a year. */
export interface CohortHistoryRow {
  _id: string; cohortId: string; at: Date; by: string; via: 'web' | 'claude'; key?: string | null;
  area: string; what: string;
  items: { label: string; before: string | null; after: string | null }[];
  undo?: { kind: string; [data: string]: unknown } | null;
  undoneAt?: Date | null; undoneBy?: string | null;
}
const history = new Schema<CohortHistoryRow>({
  _id: { type: String, required: true }, cohortId: { type: String, required: true }, at: { type: Date, required: true },
  by: { type: String, required: true }, via: { type: String, required: true }, key: String, area: { type: String, required: true }, what: { type: String, required: true },
  items: { type: [new Schema({ label: String, before: String, after: String }, { _id: false })], default: [] },
  undo: Schema.Types.Mixed, undoneAt: Date, undoneBy: String,
}, { collection: 'cohort_history', versionKey: false, minimize: false });
history.index({ cohortId: 1, at: -1, _id: -1 });
history.index({ at: 1 }, { expireAfterSeconds: 365 * 86_400 });

/** Lesson changes that nobody but the managers sees yet. One per cohort. */
export interface CohortDraftRow { _id: string; revision: number; base: string; outline: unknown; by: string; at: Date }
const draft = new Schema<CohortDraftRow>({
  _id: { type: String, required: true }, revision: { type: Number, required: true }, base: { type: String, required: true },
  outline: { type: Schema.Types.Mixed, required: true }, by: { type: String, required: true }, at: { type: Date, required: true },
}, { collection: 'cohort_lesson_drafts', versionKey: false, minimize: false });

/** Something big Claude prepared, or an offer of ownership. A person decides within a week. */
export interface CohortRequestRow {
  _id: string; cohortId: string; kind: string; data: Record<string, unknown>; by: string; key?: string | null; note?: string | null;
  /** Only this person decides it (an offer of ownership). */
  forUser?: string | null;
  at: Date; until: Date; state: 'open' | 'done' | 'declined';
}
const request = new Schema<CohortRequestRow>({
  _id: { type: String, required: true }, cohortId: { type: String, required: true }, kind: { type: String, required: true }, data: { type: Schema.Types.Mixed, default: {} },
  by: { type: String, required: true }, key: String, note: String, forUser: String, at: { type: Date, required: true }, until: { type: Date, required: true }, state: { type: String, required: true },
}, { collection: 'cohort_requests', versionKey: false, minimize: false });
request.index({ cohortId: 1, state: 1, at: -1 });
request.index({ until: 1 }, { expireAfterSeconds: 30 * 86_400 });

const model = <T>(name: string, schema: Schema<T>) => (mongoose.models[name] as Model<T> | undefined) ?? mongoose.model<T>(name, schema);
export const CohortHistory = model<CohortHistoryRow>('CohortHistory', history);
export const CohortDraft = model<CohortDraftRow>('CohortDraft', draft);
export const CohortRequest = model<CohortRequestRow>('CohortRequest', request);
