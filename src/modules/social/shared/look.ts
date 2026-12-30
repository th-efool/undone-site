/** Everybody is a small creature: a shape and a colour. Nothing is stored but these two words, and everything is free. */
export const SHAPES = ['round', 'bean', 'box', 'tall', 'hill', 'ear', 'drop'] as const;
export const COLOURS = { pink: '#e58aa8', coral: '#f0805e', violet: '#9489dc', teal: '#45b5a8', amber: '#f3ad3d', blue: '#5b97da', green: '#86b657' } as const;
export type Shape = (typeof SHAPES)[number];
export type Colour = keyof typeof COLOURS;
export const COLOUR_NAMES = Object.keys(COLOURS) as [Colour, ...Colour[]];
export interface Look { shape: Shape; color: Colour }

const from = (id: string, turn: number) => [...id].reduce((sum, letter) => (sum * 31 + letter.charCodeAt(0)) >>> 0, turn);
/** What was saved, or what their id makes of them: before anybody picks, they already look like somebody. Looks from before creatures read as nothing. */
export function readLook(saved: unknown, userId: string): Look {
  const look = (saved && typeof saved === 'object' ? saved : {}) as Partial<Record<keyof Look, unknown>>;
  return {
    shape: SHAPES.find((one) => one === look.shape) ?? SHAPES[from(userId, 7) % SHAPES.length],
    color: COLOUR_NAMES.find((one) => one === look.color) ?? COLOUR_NAMES[from(userId, 3) % COLOUR_NAMES.length],
  };
}

/** Things friends leave for each other. Only the last three are still given; the others may lie in old cards. */
export const COMPANY = ['cat', 'goose', 'dog', 'tortoise', 'telescope', 'trophy', 'gramophone', 'lemon', 'llama'] as const;
export type Company = (typeof COMPANY)[number];
export const LEAVABLE = ['gramophone', 'lemon', 'llama'] as const satisfies readonly Company[];
export const THINGS: Readonly<Record<Company, string>> = { cat: 'Cat', goose: 'Goose', dog: 'Dog', tortoise: 'Tortoise', telescope: 'Telescope', trophy: 'Trophy', gramophone: 'Gramophone', lemon: 'Lemon tree', llama: 'Llama' };
export const thingOf = (item: Company | 'flowers') => `/images/friends/things/${item}.webp`;
