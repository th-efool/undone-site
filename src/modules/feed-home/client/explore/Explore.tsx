'use client';

import { useEffect } from 'react';
import { useExperience } from '@/src/client/hooks/useExperience';
import { useExplore } from './hooks/useExplore';
import { ExploreDesktop } from './ExploreDesktop';
import { ExploreMobile } from '@/src/client/mobile/screens/Explore/ExploreMobile';

export function Explore() {
  const experience = useExperience();
  const explore = useExplore();
  const { refresh } = explore;

  // The query starts from cached data and never fetches on its own; the repository throttles repeats.
  useEffect(() => {
    if (experience === 'mobile') void refresh();
  }, [experience, refresh]);

  if (experience === 'mobile') {
    return <ExploreMobile model={explore} />;
  }

  return <ExploreDesktop model={explore} />;
}
