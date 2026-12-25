import Link from 'next/link';
import { MessageCircle } from 'lucide-react';
import { cohortChatPath } from '@/src/modules/messaging/shared/chat';

import styles from './sections.module.css';

export function CommunityLink({ cohortId, children }: { cohortId: string; children: React.ReactNode }) {
  return (
    <Link href={cohortChatPath(cohortId)} className={styles.secondary}>
      <MessageCircle size={18} strokeWidth={1.75} aria-hidden="true" />
      {children}
    </Link>
  );
}
