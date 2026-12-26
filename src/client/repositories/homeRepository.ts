import type { ActiveCohort, PausedCohort, HomeModel } from '@/src/modules/feed-home/client/home/models';
import { homeStorageAdapter } from './homeStorageAdapter';

export const homeRepository = {
  getHome(options?: { loadStored?: boolean; userId?: string | null }): HomeModel {
    let activeList: ActiveCohort[] = [];
    let continueLaterList: PausedCohort[] = [];

    // Hydrate from local storage choices if explicitly requested (client post-mount)
    const stored = options?.loadStored ? homeStorageAdapter.getStoredChoices(options?.userId) : null;
    if (stored) {
      if (Array.isArray(stored.activeCohorts)) {
        activeList = stored.activeCohorts.map((item, index) => ({ ...(item as ActiveCohort), rank: index + 1 }));
      }

      if (Array.isArray(stored.continueLater)) {
        continueLaterList = stored.continueLater as PausedCohort[];
      }
    }

    return {
      hero: {
        title: 'Welcome back!',
        subtitle: 'Ready to continue your quests?',
        actionLabel: 'Explore Quests',
      },
      sections: {
        activeCohorts: { title: 'Subscribed Cohorts' },
        continueLater: { title: 'Continue Later' },
        recentlyCompleted: { title: 'Recently Completed' },
      },
      searchPlaceholder: 'Search cohorts...',
      pauseOptions: [],
      summaries: [
        {
          id: 'active-cohorts',
          title: 'Active Cohorts',
          value: String(activeList.length),
          helperText: '+0 this week',
          helperTone: 'brand',
          icon: 'TrendingUp',
          iconTone: 'brand',
        },
        {
          id: 'study-hours',
          title: 'Hours Learning',
          value: '0',
          helperText: '+0 hours this week',
          helperTone: 'brand',
          icon: 'Clock',
          iconTone: 'brand',
        },
        {
          id: 'knowledge-points',
          title: 'Knowledge Points',
          value: '0',
          helperText: '+0 this week',
          helperTone: 'brand',
          icon: 'Star',
          iconTone: 'brand',
        },
      ],
      activeCohorts: activeList.slice(0, 10),
      continueLater: continueLaterList,
      recentlyCompleted: [],
    };
  },
};
