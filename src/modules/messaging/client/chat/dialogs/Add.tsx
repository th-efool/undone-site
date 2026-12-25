'use client';

import { useEffect, useMemo, useState } from 'react';
import { CHAT_LIMITS, type ChatPerson, type ChatRow } from '../../../shared/chat';
import { chatStore, useChats } from '../store';
import { people } from '../words';
import { PeoplePicker, Popup, useTask } from './parts';

/** More people for a group. */
export function Add({ chat, onClose }: { chat: ChatRow; onClose: () => void }) {
  const task = useTask();
  const members = useChats((state) => state.details[chat.id]?.members);
  const [picked, setPicked] = useState<ChatPerson[]>([]);
  useEffect(() => { void chatStore.loadDetails(chat.id); }, [chat.id]);
  const inside = useMemo(() => new Set(members?.map(({ person }) => person.id)), [members]);
  return (
    <Popup
      title={`Add to ${chat.title}`} main={picked.length > 1 ? `Add ${picked.length} people` : picked.length ? `Add ${picked[0].name}` : 'Add'} ready={picked.length > 0} task={task} keep={picked.length > 0}
      note={`${people(chat.members)} in it`} onClose={onClose}
      onMain={async () => { await chatStore.group(chat.id, { action: 'add', people: picked.map(({ id }) => id) }); onClose(); }}
    >
      <PeoplePicker picked={picked} onChange={setPicked} skip={inside} max={CHAT_LIMITS.members - chat.members} />
    </Popup>
  );
}
