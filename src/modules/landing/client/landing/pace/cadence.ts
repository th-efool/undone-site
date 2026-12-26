/**
 * The cadence of the page on a computer: where it rests, and how long each scene takes when it is left to itself.
 * How it moves between those places is in `ride.ts`.
 */

/** A place to rest: where on its section (0 to 1), and how long the way there takes from the rest before it. `fast` is how many times faster it may be pushed. */
export type Rest = [at: number, ms: number, fast?: number | null];
export const restsOf = (rests: Rest[]) => ({ 'data-rests': JSON.stringify(rests) });

/** From one section to the next. */
export const TURN_PAGE = 950;
export const GLIDE = 'undone:glide';
/** Moves the page to `y` at its own pace, or as the browser does it where the page has no pace of its own. */
export function glideTo(y: number) {
  if (window.dispatchEvent(new CustomEvent(GLIDE, { detail: y, cancelable: true }))) window.scrollTo({ top: y, behavior: 'smooth' });
}

export interface Stop { y: number; ms: number; fast?: number }

/** Every resting place of the page from top to bottom, from sections given in the order they appear. */
export function stopsOf(sections: { top: number; height: number; rests?: Rest[] }[], screen: number): Stop[] {
  const stops = sections.flatMap(({ top, height, rests }): Stop[] => {
    const spare = height - screen;
    if (rests) return rests.map(([at, ms, fast]) => ({ y: top + at * spare, ms, fast: fast ?? undefined }));
    // What does not fit on the screen gets rests of its own, down to its lower edge.
    const more = spare > screen * 0.15 ? Math.ceil(spare / (screen * 0.8)) : 0;
    return Array.from({ length: more + 1 }, (_, n) => ({ y: top + (more ? (n / more) * spare : 0), ms: n ? Math.max(700, (TURN_PAGE * spare) / more / screen) : TURN_PAGE }));
  });
  return stops.map((stop) => ({ ...stop, y: Math.round(stop.y) }));
}
