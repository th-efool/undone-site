import 'server-only';
import { hash, topicOf } from '@/src/modules/feed-home/shared/explore/topics';
import { type CohortPage, type PageSeason } from '@/src/modules/cohort/shared/page';
import { cleanSeason, lessonTitles } from '@/src/modules/cohort/shared/titles';

type Json = Record<string, unknown>;
interface LessonRow {
  id: string; title: string; duration: number | null; isPublished: boolean; videoId: string | null; videoUrl: string | null; chunks: unknown;
}
/** What both the public and the private loader select. */
export interface CohortRow {
  id: string; title: string; subtitle: string | null; description: string | null; coverImage: string | null;
  categories: string[]; tags: string[]; primaryTopic: string | null; learningOutcomes: string[]; requirements: string[];
  creator: { name: string | null; username: string | null } | null;
  seasons: { id: string; title: string | null; lessons: LessonRow[] }[];
  _count: { members: number };
}

const YOUTUBE = /(?:youtu\.be\/|[?&]v=|\/(?:embed|shorts|vi(?:_webp)?)\/)([\w-]{11})/;
const videoOf = (lesson: LessonRow) => (lesson.videoId && /^[\w-]{11}$/.test(lesson.videoId) ? lesson.videoId : YOUTUBE.exec(lesson.videoUrl ?? '')?.[1] ?? null);
const piecesOf = (lesson: LessonRow) => (Array.isArray(lesson.chunks) ? (lesson.chunks as Json[]).filter((piece) => piece && idOf(piece)) : []);
const idOf = (piece: Json) => { const id = piece.id ?? piece.chunkId; return id === undefined || id === null ? '' : String(id).trim(); };

/** YouTube has these two sizes in true 16:9; every other one has black bars baked in. */
export const stills = (video: string) => ['maxresdefault', 'mqdefault'].map((size) => `https://i.ytimg.com/vi/${video}/${size}.jpg`);
/** Publishing used to write a stock photo when a creator chose nothing. */
const STOCK = /^https:\/\/images\.unsplash\.com\/photo-(1526374965328|1526379095098|1633356122544|1677442136019|1515879218367|1607799279861|1517694712202)-/;
/** And used to write these two sentences for everybody. */
const INVENTED = [/^Master core (concepts|principles) of /i, /^Complete \d+ targeted learning sessions$/i];

/** What the creator chose, then the first video, and the painted picture that stands in when neither is there. */
export function coverOf(row: Pick<CohortRow, 'id' | 'title' | 'coverImage' | 'categories' | 'tags' | 'primaryTopic'>, video: string | null): { pictures: string[]; painted: string } {
  const cover = row.coverImage?.trim() ?? '';
  const chosen = (/^https?:\/\//i.test(cover) || /^\/(?!\/)/.test(cover)) && !STOCK.test(cover) ? cover : null;
  const coverVideo = chosen?.includes('ytimg.com') ? YOUTUBE.exec(chosen)?.[1] : null;
  const painted = chosen?.startsWith('/images/creation/thumbs/') ? chosen : topicOf(row).covers[hash(row.id) % topicOf(row).covers.length];
  return { pictures: chosen === painted ? [] : [...(coverVideo ? stills(coverVideo) : chosen ? [chosen] : []), ...(video && video !== coverVideo ? stills(video) : [])], painted };
}

/** The page everybody sees, from the database row. Pieces themselves stay on the server. */
export function toCohortPage(row: CohortRow): CohortPage {
  const published = row.seasons.map((season) => ({ ...season, lessons: season.lessons.filter((lesson) => lesson.isPublished) }));
  // Lessons without pieces never reach the feed, so nobody could ever finish them.
  const playable = published.some((season) => season.lessons.some((lesson) => piecesOf(lesson).length > 0));
  const kept = published
    .map((season) => ({ ...season, lessons: playable ? season.lessons.filter((lesson) => piecesOf(lesson).length > 0) : season.lessons }))
    .filter((season) => season.lessons.length > 0);
  const lessons = kept.flatMap((season) => season.lessons);

  const seasons: PageSeason[] = kept.map((season, index) => {
    const titles = lessonTitles(season.lessons.map((lesson) => lesson.title));
    return {
      id: season.id, number: index + 1, title: cleanSeason(season.title ?? ''),
      lessons: season.lessons.map((lesson, place) => {
        const pieces = piecesOf(lesson);
        return { id: lesson.id, title: titles[place], minutes: lesson.duration ? Math.max(1, Math.round(lesson.duration / 60)) : null, first: pieces.length ? idOf(pieces[0]) : null };
      }),
    };
  });

  const videos = [...new Set(lessons.map(videoOf).filter((video): video is string => video !== null))];
  const about = row.description?.trim() || null;
  const subtitle = row.subtitle?.trim() || null;

  return {
    id: row.id,
    title: row.title,
    subtitle: subtitle ?? about,
    about: subtitle && about !== subtitle ? about : null,
    outcomes: row.learningOutcomes.filter((outcome) => !INVENTED.some((line) => line.test(outcome))),
    requirements: row.requirements,
    by: row.creator?.name ? { name: row.creator.name, username: row.creator.username } : null,
    ...coverOf(row, videos[0] ?? null),
    seasons,
    learners: row._count.members,
  };
}
