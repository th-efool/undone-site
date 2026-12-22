/** An Undone campaign: a ready-made challenge anyone can start as their own cohort. Its art leaves room for text. */
export interface SideQuestTemplate {
  id: string;
  title: string;
  subtitle: string;
  pace?: string;
  art: string;
  /** What lands in the prompt bar when someone picks it. */
  goal: string;
}

const ART = '/mock/thumbnails/';

export const SIDEQUESTS: SideQuestTemplate[] = [
  { id: 'reader', title: 'Become a Reader Again', subtitle: 'Rebuild the habit. Read\nwith intention.', pace: '15 min/day', art: `${ART}reader.webp`, goal: 'Help me become a reader again: rebuild a daily reading habit, 15 minutes a day' },
  { id: 'body-double', title: 'Body Doubling Room', subtitle: 'Focus better\ntogether.', art: `${ART}doubling.webp`, goal: 'Learn to focus better with body doubling: how it works and how to run focus sessions with other people' },
  { id: 'content-bottle', title: 'Your Content in a Bottle', subtitle: 'Consumption detox. Curate\nwhat you actually want.', art: `${ART}content-bottle.webp`, goal: 'Do a content detox: cut mindless scrolling and curate what I actually want to watch and read' },
  { id: '100-days', title: '100 Days of Code', subtitle: 'Code daily. Stay\naccountable.', pace: '30 min/day', art: `${ART}100dcode.jpg`, goal: '100 days of code: practise coding every day, 30 minutes a day, starting as a beginner' },
  { id: 'deep-work', title: 'Deep Work Month', subtitle: 'Stay off. Do what\nmatters.', pace: '20 min/day', art: `${ART}deep-work.webp`, goal: 'A month of deep work: build long, distraction-free focus, starting with 20 minutes a day' },
  { id: 'journaling', title: 'Daily Reflection', subtitle: 'Think clearly. Write\nconsistently.', pace: '10 min/day', art: `${ART}reflections.jpeg`, goal: 'Start a daily reflection habit: journal for 10 minutes a day and think more clearly' },
];
