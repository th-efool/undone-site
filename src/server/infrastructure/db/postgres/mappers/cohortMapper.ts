import type { Cohort as DbCohort, Season, Lesson } from '@/generated/prisma';
import { SeasonStatus, LessonStatus, LessonType, type Cohort as UiCohort } from '@/src/modules/cohort/client/cohort/models';
import { getTopicCoverImage } from '@/src/modules/cohort-builder/shared/cohort-builder/delivery';
import { extractVideoId } from '@/src/server/imports/youtube/youtube-url';

function formatTime(seconds: number): string {
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return `${m}:${s.toString().padStart(2, '0')}`;
}

export function mapDbCohortToUiCohort(dbCohort: any): UiCohort {
  const totalQuests = (dbCohort.seasons || []).reduce((acc: number, s: any) => acc + (s.lessons?.length || 0), 0);
  const categories = (dbCohort.categories || []).map((cat: string, idx: number) => ({
    id: `cat-${idx}`,
    label: cat,
  }));

  const learningObjectives = (dbCohort.learningOutcomes || []).length > 0
    ? dbCohort.learningOutcomes.map((text: string, idx: number) => ({ id: `obj-${idx}`, text }))
    : [
        { id: 'obj-default-1', text: 'Master core concepts through structured seasons' },
        { id: 'obj-default-2', text: 'Complete hands-on quest lessons and projects' },
      ];

  const journeySummary = (dbCohort.requirements || []).length > 0
    ? dbCohort.requirements.map((req: string, idx: number) => ({
        id: `req-${idx}`,
        icon: 'target' as const,
        label: `Requirement ${idx + 1}`,
        value: req,
      }))
    : [
        { id: 'js-1', icon: 'compass' as const, label: 'Who can join', value: dbCohort.visibility === 'PRIVATE' ? 'Private' : dbCohort.visibility === 'INVITE_ONLY' ? 'Invite only' : 'Open to all learners' },
        { id: 'js-2', icon: 'clock' as const, label: 'Commitment', value: dbCohort.estimatedCompletionTime || 'Self-paced' },
      ];

  const expeditionStats = [
    { id: 'es-1', icon: 'lesson' as const, label: 'Total Quests', value: `${totalQuests}` },
    { id: 'es-2', icon: 'book' as const, label: 'Seasons', value: `${dbCohort.seasons?.length || 0}` },
    { id: 'es-3', icon: 'clock' as const, label: 'Pacing', value: dbCohort.estimatedCompletionTime || 'Self-paced' },
    { id: 'es-4', icon: 'brain' as const, label: 'Language', value: dbCohort.language || 'English' },
  ];

  let firstVideoThumbnail: string | undefined;
  for (const s of (dbCohort.seasons || [])) {
    for (const l of (s.lessons || [])) {
      if (l.thumbnailUrl) {
        firstVideoThumbnail = l.thumbnailUrl;
        break;
      }
      if (l.videoId) {
        firstVideoThumbnail = `https://i.ytimg.com/vi/${l.videoId}/hqdefault.jpg`;
        break;
      }
    }
    if (firstVideoThumbnail) break;
  }

  const primaryTopic = dbCohort.primaryTopic || dbCohort.title || 'General Knowledge';
  const coverImage = dbCohort.coverImage || firstVideoThumbnail || getTopicCoverImage(primaryTopic);

  const totalDurationSecs = (dbCohort.seasons || [])
    .flatMap((s: any) => s.lessons || [])
    .reduce((acc: number, l: any) => acc + (l.duration || 300), 0);
  const estimatedDays = 14;
  const dailyMins = Math.max(10, Math.ceil((totalDurationSecs / 60) / estimatedDays));
  const dailyGoal = dbCohort.estimatedCompletionTime?.includes('day')
    ? dbCohort.estimatedCompletionTime
    : `${dailyMins} mins/day`;

  const explorerCount =
    typeof dbCohort._count?.members === 'number'
      ? dbCohort._count.members
      : Array.isArray(dbCohort.members)
        ? dbCohort.members.length
        : typeof dbCohort.memberCount === 'number'
          ? dbCohort.memberCount
          : 0;

  const rating =
    typeof dbCohort.rating === 'number'
      ? dbCohort.rating
      : explorerCount > 0
        ? 4.9
        : null;

  return {
    id: dbCohort.id,
    title: dbCohort.title || 'Untitled Cohort',
    subtitle: dbCohort.subtitle || '',
    description: dbCohort.description || '',
    coverImage,
    difficulty: dbCohort.difficulty || 'BEGINNER',
    categories,
    creator: {
      id: dbCohort.creator?.id || 'creator-unknown',
      name: dbCohort.creator?.name || 'Undone Guide',
      avatarUrl: dbCohort.creator?.image || '/mock/avatars/a.webp',
      role: dbCohort.creator?.role || 'Creator',
      bio: dbCohort.creator?.bio || 'Cohort Creator & Community Guide',
      ctaLabel: 'View Profile',
    },
    stats: { rating, explorerCount, completionRate: dbCohort.completionRate ?? 0 },
    progress: {
      journeyProgress: 0,
      completedQuests: 0,
      totalQuests,
      dailyGoal,
      joinedDate: 'Joined recently',
    },
    overview: {
      description: dbCohort.description || 'Welcome to this cohort journey.',
      pillars: [
        { id: 'p1', icon: 'compass' as const, title: 'Structured Progression', description: 'Step-by-step quest structure designed for mastery.' },
        { id: 'p2', icon: 'brain' as const, title: 'Interactive Learning', description: 'Real-world lessons and verified source material.' },
        { id: 'p3', icon: 'target' as const, title: 'Community Driven', description: 'Collaborate and learn alongside fellow explorers.' },
      ],
      learningObjectives,
      journeySummary,
      expeditionStats,
      expeditionProgress: [],
      activeExplorers: [],
      activeExplorerOverflow: '',
    },
    questline: {
      title: `${dbCohort.title || 'Cohort'} Questline`,
      description: dbCohort.subtitle || 'Explore all seasons and quests in this cohort.',
      filters: [],
      skipSeasonLabel: 'Skip Season',
      seasons: (dbCohort.seasons || []).map((s: any, sIdx: number) => {
        const isZeroIndexed = (s.lessons || []).some((l: any) => l.order === 0);
        return {
          id: s.id,
          title: s.title || `Season ${sIdx + 1}`,
          badge: `Season ${s.order || sIdx + 1}`,
          status: sIdx === 0 ? SeasonStatus.InProgress : SeasonStatus.Locked,
          progress: 0,
          estimatedDuration: '',
          questCount: s.lessons?.length || 0,
          summaryLabel: `${s.lessons?.length || 0} Lessons`,
          lessons: (s.lessons || []).map((l: any, lIdx: number) => {
            let chunks = Array.isArray(l.chunks) && l.chunks.length > 0 ? l.chunks : [];
            
            if (chunks.length === 0) {
              const durationSecs = l.duration || 0;
              const chunkInterval = 300; // 5 mins
              if (durationSecs > 0) {
                for (let i = 0; i < durationSecs; i += chunkInterval) {
                  const start = i;
                  const end = Math.min(i + chunkInterval, durationSecs);
                  const partDurationSecs = end - start;
                  chunks.push({
                    id: `chunk-${l.id}-${i}`,
                    title: `Part ${chunks.length + 1}`,
                    duration: `${Math.ceil(partDurationSecs / 60)}m`,
                    order: chunks.length + 1,
                    startSeconds: start,
                    endSeconds: end,
                    timeRangeLabel: `${formatTime(start)} - ${formatTime(end)}`,
                    isCompleted: false,
                    completionDate: null,
                  });
                }
              }
            } else {
               // Map DB chunks to UI chunks
               chunks = chunks.map((c: any) => ({
                  ...c,
                  startSeconds: c.startSeconds || 0,
                  endSeconds: c.endSeconds || 0,
                  timeRangeLabel: c.timeRangeLabel || (c.startSeconds !== undefined && c.endSeconds !== undefined && c.endSeconds > 0 ? `${formatTime(c.startSeconds)} – ${formatTime(c.endSeconds)}` : ''),
                  isCompleted: false,
                  completionDate: null,
               }));
            }

            const videoId = l.videoId || extractVideoId(l.videoUrl || (l as any).sourceUrl || '') || undefined;
            const isVideo = (l as any).lessonType === 'VIDEO' || Boolean(videoId) || Boolean(l.videoUrl);
            const videoUrl = l.videoUrl || (videoId ? `https://www.youtube.com/watch?v=${videoId}` : undefined);
            const defaultThumbnail = videoId ? `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg` : getTopicCoverImage(primaryTopic);
            const thumbnail = l.thumbnailUrl || defaultThumbnail;
            const sourceUrl = (l as any).sourceUrl || videoUrl || undefined;

            // Attach timestampUrl to chunks
            chunks = chunks.map((c: any) => ({
              ...c,
              timestampUrl: c.timestampUrl || (videoId ? `https://www.youtube.com/watch?v=${videoId}&t=${c.startSeconds || 0}s` : sourceUrl),
            }));

            const rawTitle = l.title || `Lesson ${lIdx + 1}`;
            const title = rawTitle.replace(/^Source study \d+:\s*/i, '').trim();

            return {
              id: l.id,
              title,
              type: isVideo ? LessonType.Video : LessonType.Reading,
              duration: l.duration ? `${Math.ceil(l.duration / 60)}m` : '0m',
              status: sIdx === 0 && lIdx === 0 ? LessonStatus.InStream : LessonStatus.Ready,
              totalChunks: chunks.length || 1,
              completedChunks: 0,
              thumbnail,
              videoId: isVideo ? videoId : undefined,
              videoUrl: isVideo ? videoUrl : undefined,
              sourceUrl,
              chunks,
              order: typeof l.order === 'number' ? (isZeroIndexed ? l.order + 1 : (l.order || 1)) : (lIdx + 1),
            };
          }),
        };
      }),
      feedTitle: 'Cohort Assignments',
      feedDescription: 'Complete these assignments to gain XP and unlock the next seasons.',
      feedSeasonLabel: 'Current Season',
      feedViewAllLabel: 'View All Assignments',
      assignmentFeed: [],
      lockedFutureNotice: { icon: 'book', title: 'More Quests Ahead', description: 'Complete the current season to unlock.' },
    },
    events: {
      title: 'Cohort Events',
      description: 'Join live sessions, AMAs, and study groups.',
      filters: [{ id: 'all', label: 'All Events', active: true }],
      upcomingEvents: [],
      weeklySchedule: [],
      calendarSync: [],
      suggestEvent: { title: 'Host an Event', description: 'Want to host a study group?', buttonLabel: 'Suggest Event', illustration: '' },
    },
    archives: {
      title: 'Knowledge Archives',
      description: 'Explore shared resources, notes, and community knowledge.',
      categories: [{ id: 'all', label: 'All Resources', active: true }],
      sortControls: [{ id: 'recent', label: 'Recently Added' }],
      items: [],
      contributors: [],
      trending: [],
      shareKnowledge: { title: 'Share Knowledge', description: 'Got a helpful resource?', buttonLabel: 'Contribute', illustration: '' },
    },
    hallOfFame: {
      title: 'Hall of Fame',
      subtitle: 'Celebrating the top explorers in this cohort.',
      filters: [{ id: 'all', label: 'All Categories', active: true }],
      timeRanges: [{ id: 'all-time', label: 'All Time', active: true }],
      categories: Array.isArray(dbCohort.hallOfFame?.categories) ? dbCohort.hallOfFame.categories : [],
      legends: Array.isArray(dbCohort.hallOfFame?.legends) ? dbCohort.hallOfFame.legends : [],
      userHighlights: Array.isArray(dbCohort.hallOfFame?.userHighlights) ? dbCohort.hallOfFame.userHighlights : [],
      recentAchievements: Array.isArray(dbCohort.hallOfFame?.recentAchievements) ? dbCohort.hallOfFame.recentAchievements : [],
    },
  };
}
