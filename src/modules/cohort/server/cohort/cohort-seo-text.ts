import { listOf, plural, type CohortPage } from '@/src/modules/cohort/shared/page';

/**
 * The words search results and link previews get for a public cohort. Made from what its page shows,
 * each time it is served, so old cohorts and edited ones need no backfill.
 */

/** The root layout puts "Undone > " before every title; this is what is left of the 60 that results show. */
export const TITLE_MAX = 51;
export const DESCRIPTION_MAX = 160;

/** Not the creator's words: our generator's stock sentences, the raw thing typed to build the cohort, or a plug. */
const BOILERPLATE = /^a structured learning cohort\b|grounded in \d+ curated|^i (want|need|would like)\b|^(teach|help) me\b|\b(subscribe|patreon)\b/i;
const FILLER = /^(online course|structured learning|free|general knowledge|learning|course)$/i;
/** A lesson name that says nothing about what is in it. */
const NAMELESS = /^(section|part|lesson|chunk|video|chapter|module|episode|introduction|intro|notes?)\s*\d*$/i;

/** Text fit for a search result: no links, hashtags, emoji, bracketed tags or markdown. */
export const searchText = (text: string | null | undefined) => (text ?? '')
  .replace(/https?:\/\/\S+|www\.\S+/gi, ' ')
  .replace(/(^|\s)#[\p{L}\p{N}_]+/gu, '$1')
  .replace(/^\s*#+\s|\[[^\]]*\]|【[^】]*】|[*`]|[\p{Extended_Pictographic}\u{FE0F}\u{200D}]/gu, ' ')
  .replace(/([!?])\1+/g, '$1')
  .replace(/\s+/g, ' ')
  .trim()
  .replace(/^[|–—:-]+\s*|\s*[|–—:,;-]+$/g, '');

const clipWords = (text: string, max: number) =>
  text.length <= max ? text : `${text.slice(0, max - 1).replace(/\s+\S*$/, '').replace(/[\s,;:|–—-]+$/, '')}…`;

const unique = (items: string[]) => [...new Map(items.map((item) => [item.toLowerCase(), item])).values()];

function headline(name: string, lessons: number) {
  let title = name;
  if (title.length > TITLE_MAX) {
    const lead = title.split(/\s+[|–—-]\s+|:\s+|\s+\(/)[0];
    title = lead.length >= 12 && lead.length <= TITLE_MAX ? lead : clipWords(title, TITLE_MAX);
  }
  const count = `: ${plural(lessons, 'lesson')}`;
  return lessons > 1 && !/[:|–—]|lesson/i.test(title) && title.length + count.length <= TITLE_MAX ? title + count : title;
}

function spoken(minutes: number) {
  if (minutes < 60) return `about ${plural(minutes, 'minute')}`;
  const hours = Math.round(minutes / 30) / 2;
  return `about ${hours} ${hours === 1 ? 'hour' : 'hours'}`;
}

/** "Prefix A, B and C.", with as many names as fit. Names with commas in them would run into each other. */
function listing(prefix: string, names: string[], max: number) {
  const simple = names.filter((name) => !name.includes(','));
  for (let count = Math.min(simple.length, 4); count >= Math.min(2, names.length) && count > 0; count--) {
    const some = simple.slice(0, count);
    const text = `${prefix} ${count < names.length ? `${some.join(', ')} and more` : listOf(some)}.`;
    if (text.length <= max) return text;
  }
  return null;
}

/** The creator's own words, cut at a sentence end when one is near enough. */
function opening(text: string, max: number) {
  const whole = /[.!?…]$/.test(text) ? text : `${text}.`;
  if (whole.length <= max) return whole;
  let kept = '';
  for (const sentence of text.split(/(?<=[.!?])\s+/)) {
    const next = kept ? `${kept} ${sentence}` : sentence;
    if (next.length > max) break;
    kept = next;
  }
  if (kept.length >= 40) return kept;
  // Else end at the last colon or dash that fits, so the line still reads as finished.
  const clause = text.slice(0, max).match(/^(.{39,})(?=[:;]\s| [–—] )/)?.[1];
  return clause ? `${clause}.` : clipWords(text, max);
}

export function describeCohort(page: CohortPage, row: { primaryTopic?: string | null; categories?: string[]; tags?: string[] }) {
  // The layout already puts our name in front.
  const name = searchText(page.title).replace(/^undone\s*[>|:–—-]\s*|\s*[>|–—-]\s*undone$/i, '') || 'Cohort';
  const lessons = page.seasons.flatMap((season) => season.lessons);
  const minutes = lessons.every((lesson) => lesson.minutes) ? lessons.reduce((sum, lesson) => sum + lesson.minutes!, 0) : 0;
  const lessonNames = lessons.map((lesson) => searchText(lesson.title));
  const named = unique(lessonNames
    .map((title) => title.replace(/(,| [–—-])\s*part \d+$/i, '').replace(/[.!?]+$/, ''))
    .filter((title) => title.length >= 4 && title.length <= 70 && !NAMELESS.test(title) && title.toLowerCase() !== name.toLowerCase()));

  const facts = lessons.length ? `${plural(lessons.length, 'lesson')}${minutes ? `, ${spoken(minutes)}` : ''}. Free on Undone.` : 'Free on Undone.';
  const room = DESCRIPTION_MAX - facts.length - 1;
  const own = [page.subtitle, page.about].map(searchText).find((text) => text.length >= 40 && !BOILERPLATE.test(text));
  let lead: string;
  if (own) {
    lead = opening(own, room);
    const covers = lead.length + facts.length + 1 < 120 ? listing('Covers', named, room - lead.length - 1) : null;
    if (covers) lead = `${lead} ${covers}`;
  } else {
    lead = listing(`${clipWords(name, 60)}:`, named, room) ?? clipWords(`Learn ${name} a little at a time.`, room);
  }

  const outcomes = page.outcomes.map(searchText).filter(Boolean);

  return {
    name,
    title: headline(name, lessons.length),
    description: `${lead} ${facts}`,
    keywords: unique([row.primaryTopic, ...(row.categories ?? []), ...(row.tags ?? []), ...named.slice(0, 6)]
      .map(searchText)
      .filter((word) => word.length >= 2 && word.length <= 60 && !FILLER.test(word))).slice(0, 10),
    teaches: (outcomes.length ? outcomes : named).slice(0, 8),
    lessonNames,
    minutes,
    ogAlt: `${name}${lessons.length ? `: ${plural(lessons.length, 'lesson')}` : ''} on Undone`,
    /** A cohort with nothing to play is kept out of search. */
    indexable: lessons.length > 0,
  };
}
