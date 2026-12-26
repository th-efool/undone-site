'use client';

import type { ChatRow, GroupMember } from '../../../shared/chat';
import { peopleApi } from '@/src/modules/social/shared/people-ui/api';
import { leaveSoftly, useSay } from '../does';
import { chatStore, useChats } from '../store';
import { Popup, useTask } from './parts';

/** Questions with one answer that changes something. */
interface Question { title: string; text: string; main: string; danger?: boolean; does: () => unknown }
function Sure({ title, text, main, danger, does, onClose }: Question & { onClose: () => void }) {
  const task = useTask();
  return <Popup title={title} small main={main} danger={danger} cancel="Cancel" focusMain task={task} onMain={async () => { await does(); onClose(); }} onClose={onClose}><p>{text}</p></Popup>;
}

export function Empty({ chat, onClose }: { chat: ChatRow; onClose: () => void }) {
  const others = chat.kind === 'SAVED' ? 'There is no other copy.' : chat.person ? `${chat.person.name} keeps theirs.` : 'The others keep theirs.';
  return <Sure title="Empty this chat?" text={`Everything said here goes away for you. ${others}`} main="Empty it" danger does={() => chatStore.mine(chat.id, { clear: true })} onClose={onClose} />;
}

/** Out of a group, or a chat with somebody off my list. */
export function Leave({ chat, onClose }: { chat: ChatRow; onClose: () => void }) {
  const say = useSay();
  const members = useChats((state) => state.details[chat.id]?.members);
  if (chat.person) return (
    <Sure
      title={`Delete the chat with ${chat.person.name}?`} text={`It leaves your list and everything in it goes away for you. ${chat.person.name} keeps theirs.`} main="Delete" danger
      does={async () => { await chatStore.mine(chat.id, { clear: true, archived: true }); chatStore.leaveBehind(chat.id); }} onClose={onClose}
    />
  );
  const owner = members?.find(({ role }) => role === 'OWNER')?.person.id === chatStore.get().me?.id;
  const next = owner && (members?.find(({ role }) => role === 'ADMIN') ?? members?.find(({ role }) => role === 'MEMBER'));
  return (
    <Sure
      title={`Leave ${chat.title}?`} main="Leave" danger does={() => leaveSoftly(chat, say)} onClose={onClose}
      text={next ? `${next.person.name} runs it from then on. What you wrote stays.` : owner ? 'You’re the last one in it, so it ends here.' : 'You won’t hear from it any more. What you wrote stays.'}
    />
  );
}

export const DeleteGroup = ({ chat, onClose }: { chat: ChatRow; onClose: () => void }) => (
  <Sure title={`Delete ${chat.title}?`} text="It goes away for everybody in it, with everything you all said. Nobody can get it back." main="Delete for everybody" danger does={() => chatStore.group(chat.id, { action: 'delete' })} onClose={onClose} />
);

export function Block({ chat, onClose }: { chat: ChatRow; onClose: () => void }) {
  const say = useSay();
  const { id, name } = chat.person!;
  const act = async (action: 'block' | 'unblock') => { await peopleApi.act({ action, userId: id }); await chatStore.load(); };
  return (
    <Sure
      title={`Block ${name}?`} text={`${name} can’t write to you, find you or open your page. In groups you share you still see each other. We won’t say anything about it. You can change your mind.`} main="Block"
      does={async () => { await act('block'); say(`${name} is blocked.`, { label: 'Undo', onPick: () => void act('unblock') }); }} onClose={onClose}
    />
  );
}

export function Owner({ chat, member: { person }, onClose }: { chat: ChatRow; member: GroupMember; onClose: () => void }) {
  const say = useSay();
  return (
    <Sure
      title={`Hand it to ${person.name}?`} text={`When ${person.name} says yes, they run ${chat.title}, and only they can give it back. You stay an admin.`} main={`Ask ${person.name}`}
      does={async () => { await chatStore.group(chat.id, { action: 'owner', userId: person.id }); say(`We asked ${person.name}. Until they say yes, you run it.`, undefined, 'info'); }} onClose={onClose}
    />
  );
}
export const Remove = ({ chat, member: { person }, onClose }: { chat: ChatRow; member: GroupMember; onClose: () => void }) => (
  <Sure title={`Remove ${person.name}?`} text={chat.kind === 'COHORT' ? `${person.name} is out of ${chat.title} and its chat, and can’t join again. What they wrote stays.` : `${person.name} can’t read or write in ${chat.title} any more. What they wrote stays.`} main="Remove" does={() => chatStore.group(chat.id, { action: 'remove', userId: person.id })} onClose={onClose} />
);
