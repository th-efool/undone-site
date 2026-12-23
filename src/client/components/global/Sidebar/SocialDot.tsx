'use client';

import { useQuery } from '@tanstack/react-query';
import { apiUrl } from '@/src/shared/api/apiUrl';
import styles from './SocialDot.module.css';

const FIVE_MINUTES = 300_000;

/** Something from a friend is waiting. Asked for when the page opens or comes back into view, never on a timer. */
export function SocialDot() {
  const { data } = useQuery({
    queryKey: ['social-pulse'], staleTime: FIVE_MINUTES, refetchOnWindowFocus: true, refetchOnMount: true,
    // A menu dot is not worth an error message.
    queryFn: async (): Promise<{ unread: number }> => {
      const response = await fetch(apiUrl('/api/social/pulse'), { credentials: 'include' }).catch(() => null);
      return response?.ok ? response.json() : { unread: 0 };
    },
  });
  return data?.unread ? <span className={styles.dot} role="status" aria-label={`${data.unread} new from friends`} /> : null;
}
