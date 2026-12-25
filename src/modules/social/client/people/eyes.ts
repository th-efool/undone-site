import type { SeenAs } from '@/src/modules/social/shared/people';

/** Through whose eyes I can look at my own page. */
export const EYES: Record<SeenAs, { button: string; says: string }> = {
  everyone: { button: 'Everyone', says: 'This is what a stranger sees' },
  followers: { button: 'A follower', says: 'This is what a follower sees' },
  friends: { button: 'A friend', says: 'This is what a friend sees' },
};
