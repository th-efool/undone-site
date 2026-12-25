'use client';

import { useState } from 'react';
import { CHAT_LIMITS, DEFAULT_RULES, type ChatPerson, type Place } from '../../../shared/chat';
import { names, useSay } from '../does';
import { chatStore } from '../store';
import { people as count } from '../words';
import { GroupPicture, Rules } from './GroupFields';
import { Field, Label, PeoplePicker, Popup, Walls, useTask } from './parts';
import styles from './popups.module.css';

/** People first, then what to call it. */
export function NewGroup({ people = [], onClose }: { people?: ChatPerson[]; onClose: () => void }) {
  const task = useTask();
  const say = useSay();
  const [clientId] = useState(() => crypto.randomUUID());
  const [step, setStep] = useState<'people' | 'name'>('people');
  const [picked, setPicked] = useState(people);
  const [title, setTitle] = useState('');
  const [photo, setPhoto] = useState<string | null>(null);
  const [place, setPlace] = useState<Place>('night');
  const [rules, setRules] = useState(DEFAULT_RULES);

  if (step === 'people') return (
    <Popup title="New group" main="Next" ready={picked.length > 0} note={picked.length ? count(picked.length) : 'Who is in it?'} onMain={() => setStep('name')} keep={picked.length > 0} onClose={onClose}>
      <PeoplePicker picked={picked} onChange={setPicked} max={CHAT_LIMITS.members - 1} />
    </Popup>
  );
  const make = async () => {
    const { invited } = await chatStore.newGroup({ clientId, title: title.trim(), people: picked.map(({ id }) => id), place, photo: photo ?? undefined, rules });
    onClose();
    if (invited.length) say(`${names(invited)} ${invited.length === 1 ? 'has' : 'have'} to say yes first. We asked.`, undefined, 'info');
  };
  return (
    <Popup title="New group" main="Make the group" ready={!!title.trim()} task={task} onMain={make} cancel="Back" onCancel={() => setStep('people')} keep onClose={onClose}>
      <div className={styles.naming}>
        <GroupPicture url={photo} onChange={setPhoto} />
        <Field label="Name" value={title} maxLength={CHAT_LIMITS.title} placeholder={names(picked)} autoFocus onChange={(event) => setTitle(event.target.value)} />
      </div>
      <Label>Wallpaper</Label>
      <Walls value={place} onChange={setPlace} />
      <Label>Everyone can</Label>
      <Rules rules={rules} onChange={setRules} />
    </Popup>
  );
}
