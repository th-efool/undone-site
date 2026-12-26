/** A piece somebody left before the end. It waits here until the next sign of life takes it along; it is never worth a request of its own. */
export interface LeftPiece {
  chunkId: string;
  lessonId: string;
  cohortId: string;
  total: number;
  /** Real seconds seen, furthest second, seeks back and where the latest one landed. */
  sec: number;
  pos: number;
  back: number;
  backAt?: number;
}

const MOST = 20;
const waiting = new Map<string, LeftPiece>();

export function leavePiece(piece: LeftPiece) {
  waiting.delete(piece.chunkId);
  waiting.set(piece.chunkId, piece);
  if (waiting.size > MOST) waiting.delete(waiting.keys().next().value!);
}

export function takeLeft(): LeftPiece[] {
  const pieces = [...waiting.values()];
  waiting.clear();
  return pieces;
}
