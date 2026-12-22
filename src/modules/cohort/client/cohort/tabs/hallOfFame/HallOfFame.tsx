'use client';

import { useExperience } from '@/src/client/hooks/useExperience';
import { HallOfFameMobile } from '@/src/client/mobile/screens/Cohort/HallOfFameMobile';

import { HallOfFamePage } from './components/HallOfFamePage/HallOfFamePage';
import type { Cohort } from '../../models';

interface HallOfFameProps {
  cohortId: string;
  cohort: Cohort;
}

export function HallOfFame({ cohortId, cohort }: HallOfFameProps) {
  const experience = useExperience();
  if (experience === 'mobile') return <HallOfFameMobile cohort={cohort} />;

  return <HallOfFamePage hall={cohort.hallOfFame} />;
}
