'use client';

import { useState } from 'react';
import Link from 'next/link';
import { MessageCircle, UserCheck, UserMinus, UsersRound, UserX } from 'lucide-react';
import { cheer, squash } from '@/src/client/feel/bursts';
import { PaperMenu } from '@/src/client/components/ui/PaperMenu';
import { writeTo } from './api';
import { useTie } from './useTie';
import type { TieState } from './ties';
import styles from './Button.module.css';

const LOOKS = {
  none: { label: 'Follow', kind: 'blue' },
  asked: { label: 'Requested', kind: 'soft' },
  follower: { label: 'Follow back', kind: 'yellow' },
  following: { label: 'Following', kind: 'soft', icon: UserCheck },
  friends: { label: 'Friends', kind: 'soft', icon: UsersRound },
  blocked: { label: 'Unblock', kind: 'soft' },
} as const;

/**
 * The one button for how I stand to somebody. It changes at once and goes back when the server says no.
 * `message`: friends get "Message" instead, for lists where there is room for one button.
 */
export function FollowButton({ person, state, open, size, message, onChange }: {
  person: { id: string; name: string }; state: TieState; open?: boolean; size?: 'small'; message?: boolean; onChange?: (next: TieState) => void;
}) {
  const { now, act } = useTie(person, state, { open, onChange });
  const [menu, setMenu] = useState<HTMLElement | null>(null);
  if (now.tie === 'me') return null;
  if (now.tie === 'friends' && message) return <Link className={styles.button} data-size={size} href={writeTo(person.id)}>Message</Link>;
  const { label, kind, ...look } = LOOKS[now.tie];
  const Icon = 'icon' in look && !size ? look.icon : null;
  const tied = now.tie === 'following' || now.tie === 'friends';
  return (
    <>
      <button
        type="button" className={styles.button} data-kind={kind} data-size={size} aria-haspopup={tied ? 'menu' : undefined} aria-expanded={tied ? !!menu : undefined}
        aria-label={now.tie === 'asked' ? `Requested. Take back your request to ${person.name}` : `${label}: ${person.name}`}
        onClick={(event) => {
          if (tied) { setMenu(event.currentTarget); return; }
          // Friends from now on: that is worth more than a new word on a button.
          if (now.tie === 'follower') cheer(event.currentTarget); else if (now.tie === 'none') squash(event.currentTarget);
          void act(now.tie === 'asked' ? 'unfollow' : now.tie === 'blocked' ? 'unblock' : 'follow');
        }}
      >
        {Icon && <Icon aria-hidden="true" />}{label}
      </button>
      {menu && (
        <PaperMenu
          at={menu} label={person.name} onClose={() => setMenu(null)}
          items={[{ label: 'Stop following', icon: UserMinus, onPick: () => void act('unfollow') }, now.followsMe && { label: 'Remove friend', icon: UserX, onPick: () => void act('remove-follower') }]}
        />
      )}
    </>
  );
}

/** "Message", for whoever I can write to. */
export const MessageButton = ({ id, size }: { id: string; size?: 'small' }) => (
  <Link className={styles.button} data-size={size} href={writeTo(id)}>{!size && <MessageCircle aria-hidden="true" />}Message</Link>
);
