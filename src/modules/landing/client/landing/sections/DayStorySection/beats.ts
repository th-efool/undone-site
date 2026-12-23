/**
 * The day story held in the hand. The visitor's phone stands in for hers: a painting fills the screen, she taps,
 * and the piece takes the screen over. It moves in whole beats, never in between, so a long flick always lands on a finished picture.
 */
import { SCENES } from './story';

export type Beat =
  | { kind: 'pile' | 'long' | 'bits' | 'end' }
  /** `scene` counts in SCENES, from 1: she is somewhere, then what she taps fills the screen. */
  | { kind: 'place' | 'piece'; scene: number };

export const BEATS: Beat[] = [
  { kind: 'pile' }, { kind: 'long' }, { kind: 'bits' },
  ...SCENES.slice(1).flatMap((_, index): Beat[] => [{ kind: 'place', scene: index + 1 }, { kind: 'piece', scene: index + 1 }]),
  { kind: 'end' },
];

/** Which beat a place on the scroll belongs to, and where on the scroll a beat rests. */
export const beatAt = (p: number) => Math.min(BEATS.length - 1, Math.max(0, Math.round(p * (BEATS.length - 1))));
export const restOf = (beat: number) => beat / (BEATS.length - 1);
export const pieceBeat = (scene: number) => BEATS.findIndex((beat) => beat.kind === 'piece' && beat.scene === scene);

/** Where the phone is in each painting, as fractions of it. The piece opens out of it and closes back into it. */
export const PHONES: Record<string, [number, number]> = { bus: [0.61, 0.57], ten: [0.67, 0.485], curious: [0.63, 0.5], tired: [0.19, 0.49] };
