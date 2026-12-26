/** The hero's worked example: four long things, cut into pieces, and the piece that suits each mood. All of it is made up. */
export type MoodId = 'tired' | 'bus' | 'awake';
export type ClipId = 'piano' | 'bridge' | 'coffee';

export type Source = { kind: string; size: string; title: string; pieces: number; clip?: ClipId };

export const SOURCES: readonly Source[] = [
  { kind: 'Playlist', size: '24 videos', title: 'Music theory, from zero', pieces: 6, clip: 'piano' },
  { kind: 'Video', size: '1 h 12 min', title: 'How bridges stand up', pieces: 5, clip: 'bridge' },
  { kind: 'Article', size: '50 min', title: 'A history of coffee', pieces: 5, clip: 'coffee' },
  { kind: 'PDF', size: '212 pages', title: 'Economics for beginners', pieces: 6 },
];

type Lesson = { title: string; from: string; piece: string; minutes: number; code: string; watched: number };
type Mood = {
  id: MoodId;
  label: string;
  why: readonly [string, string];
  tone: 'light' | 'dark';
  /** Which source plays, and which of its pieces, counted from zero. */
  source: number;
  piece: number;
  lesson: Lesson;
  watch?: { clip: ClipId; caption: string };
  read?: { heading: string; text: readonly string[]; marked?: number; aloud?: boolean };
};

export const MOODS: readonly Mood[] = [
  {
    id: 'tired', label: 'Tired', why: ['You’re tired, so here’s ', 'an easy 5 minutes.'], tone: 'dark', source: 0, piece: 2,
    lesson: { title: 'Why some songs give you chills', from: 'YouTube', piece: 'Piece 3 of 6', minutes: 5, code: 'S1:E3', watched: 36 },
    watch: { clip: 'piano', caption: 'That shiver is your brain guessing right.' },
  },
  {
    id: 'bus', label: 'On the bus', why: ['Your eyes are busy, so ', 'this one reads aloud.'], tone: 'dark', source: 2, piece: 1,
    lesson: { title: 'How coffee crossed the sea', from: 'Article', piece: 'Piece 2 of 5', minutes: 8, code: 'S1:E2', watched: 26 },
    read: {
      heading: 'One port, one secret', marked: 1, aloud: true,
      text: [
        'For two hundred years, almost every cup in the world came through one port.',
        'Then a few seeds left Yemen, hidden, the story goes, under a traveller’s belt.',
        'They were planted on a hillside in southern India, and the port lost its secret.',
        'Within a century there was coffee growing on three continents, and nobody could call it back.',
      ],
    },
  },
  {
    id: 'awake', label: 'Wide awake', why: ['You’ve got the energy for ', 'the long, good part.'], tone: 'light', source: 3, piece: 2,
    lesson: { title: 'What a price is really telling you', from: 'PDF', piece: 'Pages 31 to 44', minutes: 18, code: 'S1:E3', watched: 22 },
    read: {
      heading: 'A message, not a number',
      text: [
        'A price looks like a number on a tag. It is closer to a message, sent by thousands of people who never meet.',
        'When frost ruins a harvest in one country, nobody has to telephone every café. The price of beans goes up, and everyone hears it at once.',
        'So a rising price is not only bad news. It is a request: use a little less, grow a little more.',
      ],
    },
  },
];
