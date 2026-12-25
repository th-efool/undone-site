'use client';

import { useState } from 'react';
import type { ChatMessage, ChatRow } from '../../../shared/chat';
import { mayTakeBack } from '../menus/items';
import { chatStore, useChats } from '../store';
import { useChatUi } from '../ui';
import { Popup, Tick, useTask } from './parts';

/** Says exactly who loses what. Messages I may not take back go away for me only. */
export function Delete({ chat, messages, onClose }: { chat: ChatRow; messages: ChatMessage[]; onClose: () => void }) {
  const ui = useChatUi();
  const task = useTask();
  const details = useChats((state) => state.details[chat.id]);
  const back = messages.filter((message) => mayTakeBack(message, chat, details));
  const [also, setAlso] = useState(() => messages.every(({ mine }) => mine));
  const one = messages.length === 1;
  const other = chat.person?.name ?? 'everybody';
  const rest = messages.length - back.length;
  const does = async () => {
    const ids = (list: ChatMessage[]) => list.map(({ id }) => id);
    if (also) await chatStore.act({ action: 'delete', messageIds: ids(back), everyone: true });
    const mine = also ? messages.filter((message) => !back.includes(message)) : messages;
    if (mine.length) await chatStore.act({ action: 'delete', messageIds: ids(mine), everyone: false });
    ui.pick(null);
    onClose();
  };
  return (
    <Popup title={one ? 'Delete this message?' : `Delete ${messages.length} messages?`} small main="Delete" danger cancel={one ? 'Keep it' : 'Keep them'} focusMain task={task} onMain={does} onClose={onClose}>
      <p>
        {one ? 'It goes away for you.' : 'They go away for you.'}
        {back.length > 0 ? ` You can take ${one ? 'it' : rest ? `${back.length} of them` : 'them'} back from ${other} too.` : chat.kind === 'SAVED' ? ' There is no other copy.' : ` ${chat.person ? `${other} keeps` : 'The others keep'} ${one ? 'it' : 'them'}.`}
      </p>
      {back.length > 0 && <Tick label={`Also delete ${one ? 'it' : rest ? `those ${back.length}` : 'them'} for ${other}`} on={also} onChange={setAlso} />}
    </Popup>
  );
}
