export type Way = 'same' | 'talk' | 'room';

/**
 * The twelve windows of the painting, left to right and top to bottom. The four with telescopes are one group of
 * friends learning about space; `says` is what they write in the group chat. Everyone else has a goal in the study room.
 */
export const WINDOWS: { says?: string; goal?: string }[] = [
  { goal: 'Learning one song' },
  { says: 'The black hole one!!' },
  { goal: 'Better bread' },
  { goal: 'Painting trees' },
  { says: 'Why is it orange?' },
  { goal: 'Chess openings' },
  { goal: 'Chapter two' },
  { says: 'Hot gas, spinning' },
  { goal: 'Keep ferns alive' },
  { says: 'No spoilers, I’m behind!' },
  { goal: 'Left hand only' },
  { goal: 'Exam on Friday' },
];
export const WAYS: { id: Way; name: string; line: string }[] = [
  { id: 'same', name: 'Learn the same thing', line: 'Send your friends a link. Everyone gets the same videos and chapters, and enjoys them whenever they have a minute.' },
  { id: 'talk', name: 'Help each other', line: 'You share one group chat. If something makes no sense, ask. Someone has just been there.' },
  { id: 'room', name: 'Stay on track', line: 'Learning different things? Meet in an online study room. One timer runs for everyone, so nobody drifts off.' },
];
