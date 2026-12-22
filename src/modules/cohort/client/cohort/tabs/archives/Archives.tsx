'use client';

import { useExperience } from '@/src/client/hooks/useExperience';
import { ArchivesMobile } from '@/src/client/mobile/screens/Cohort/ArchivesMobile';

import { ArchivesPage } from './components/ArchivesPage/ArchivesPage';
import type { Cohort } from '../../models';

interface ArchivesProps {
  cohortId: string;
  cohort: Cohort;
}

export function Archives({ cohortId, cohort }: ArchivesProps) {
  const experience = useExperience();
  const archives = cohort?.archives;
  if (!archives) return null;
  if (experience === 'mobile') return <ArchivesMobile cohort={cohort} />;
  return <ArchivesPage archives={archives} />;
}
