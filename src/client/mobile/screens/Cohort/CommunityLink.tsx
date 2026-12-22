import Link from 'next/link';
import { MessageCircle } from 'lucide-react';

import styles from './sections.module.css';

export function CommunityLink({ cohortId, children }: { cohortId: string; children: React.ReactNode }) {
  return (
    <Link href={`/message?community=${cohortId}`} className={styles.secondary}>
      <MessageCircle size={18} strokeWidth={1.75} aria-hidden="true" />
      {children}
    </Link>
  );
}
