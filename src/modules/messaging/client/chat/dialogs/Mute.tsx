'use client';

import { useState } from 'react';
import type { ChatRow } from '../../../shared/chat';
import { chatStore } from '../store';
import { MUTES, muteUntil } from './choices';
import { Popup, Radios, useTask } from './parts';

export function Mute({ chat, onClose }: { chat: ChatRow; onClose: () => void }) {
  const task = useTask();
  const [hours, setHours] = useState<number | null>(null);
  return (
    <Popup title={`Mute ${chat.person?.name ?? chat.title}?`} small main="Mute" cancel="Cancel" task={task} onMain={async () => { await chatStore.mine(chat.id, { mutedUntil: muteUntil(hours) }); onClose(); }} onClose={onClose}>
      <Radios label="For how long" options={MUTES} value={hours} onChange={setHours} />
    </Popup>
  );
}
