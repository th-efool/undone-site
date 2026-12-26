'use client';

import { useRouter } from 'next/navigation';
import { pageOf } from '@/src/modules/social/shared/people-ui/api';
import { friendsOf, signInToWrite } from '../does';
import { chatStore } from '../store';
import { Popup, useTask } from './parts';

/** Somebody on the shared guest account wants to write to a person: how to, or their page instead. */
export function Account({ userId, text, onClose }: { userId: string; text?: string; onClose: () => void }) {
  const router = useRouter();
  const task = useTask();
  const person = friendsOf(chatStore.get()).find(({ id }) => id === userId);
  return (
    <Popup
      title={person ? `Write to ${person.name}?` : 'Write to them?'} small main="Sign in" focusMain task={task} onMain={() => signInToWrite(userId, text)}
      cancel={person ? 'See their page' : 'Not now'} onCancel={person && (() => { onClose(); router.push(pageOf(person)); })} onClose={onClose}
    >
      <p>You’re on the guest account everybody shares, so you can’t send messages. Sign in or make your own account, and we’ll bring you back to this chat.</p>
    </Popup>
  );
}
