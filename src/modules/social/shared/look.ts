/**
 * How somebody stands in the group photo. Every face goes with every outfit: the pictures are
 * `public/images/friends/people/<face>-<outfit>.webp`, and the same with `-pencil` for a day that is not done yet.
 */
export const FACES = ['bob', 'glasses', 'bun', 'parting', 'hijab', 'beard', 'afro', 'blonde', 'ginger', 'short'] as const;
export const OUTFITS = ['coat', 'jumper', 'suit', 'raincoat', 'dress', 'sailor', 'fencer', 'astronaut', 'diver', 'cape'] as const;
export const COMPANY = ['cat', 'goose', 'dog', 'tortoise', 'telescope', 'trophy', 'gramophone', 'lemon', 'llama'] as const;
export const PLACES = ['quay', 'egypt', 'sea', 'curtain', 'moon'] as const;
export type Face = (typeof FACES)[number];
export type Outfit = (typeof OUTFITS)[number];
export type Company = (typeof COMPANY)[number];
export type Place = (typeof PLACES)[number];
/** Where another photo is taken than the ones named: its own place when it can be. */
export const placeUnlike = (own: Place, taken: readonly Place[], seed = 0): Place => {
  if (!taken.includes(own)) return own;
  const free = PLACES.filter((place) => !taken.includes(place));
  return free[seed % free.length];
};

export interface Look {
  face: Face;
  outfit: Outfit;
  /** Who or what stands next to them. */
  company: Company | null;
  /** Where their own photo is taken. */
  place: Place;
}

/** What decides which things somebody owns. */
export interface Earned {
  longestStreak: number;
  friends: number;
  /** Kinds of moments they ever had. */
  moments: ReadonlySet<string>;
  /** What friends gave them. */
  gifts: ReadonlySet<string>;
}
interface Item {
  name: string;
  /** How to get it. Without it, everybody has it from the start. */
  how?: string;
  has?: (earned: Earned) => boolean;
}
const FROM_A_FRIEND = 'From a friend';
const days = (count: number) => (earned: Earned) => earned.longestStreak >= count;
const moment = (kind: string) => (earned: Earned) => earned.moments.has(kind);

export const ITEMS: Readonly<Record<Outfit | Company | Place, Item>> = {
  coat: { name: 'Mustard coat' },
  jumper: { name: 'Big jumper' },
  suit: { name: 'Pink suit' },
  raincoat: { name: 'Raincoat' },
  dress: { name: 'Navy dress' },
  sailor: { name: 'Sailor', how: '3 days in a row', has: days(3) },
  fencer: { name: 'Fencer', how: '7 days in a row', has: days(7) },
  astronaut: { name: 'Astronaut', how: 'One huge day', has: moment('BIG_DAY') },
  diver: { name: 'Deep-sea diver', how: FROM_A_FRIEND },
  cape: { name: 'Opera cape', how: FROM_A_FRIEND },

  cat: { name: 'Cat' },
  goose: { name: 'Goose', how: 'Add a friend', has: ({ friends }) => friends > 0 },
  dog: { name: 'Dog', how: 'Keep a promise', has: moment('PLEDGE') },
  tortoise: { name: 'Tortoise', how: 'Win a streak back', has: moment('WON_BACK') },
  telescope: { name: 'Telescope', how: '14 days in a row', has: days(14) },
  trophy: { name: 'Trophy', how: 'Finish a cohort', has: moment('FINISHED') },
  gramophone: { name: 'Gramophone', how: FROM_A_FRIEND },
  lemon: { name: 'Lemon tree', how: FROM_A_FRIEND },
  llama: { name: 'Llama', how: FROM_A_FRIEND },

  quay: { name: 'The canal' },
  egypt: { name: 'The Nile' },
  sea: { name: 'Under the sea' },
  curtain: { name: 'On stage', how: '3 days in a row', has: days(3) },
  moon: { name: 'The moon', how: '10 days in a row', has: days(10) },
};
/** Things only a friend can leave for somebody. */
export const LEAVABLE = COMPANY.filter((item) => ITEMS[item].how === FROM_A_FRIEND);

export const owns = (item: keyof typeof ITEMS, earned: Earned) => !ITEMS[item].how || earned.gifts.has(item) || !!ITEMS[item].has?.(earned);

const STARTERS = OUTFITS.filter((item) => !ITEMS[item].how);
const from = (id: string, turn: number) => [...id].reduce((sum, letter) => (sum * 31 + letter.charCodeAt(0)) >>> 0, turn);
const known = <T extends string>(list: readonly T[], value: unknown) => list.find((item) => item === value);

/** A saved look, with whatever is missing filled in: before anybody picks one, they already look like somebody. */
export function readLook(saved: unknown, userId: string): Look {
  const look = (saved && typeof saved === 'object' ? saved : {}) as Partial<Record<keyof Look, unknown>>;
  return {
    face: known(FACES, look.face) ?? FACES[from(userId, 7) % FACES.length],
    outfit: known(OUTFITS, look.outfit) ?? STARTERS[from(userId, 3) % STARTERS.length],
    company: known(COMPANY, look.company) ?? null,
    place: known(PLACES, look.place) ?? 'quay',
  };
}

export const pictureOf = ({ face, outfit }: Pick<Look, 'face' | 'outfit'>, pencil = false) => `/images/friends/people/${face}-${outfit}${pencil ? '-pencil' : ''}.webp`;
export const thingOf = (item: Company | 'flowers', pencil = false) => `/images/friends/things/${item}${pencil ? '-pencil' : ''}.webp`;
export const placeOf = (place: Place) => `/images/friends/places/${place}.webp`;
/** How tall a thing is next to a person. */
export const TALL: Readonly<Record<Company | 'flowers', number>> = {
  cat: 0.27, goose: 0.36, dog: 0.4, tortoise: 0.2, telescope: 0.62, trophy: 0.36, gramophone: 0.52, lemon: 0.62, llama: 0.86, flowers: 0.22,
};
