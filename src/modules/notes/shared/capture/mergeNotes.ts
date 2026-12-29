import type { NoteRecord } from '../personal-workspace/contracts';
import { mergeCaptures, type El } from './arrange';

/** What an insert may change on somebody's drawing while making room. */
const ROOM = new Set(['x', 'y', 'width', 'height', 'points', 'version', 'versionNonce', 'updated', 'index', 'seed']);

const drawnIn = (elements: El[]) =>
  JSON.stringify(
    elements
      .filter((el) => !el.isDeleted && !el.customData?.capture && !el.customData?.captureHead)
      .sort((a, b) => (a.id < b.id ? -1 : 1))
      .map((el) => Object.entries(el).filter(([key]) => !ROOM.has(key)).sort(([a], [b]) => (a < b ? -1 : 1))),
  );

const about = ({ title, notebookId, archived, away, favorite, tags, capture }: NoteRecord) =>
  JSON.stringify([title, notebookId, archived ?? false, away ?? false, favorite ?? false, tags ?? [], capture?.settings, capture?.keys, capture?.lessons]);

/**
 * One note that got captures on two devices, as one. Null when anything else differs too: then the person chooses,
 * as for every other note.
 */
export function mergeNotes(local: NoteRecord | null, remote: NoteRecord | null): NoteRecord | null {
  if (local?.contentType !== 'canvas' || remote?.contentType !== 'canvas' || !local.capture || !remote.capture) return null;
  const mine = local.canvasData.elements as El[];
  const theirs = remote.canvasData.elements as El[];
  if (about(local) !== about(remote) || drawnIn(mine) !== drawnIn(theirs)) return null;

  const removed = new Set([...(local.capture.removed ?? []), ...(remote.capture.removed ?? [])]);
  // Known here and missing there means taken out; anything else missing there is only new here.
  const known = removed;
  const kept = theirs.filter((el) => !removed.has((el.customData?.capture as { id?: string } | undefined)?.id ?? ''));
  const elements = mergeCaptures(mine, kept, known, local.capture.settings);
  const files = new Set(elements.map((el) => el.fileId).filter(Boolean));
  const assetHashes = Object.fromEntries(
    Object.entries({ ...remote.canvasData.assetHashes, ...local.canvasData.assetHashes }).filter(([id]) => files.has(id)),
  );
  return {
    ...local,
    updatedAt: local.updatedAt > remote.updatedAt ? local.updatedAt : remote.updatedAt,
    capture: { ...local.capture, ...(removed.size && { removed: [...removed].sort().slice(-500) }) },
    canvasData: { ...local.canvasData, elements, assetHashes, assetFileIds: Object.keys(assetHashes) },
  };
}
