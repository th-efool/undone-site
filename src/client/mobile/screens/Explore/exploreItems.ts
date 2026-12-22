import type { UseExploreResult } from '@/src/modules/feed-home/client/explore/hooks/useExplore';
import type { SideQuest, Topic } from '@/src/modules/feed-home/client/explore/models';
import { getCohortHref } from '@/src/client/navigation/cohortLinks';
import { cohortRepository } from '@/src/client/repositories/cohortRepository';

export interface ExploreItem {
  id: string;
  href: string;
  title: string;
  cover: string;
  /** Short facts line, for example "20 min/day · 12 learners". */
  meta: string;
  author?: string;
  topicIds: string[];
  searchText: string;
}

/** Topic that means "what is trending" rather than a subject. */
export const TRENDING_TOPIC_ID = 'trending';

/**
 * The Explore API returns no categories, so subjects are matched on the words of a cohort.
 * Each entry is a list of word starts; "\b" pins short words to a whole word.
 */
const TOPIC_WORDS: Record<string, string> = {
  it: 'cod(e|ing)|program|software|javascript|typescript|react|docker|kubernetes|python|algorithm|dsa|operating system|network|linux|database|web|computer|system design',
  science: 'data|science|ai\\b|machine learning|deep learning|python|statistic|neural|llm',
  business: 'business|financ|money|invest|startup|econom|accounting',
  design: 'design|ui\\b|ux\\b|creativ|typograph|figma|illustrat|drawing|painting',
  writing: 'language|spanish|german|french|japanese|english|hindi|vocabular|grammar',
  health: 'habit|focus|deep work|reflect|journal|mindful|productiv|disciplin|detox|body doubl|sleep',
  acting: 'arts?\\b|philosoph|literature|theat|read(er|ing)|poet|mytholog|histor|dynast|culture',
  community: 'psycholog|sociolog|politic|econom|society|social science|anthropolog|histor',
  film: 'photo|video|film|camera|cinema',
  food: 'nutrition|food|cook|diet|recipe|health',
  music: 'music|guitar|piano|song|audio',
  outdoor: 'earth|environment|climate|nature|geolog|ecolog|ocean',
  sports: 'sport|fitness|running|workout|exercise',
  games: 'market|sales|brand|advert|copywrit',
  'cs-core': 'cod(e|ing)|program|software|javascript|react|python|algorithm|dsa|operating system|network|computer',
  history: 'histor|dynast|empire|ancient|civili[sz]ation',
  systems: 'network|operating system|distributed|system design|linux|docker|kubernetes',
  mythology: 'myth|culture|legend|folklore',
};

function topicPattern(topic: Topic) {
  const words =
    TOPIC_WORDS[topic.id] ??
    topic.name
      .toLowerCase()
      .split(/[^\p{L}\p{N}]+/u)
      .filter((word) => word.length > 2)
      .join('|');
  return words ? new RegExp(`\\b(${words})`, 'i') : null;
}

const oneLine = (text?: string) => (text ?? '').replace(/\s+/g, ' ').trim();
/** Joins facts so a wrapped line breaks between them, never inside one. */
const facts = (...parts: (string | undefined)[]) =>
  parts
    .map(oneLine)
    .filter((part) => part && !/^0 /.test(part))
    .map((part) => part.replace(/ /g, '\u00a0'))
    .join(' · ');

const memberCount = (quest: SideQuest) => parseInt(quest.participantCount.replace(/,/g, ''), 10) || 0;

/** Maps the Explore collections to one card shape and one de-duplicated searchable list. */
export function buildExploreItems(explore: UseExploreResult) {
  const patterns = (explore.topics ?? [])
    .filter((topic) => topic.id !== TRENDING_TOPIC_ID)
    .map((topic) => ({ topic, pattern: topicPattern(topic) }));

  // The API pads its lists with starter entries that have no cohort behind them (no cohortId):
  // their pages do not exist, so only published cohorts and the learner's own are shown.
  const ownIds = new Set(cohortRepository.list().map((cohort) => cohort.id));
  const isReal = (source: { id: string; cohortId?: string }) =>
    Boolean(source.cohortId) || ownIds.has(source.id);

  const toItem = (
    source: { id: string; cohortId?: string; title: string; thumbnail: string },
    meta: string,
    detail?: string,
    author?: string,
  ): ExploreItem => {
    const title = oneLine(source.title);
    const text = `${title} ${oneLine(detail)}`;
    const topics = patterns.filter(({ pattern }) => pattern?.test(text)).map(({ topic }) => topic);
    return {
      id: source.cohortId ?? source.id,
      href: getCohortHref(source.cohortId ?? source.id),
      title,
      cover: source.thumbnail,
      meta,
      author: oneLine(author) || undefined,
      topicIds: topics.map((topic) => topic.id),
      searchText: `${text} ${author ?? ''} ${topics.map((topic) => topic.name).join(' ')}`.toLowerCase(),
    };
  };

  const quests = explore.trendingQuests?.length ? explore.trendingQuests : explore.trendingSideQuests;
  const trending = (quests ?? [])
    .filter(isReal)
    .sort((a, b) => memberCount(b) - memberCount(a))
    .map((quest) => toItem(quest, facts(quest.dailyGoal, quest.participantCount), quest.subtitle));
  const fresh = (explore.recentlyPublished ?? [])
    .filter(isReal)
    .map((article) =>
      toItem(article, facts(article.learnerCount, article.publishedLabel), undefined, article.author),
    );

  // A cohort in both lists is one result, searchable by its description and its author.
  const all = new Map(trending.map((item) => [item.id, item]));
  for (const item of fresh) {
    const known = all.get(item.id);
    all.set(
      item.id,
      known
        ? {
            ...known,
            topicIds: [...new Set([...known.topicIds, ...item.topicIds])],
            searchText: `${known.searchText} ${item.searchText}`,
          }
        : item,
    );
  }
  return { trending, fresh, all: [...all.values()] };
}

/** Every typed word has to appear in the title, description, author or topic of an item. */
export function matchesQuery(item: ExploreItem, query: string) {
  return query
    .toLowerCase()
    .split(/\s+/)
    .every((word) => item.searchText.includes(word));
}
