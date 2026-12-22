'use client';

import { useExperience } from '@/src/client/hooks/useExperience';
import { EventsMobile } from '@/src/client/mobile/screens/Cohort/EventsMobile';

import { EventsPage } from './components/EventsPage/EventsPage';
import type { Cohort } from '../../models';

interface EventsProps {
  cohortId: string;
  cohort: Cohort;
}

export function Events({ cohortId, cohort }: EventsProps) {
  const experience = useExperience();
  if (experience === 'mobile') return <EventsMobile cohort={cohort} />;

  const { events } = cohort;
  return <EventsPage events={events} />;
}
