'use client';

import { useEffect, useState } from 'react';
import { Trash2 } from 'lucide-react';
import { paper } from '@/src/client/components/ui/PaperSheet/PaperSheet';
import { CHAT_LIMITS, type ChatDetails, type ChatRow } from '../../../shared/chat';
import { chatStore, useChats } from '../store';
import { useChatUi } from '../ui';
import { GroupPicture, Rules } from './GroupFields';
import { Field, Label, Lines, Popup, Walls, useTask } from './parts';
import parts from './parts.module.css';
import styles from './popups.module.css';

/** The group's name, picture, wallpaper and rules. */
export function Group({ chat, onClose }: { chat: ChatRow; onClose: () => void }) {
  const details = useChats((state) => state.details[chat.id]);
  useEffect(() => { void chatStore.loadDetails(chat.id); }, [chat.id]);
  if (!details) return <Popup title="Group settings" onClose={onClose}><p className={parts.nobody}>One moment…</p></Popup>;
  return <Settings details={details} onClose={onClose} />;
}

function Settings({ details, onClose }: { details: ChatDetails; onClose: () => void }) {
  const ui = useChatUi();
  const task = useTask();
  const [was] = useState(details);
  const runs = details.myRole !== 'MEMBER';
  const [title, setTitle] = useState(was.chat.title);
  const [about, setAbout] = useState(was.about ?? '');
  const [photo, setPhoto] = useState(was.chat.image);
  const [place, setPlace] = useState(was.chat.place);
  const [rules, setRules] = useState(was.rules);
  const change = {
    ...(title.trim() !== was.chat.title && { title: title.trim() }), ...(about.trim() !== (was.about ?? '') && { about: about.trim() }), ...(photo !== was.chat.image && { photo }),
    ...(place !== was.chat.place && { place }), ...(JSON.stringify(rules) !== JSON.stringify(was.rules) && { rules }),
  };
  const changed = Object.keys(change).length > 0;
  return (
    <Popup title="Group settings" main="Save" ready={changed && !!title.trim()} task={task} keep={changed} onMain={async () => { await chatStore.group(details.chat.id, { action: 'change', ...change }); onClose(); }} cancel="Cancel" onClose={onClose}>
      <div className={styles.naming}>
        <GroupPicture url={photo} onChange={setPhoto} />
        <Field label="Name" value={title} maxLength={CHAT_LIMITS.title} onChange={(event) => setTitle(event.target.value)} />
      </div>
      <Label>About</Label>
      <Lines aria-label="About" value={about} maxLength={CHAT_LIMITS.about} placeholder="What is it for?" onChange={(event) => setAbout(event.target.value)} />
      <Label>Wallpaper for everybody</Label>
      <Walls value={place} onChange={setPlace} />
      {runs && <Label>Everyone can</Label>}
      {runs && <Rules rules={rules} onChange={setRules} />}
      {details.myRole === 'OWNER' && <button type="button" className={`${paper.plain} ${styles.red}`} onClick={() => ui.show({ kind: 'delete-group', chat: details.chat })}><Trash2 aria-hidden="true" />Delete the group…</button>}
    </Popup>
  );
}
