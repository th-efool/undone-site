'use client';

import { useEffect, useMemo, useState } from 'react';
import { CHAT_LIMITS, type ChatPerson, type ChatRow } from '../../../shared/chat';
import { chatStore, useChats } from '../store';
import { names, useSay } from '../does';
import { people } from '../words';
import { PeoplePicker, Popup, useTask } from './parts';

/** More people for a group. */
export function Add({ chat, people: start = [], onClose }: { chat: ChatRow; people?: ChatPerson[]; onClose: () => void }) {
  const task = useTask();
  const say = useSay();
  const members = useChats((state) => state.details[chat.id]?.members);
  const [picked, setPicked] = useState<ChatPerson[]>(start);
  useEffect(() => { void chatStore.loadDetails(chat.id); }, [chat.id]);
  const inside = useMemo(() => new Set(members?.map(({ person }) => person.id)), [members]);
  return (
    <Popup
      title={`Invite to ${chat.title}`} main={picked.length > 1 ? `Invite ${picked.length} people` : picked.length ? `Invite ${picked[0].name}` : 'Invite'} ready={picked.length > 0} task={task} keep={picked.length > 0}
      note={`${people(chat.members)} in it`} onClose={onClose}
      onMain={async () => {
        await chatStore.group(chat.id, { action: 'add', people: picked.map(({ id }) => id) });
        onClose();
        say(`${names(picked)} ${picked.length === 1 ? 'has' : 'have'} to say yes first. We asked.`, undefined, 'info');
      }}
    >
      <PeoplePicker picked={picked} onChange={setPicked} skip={inside} max={CHAT_LIMITS.members - chat.members} />
    </Popup>
  );
}
