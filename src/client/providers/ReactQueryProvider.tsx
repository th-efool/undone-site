'use client';

import React, { useEffect, useRef } from 'react';
import { useSession } from 'next-auth/react';
import { SiteFailureBridge } from '@/src/client/feedback/SiteFailureBridge';
import { QueryClientProvider } from '@tanstack/react-query';
import { getQueryClient } from '@/src/client/react-query/query-client';
import {
  attachQueryCachePersistence,
  clearPersistedQueryCache,
  restoreQueryCache,
} from '@/src/client/react-query/idbPersister';

function useSafeSession() {
  try {
    return useSession();
  } catch {
    return { data: null, status: 'unauthenticated' as const };
  }
}

export function ReactQueryProvider({ children }: { children: React.ReactNode }) {
  const queryClient = getQueryClient();
  const { data: session } = useSafeSession();
  const scopeKey = session?.user?.id ? `user:${session.user.id}` : 'anon';
  const prevScopeRef = useRef<string | null>(null);

  useEffect(() => {
    if (process.env.NODE_ENV === 'test') return;

    if (prevScopeRef.current && prevScopeRef.current !== scopeKey) {
      queryClient.clear();
      if (prevScopeRef.current.startsWith('user:')) {
        void clearPersistedQueryCache(prevScopeRef.current);
      }
    }
    prevScopeRef.current = scopeKey;

    void restoreQueryCache(queryClient, scopeKey);
    return attachQueryCachePersistence(queryClient, scopeKey);
  }, [queryClient, scopeKey]);

  return (
    <QueryClientProvider client={queryClient}>
      <SiteFailureBridge />
      {children}
    </QueryClientProvider>
  );
}
