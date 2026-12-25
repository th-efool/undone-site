'use client';

import Link from 'next/link';
import { MessageCircle, Play } from 'lucide-react';
import { getAvatar } from '@/src/client/mock/avatars';
import { PaperSheet, paper } from '@/src/client/components/ui/PaperSheet/PaperSheet';
import type { Joined } from '@/src/modules/cohort/shared/invite';
import { cohortChatPath } from '@/src/modules/messaging/shared/chat';
import styles from './JoinCohortButton.module.css';

const listOf = (names: string[]) => (names.length < 3 ? names.join(' and ') : `${names.slice(0, 2).join(', ')} and ${names.length - 2} more`);

/** The minute after joining: who is already in there, and the two doors that just opened. */
export function JoinedDialog({ cohortId, joined, onClose }: { cohortId: string; joined: Joined; onClose: () => void }) {
  const { friends, others, chatEnabled } = joined;
  return (
    <PaperSheet title="You’re in" onClose={onClose}>
      {friends.length > 0 && (
        <span className={styles.faces} aria-hidden="true">
          {friends.slice(0, 5).map((friend) => (
            // eslint-disable-next-line @next/next/no-img-element -- photo hosts are whatever people signed in with
            <img key={friend.id} src={friend.image || getAvatar(friend.id)} alt="" referrerPolicy="no-referrer" />
          ))}
        </span>
      )}
      <p className={paper.lead}>
        {friends.length > 0
          ? `${listOf(friends.map(({ name }) => name))} ${friends.length === 1 ? 'is' : 'are'} in here too.`
          : others > 1 ? `${others.toLocaleString('en')} people are learning this with you.` : others === 1 ? 'One other person is learning this with you.' : 'You’re the first one here. The best seat is yours.'}
      </p>
      <Link className={paper.main} href={`/play?cohort=${encodeURIComponent(cohortId)}`}><Play aria-hidden="true" fill="currentColor" />Start the first piece</Link>
      {chatEnabled && <Link className={paper.plain} href={cohortChatPath(cohortId)}><MessageCircle aria-hidden="true" />Say hi in the group chat</Link>}
    </PaperSheet>
  );
}
