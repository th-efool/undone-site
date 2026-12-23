export interface World {
  id: 'music' | 'space' | 'egypt' | 'sea';
  /** What someone might throw in the box. Typed there, then the page becomes that place. */
  goal: string;
  /** What comes back: four things from the feed, in no order and with no schedule. Each must be true, and worth stopping for. */
  finds: { watch: string; read: string; hear: string; friend: string };
  /** Light or dark words on this sky. */
  tone: 'dark' | 'light';
  /** What a visitor might type that belongs here. */
  words: RegExp;
}

/** In playing order: a hobby first, because it says fastest that Undone is for getting into things, not answering questions. */
export const WORLDS: World[] = [
  {
    id: 'music', goal: 'Guitar, finally', tone: 'dark',
    finds: { watch: 'Four chords, a hundred songs', read: 'Hendrix played his upside down', hear: 'Guess the song from one riff', friend: 'play this one for me on Friday?' },
    words: /\b(music\w*|guitars?|piano|sing\w*|songs?|drums?|violin|chords?|jazz|instruments?)\b/i,
  },
  {
    id: 'space', goal: 'Everything about space', tone: 'dark',
    finds: { watch: 'Falling into a black hole', read: 'On Venus, a day outlasts a year', hear: 'What a black hole sounds like', friend: 'ok you HAVE to see this one' },
    words: /\b(space|stars?|sky|planets?|moon|sun|astro\w*|cosm\w*|galax\w*|universe|black holes?|rockets?|physics|quantum)\b/i,
  },
  {
    id: 'egypt', goal: 'Ancient Egypt, all of it', tone: 'light',
    finds: { watch: 'Inside the Great Pyramid', read: 'To Cleopatra, the pyramids were ancient', hear: 'How a pharaoh may have sounded', friend: 'so we’re doing the museum on Sunday, right?' },
    words: /\b(egypt\w*|pyramids?|histor\w*|ancient|rom(e|an)\w*|greek\w*|archaeolog\w*|empires?|wars?|myth\w*|architecture)\b/i,
  },
  {
    id: 'sea', goal: 'Whatever lives in the deep sea', tone: 'dark',
    finds: { watch: 'Down the Mariana Trench', read: 'An octopus has three hearts', hear: 'A whale singing, miles away', friend: 'this octopus is so me' },
    words: /\b(sea|seas|ocean\w*|whales?|fish\w*|marine|div(e|ing)|swim\w*|biolog\w*|animals?|sharks?|corals?|nature|evolution)\b/i,
  },
];

/** The world a visitor's own words belong to, or -1. */
export const worldFor = (text: string) => WORLDS.findIndex(({ words }) => words.test(text));
