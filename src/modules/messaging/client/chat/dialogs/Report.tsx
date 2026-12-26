'use client';

import { useState } from 'react';
import { REPORT_REASONS, type ReportReason } from '@/src/modules/social/shared/people';
import { peopleApi } from '@/src/modules/social/shared/people-ui/api';
import type { ChatMessage, ChatRow } from '../../../shared/chat';
import { useSay } from '../does';
import { chatStore } from '../store';
import { Lines, Popup, Radios, Tick, useTask } from './parts';

const REASONS = (Object.keys(REPORT_REASONS) as ReportReason[]).map((value) => ({ value, label: REPORT_REASONS[value] }));

/** Keeps a report about a message, or about somebody. They never hear of it. */
export function Report({ chat, message, onClose }: { chat: ChatRow; message?: ChatMessage; onClose: () => void }) {
  const task = useTask();
  const say = useSay();
  const person = message?.author ?? chat.person!;
  const [reason, setReason] = useState<ReportReason>('spam');
  const [details, setDetails] = useState('');
  const [block, setBlock] = useState(false);
  const send = async () => {
    const more = details.trim();
    if (message) {
      await chatStore.act({ action: 'report', messageId: message.id, reason: more ? `${REPORT_REASONS[reason]}: ${more}` : REPORT_REASONS[reason] });
      if (block) await peopleApi.act({ action: 'block', userId: person.id });
    } else await peopleApi.act({ action: 'report', userId: person.id, reason, details: more || undefined, block });
    if (block) await chatStore.load();
    onClose();
    say(block ? `Your report is saved, and ${person.name} is blocked.` : 'Your report is saved.');
  };
  return (
    <Popup title={message ? 'What’s wrong with it?' : `What did ${person.name} do?`} main="Send report" cancel="Cancel" task={task} keep={!!details} onMain={send} onClose={onClose}>
      <Radios label="Reason" options={REASONS} value={reason} onChange={setReason} />
      <Lines aria-label="Anything else" placeholder="Anything else? (optional)" value={details} maxLength={400} onChange={(event) => setDetails(event.target.value)} />
      <Tick label={`Also block ${person.name}`} on={block} onChange={setBlock} />
    </Popup>
  );
}
