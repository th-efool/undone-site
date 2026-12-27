/** A told section in the hand. While its scene is still playing the page waits; a swipe then finishes the scene instead. */
export interface Told { busy: () => boolean; finish: () => void }
const told = new Map<HTMLElement, Told>();

export function holdPage(section: HTMLElement, story: Told) {
  told.set(section, story);
  return () => { told.delete(section); };
}

/** The story that fills the screen and has not finished its scene. */
export function unfinished(): Told | undefined {
  const slack = window.innerHeight * 0.25;
  for (const [section, story] of told) {
    const { top, bottom } = section.getBoundingClientRect();
    if (top <= slack && bottom >= window.innerHeight - slack && story.busy()) return story;
  }
}
