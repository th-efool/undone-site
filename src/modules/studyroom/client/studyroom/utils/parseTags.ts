import { STUDY_ROOM_LIMITS } from '@/src/modules/studyroom/shared/studyroom/contracts';

export function parseTags(input: string): string[] {
  return input
    .split(',')
    .map((tag) => tag.trim().replace(/^#/, ''))
    .filter(Boolean)
    .slice(0, STUDY_ROOM_LIMITS.TAGS_MAX_COUNT);
}
