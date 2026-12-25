import type { ExploreCohort } from './contracts';

const ART = '/images/explore/world/';
const THUMBS = '/images/creation/thumbs/';

export interface Topic {
  id: string;
  label: string;
  match: RegExp;
  /** Stands on the globe. */
  landmark: string;
  /** Painted covers for cohorts that have none. */
  covers: string[];
}

const topic = (
  id: string,
  label: string,
  match: RegExp,
  landmark: string,
  covers: string[],
): Topic => ({
  id,
  label,
  match,
  landmark: `${ART}${landmark}.webp`,
  covers: covers.map((name) => `${THUMBS}${name}.webp`),
});

/** Cohorts no pattern recognises still get a home, so a brand new subject works on day one. */
export const WILD: Topic = topic('wild', 'Wild cards', /$^/, 'o-balloon', ['hot-air-balloon', 'mountain-hiker', 'grand-library', 'clockwork-gears']);

/** Order matters: the first match wins, so narrow subjects come before broad ones. */
export const TOPICS: Topic[] = [
  topic('ai', 'AI', /\b(ai|a\.i\.|llms?|gpt|agents?|robot\w*|transformers?)\b|artificial intel|language model|machine learning|deep learning|neural net/i, 'l-robot', ['clockwork-gears', 'brain-garden', 'laptop-desk']),
  topic('music', 'Music', /music|guitar|piano|violin|\bsong|singing|\bdrum|\bjazz\b|\bchords?\b/i, 'l-piano', ['piano-room', 'guitar-vinyl']),
  topic('games', 'Games & strategy', /\bchess\b|\bpoker\b|strateg|puzzle|game (design|dev|theory)|\bgames?\b/i, 'l-knight', ['chess-knight']),
  topic('space', 'Space', /\bspace\b|astronom|planet|\bstars?\b|rocket|cosmo|galax|black hole|\bnasa\b/i, 'l-rocket', ['saturn-rings', 'rocket-launch', 'night-telescope']),
  topic('sea', 'The sea', /\bsea\b|ocean|marine|\breef|coral|sailing|\bsurf|\bdiving\b/i, 'l-lighthouse', ['ocean-wave', 'coral-turtle', 'sailboat-lighthouse']),
  topic('plants', 'Plants', /\bplants?\b|garden|botan|\btrees?\b|flower|farming/i, 'l-monstera', ['monstera-pot', 'veg-garden', 'bee-sunflower']),
  topic('animals', 'Animals', /\banimals?\b|\bbirds?\b|\bdogs?\b|\bcats?\b|wildlife|insect|zoolog/i, 'o-fox', ['sleeping-fox', 'autumn-deer', 'bee-sunflower']),
  topic('food', 'Food', /cook|\bbak(e|ing)\b|bread|\bfood\b|recipe|coffee|\bspice|kitchen|\bwine\b/i, 'l-oven', ['bread-dough', 'spice-market', 'cafe-croissant']),
  topic('ancient', 'Ancient worlds', /ancient|egypt|pharaoh|\brome\b|\broman|greek|\bmyth|archaeolog|dynast/i, 'l-pyramid', ['pyramid-camel', 'greek-temple', 'marble-bust']),
  topic('film', 'Film & photo', /\bfilm|cinema|photo|camera|video edit|documentar/i, 'l-film', ['film-camera', 'nyc-taxi']),
  topic('writing', 'Books & writing', /writing|\bwrite\b|literature|poet|\bnovel|\bbooks?\b|journalis|storytell/i, 'l-books', ['typewriter-desk', 'pen-journal', 'grand-library']),
  topic('maths', 'Maths', /\bmath|algebra|calculus|geometry|statistic|probabilit|\bmatri(x|ces)\b/i, 'l-solids', ['chalkboard-math', 'bauhaus-shapes']),
  topic('coding', 'Code', /\bcod(e|ing)\b|program|software|algorithm|computer|web dev|javascript|typescript|python|\brust\b|\breact\b|\bdsa\b|operating system|networking|\bsql\b|database/i, 'l-computer', ['laptop-desk', 'clockwork-gears']),
  topic('business', 'Business', /business|startup|entrepren|financ|invest|econom|marketing|\bmoney\b|\bsales\b|manage/i, 'l-market', ['spice-market', 'nyc-taxi']),
  topic('body', 'Body & sport', /fitness|workout|\byoga\b|running|\bsports?\b|health|nutrition|\bsleep|medic|anatom|strength/i, 'l-podium', ['mountain-hiker', 'dancer-leap']),
  topic('mind', 'Mind & ideas', /psycholog|philosoph|\bmind|habit|productiv|\bfocus\b|memory|ethic|confidence/i, 'o-bust', ['brain-garden', 'cliff-meditation', 'marble-bust']),
  topic('art', 'Art & design', /\bart\b|\barts\b|paint|draw|watercolou?r|design|illustrat|sculpt|pottery|craft|architect/i, 'l-easel', ['painter-easel', 'bauhaus-shapes', 'pottery-wheel']),
  topic('places', 'Places & languages', /travel|language|spanish|french|japan|italian|german|hindi|geograph|\bcit(y|ies)\b|culture/i, 'l-pagoda', ['japan-temple', 'venice-canal', 'florence-skyline', 'moroccan-courtyard']),
  topic('history', 'History', /histor|\bwars?\b|empire|revolution|medieval|centur/i, 'l-temple', ['steam-viaduct', 'cliff-castle', 'greek-temple']),
  topic('making', 'How things work', /engineer|electronic|energy|mechanic|\bdiy\b|build a|woodwork|\bclimate/i, 'l-windmill', ['clockwork-gears', 'steam-viaduct']),
  topic('science', 'Science', /scien|physics|chemi|biolog|\bdna\b|genetic|evolution|quantum/i, 'l-microscope', ['lab-flask', 'dna-helix', 'night-telescope']),
];

export const TOPIC_BY_ID = new Map([...TOPICS, WILD].map((item) => [item.id, item]));

/**
 * The creator's own labels decide before the title does, and tags come last,
 * so "Big Ideas in Science" tagged "philosophy" stays in Science.
 */
export function topicOf(cohort: Pick<ExploreCohort, 'primaryTopic' | 'categories' | 'title' | 'tags'>): Topic {
  for (const text of [cohort.categories.join(' | '), cohort.primaryTopic ?? '', cohort.title, cohort.tags.join(' | ')]) {
    const found = text && TOPICS.find((item) => item.match.test(text));
    if (found) return found;
  }
  return WILD;
}

export function hash(text: string): number {
  let value = 0;
  for (const char of text) value = (value * 31 + char.charCodeAt(0)) >>> 0;
  return value;
}
