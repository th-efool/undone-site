'use client';

import { useEffect, useState } from 'react';
import { Copy, Share2 } from 'lucide-react';
import { paper } from '@/src/client/components/ui/PaperSheet/PaperSheet';
import { PaperToggle } from '@/src/client/components/ui/PaperToggle';
import type { ChatRow } from '../../../shared/chat';
import { copy, joinUrl, useSay } from '../does';
import { chatStore, useChats } from '../store';
import { LINK_HOURS, LINK_USES, linkFacts, linkOver } from './choices';
import { Choices, Label, Popup, useTask } from './parts';
import parts from './parts.module.css';
import styles from './popups.module.css';

/** The group's own link: the one there is, or a new one. */
export function LinkSheet({ chat, onClose }: { chat: ChatRow; onClose: () => void }) {
  const say = useSay();
  const task = useTask();
  const details = useChats((state) => state.details[chat.id]);
  const [making, setMaking] = useState(false);
  const [hours, setHours] = useState<number | null>(168);
  const [maxUses, setMaxUses] = useState<number | null>(null);
  const [approval, setApproval] = useState(false);
  useEffect(() => { void chatStore.loadDetails(chat.id); }, [chat.id]);
  const title = `Link to ${chat.title}`;
  if (!details) return <Popup title={title} onClose={onClose}><p className={parts.nobody}>One moment…</p></Popup>;

  const link = details.link && !linkOver(details.link) ? details.link : null;
  if (link && !making) {
    const url = joinUrl(link.code);
    return (
      <Popup
        title={title} task={task} main="Copy link" focusMain onMain={() => copy(url, 'Link copied. Send it to somebody you like.', say)} onClose={onClose}
        cancel="End it" onCancel={() => void task.run(() => chatStore.group(chat.id, { action: 'end-link' }))}
      >
        <div className={styles.link}>
          <input data-bare-input readOnly value={url.replace(/^https?:\/\//, '')} aria-label="The link" onFocus={(event) => event.target.select()} />
          {'share' in navigator && <button type="button" aria-label="Share" title="Share" onClick={() => void navigator.share({ title: chat.title, url }).catch(() => undefined)}><Share2 aria-hidden="true" /></button>}
          <button type="button" aria-label="Copy" title="Copy" onClick={() => void copy(url, 'Link copied. Send it to somebody you like.', say)}><Copy aria-hidden="true" /></button>
        </div>
        <p className={paper.quiet}>{linkFacts(link)}</p>
        <button type="button" className={styles.again} onClick={() => setMaking(true)}>Make a new one</button>
      </Popup>
    );
  }
  return (
    <Popup
      title={title} main="Make the link" focusMain task={task} note={details.link && (link ? 'The old link stops working.' : 'The last one is over.')} onClose={onClose}
      cancel={making ? 'Back' : undefined} onCancel={() => setMaking(false)}
      onMain={async () => { await chatStore.group(chat.id, { action: 'link', hours, maxUses, approval }); setMaking(false); }}
    >
      <p className={paper.lead}>Whoever has it can come in.</p>
      <Label>How long it works</Label>
      <Choices label="How long it works" options={LINK_HOURS} value={hours} onChange={setHours} />
      <Label>How many can use it</Label>
      <Choices label="How many can use it" options={LINK_USES} value={maxUses} onChange={setMaxUses} />
      <PaperToggle label="Ask me first" line="They wait until an admin lets them in" on={approval} onChange={setApproval} />
    </Popup>
  );
}
