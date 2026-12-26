'use client';

import { useSession } from 'next-auth/react';
import { useQuery } from '@tanstack/react-query';
import { apiUrl } from '@/src/shared/api/apiUrl';
import type { CohortViewer } from '@/src/modules/cohort/shared/page';

/** Who is looking. Asked again on every visit, because people come here straight from the player. */
export function useCohortViewer(cohortId: string) {
  const { data: session, status } = useSession();
  const isLoggedIn = status === 'authenticated' && !!session?.user;
  const { data, isPending, isError } = useQuery({
    queryKey: ['cohort-viewer', cohortId, session?.user?.id],
    queryFn: async (): Promise<CohortViewer> => {
      const response = await fetch(apiUrl(`/api/cohort/${encodeURIComponent(cohortId)}/viewer`), { credentials: 'include' });
      if (!response.ok) throw new Error('The cohort did not answer');
      return response.json();
    },
    enabled: isLoggedIn, staleTime: 0, refetchOnMount: 'always', refetchOnWindowFocus: false, retry: 1,
  });
  return { isLoggedIn, viewer: data, isLoading: status === 'loading' || (isLoggedIn && isPending), isError };
}
