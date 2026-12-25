/** How large a photo is shown and where it lies, counted from its place in the middle. */
export interface View { scale: number; x: number; y: number }
export const FLAT: View = { scale: 1, x: 0, y: 0 };
export const MOST = 6;

const between = (value: number, most: number) => Math.max(-most, Math.min(most, value));
/** Keeps a photo from being pushed off the screen. `box` is the photo at its own size, `room` the screen. */
export function hold({ scale, x, y }: View, box: { width: number; height: number }, room: { width: number; height: number }): View {
  if (scale <= 1) return FLAT;
  return { scale, x: between(x, Math.max(0, (box.width * scale - room.width) / 2)), y: between(y, Math.max(0, (box.height * scale - room.height) / 2)) };
}
/** Closer or further, with whatever is under `at` (counted from the middle of the screen) staying where it is. */
export function zoomTo(view: View, wanted: number, at: { x: number; y: number }): View {
  const scale = Math.max(1, Math.min(MOST, wanted));
  const ratio = scale / view.scale;
  return { scale, x: at.x - (at.x - view.x) * ratio, y: at.y - (at.y - view.y) * ratio };
}
