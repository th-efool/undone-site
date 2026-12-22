'use client';

import { createContext, useContext } from 'react';

import type { CohortProgress } from '@/src/modules/cohort/client/cohort/hooks/useCohortProgress';

interface CohortMobileState {
  isEnrolled: boolean;
  /** Undefined while loading, when not enrolled, and when saved progress is unavailable. */
  progress?: CohortProgress;
}

export const CohortMobileContext = createContext<CohortMobileState>({ isEnrolled: false });

export const useCohortMobile = () => useContext(CohortMobileContext);
