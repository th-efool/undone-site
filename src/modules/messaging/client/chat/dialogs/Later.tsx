'use client';

import { useState } from 'react';
import type { ChatRow } from '../../../shared/chat';
import { capital, moment, useSay } from '../does';
import { chatStore } from '../store';
import { useChatUi } from '../ui';
import { quickTimes, sendsAt, timeProblem, type Quick } from './choices';
import { Field, Popup, Radios, useTask } from './parts';
import styles from './popups.module.css';

const two = (value: number) => String(value).padStart(2, '0');
const dateOf = (at: Date) => `${at.getFullYear()}-${two(at.getMonth() + 1)}-${two(at.getDate())}`;

/** Keeps a message until its time. */
export function Later({ chat, text, onClose }: { chat: ChatRow; text: string; onClose: () => void }) {
  const ui = useChatUi();
  const say = useSay();
  const task = useTask();
  const [quick] = useState(quickTimes);
  const [choice, setChoice] = useState<Quick>(quick[1].value);
  const [date, setDate] = useState(() => dateOf(quick.at(-1)!.at));
  const [time, setTime] = useState('09:00');
  const at = quick.find(({ value }) => value === choice)?.at ?? new Date(`${date}T${time}`);
  const problem = timeProblem(at);
  const send = async () => {
    await chatStore.send(chat.id, { text, sendAt: at.toISOString() });
    void chatStore.loadDetails(chat.id);
    onClose();
    say(`${capital(moment(at.toISOString()))} it goes out.`, { label: 'Show', onPick: () => ui.show({ kind: 'scheduled', chat }) });
  };
  return (
    <Popup title="Send it later" small main={problem ? 'Send later' : sendsAt(at)} ready={!problem} note={choice === 'own' && problem} task={task} onMain={send} onClose={onClose}>
      <Radios label="When" options={[...quick, { value: 'own' as const, label: 'Another time' }]} value={choice} onChange={setChoice} />
      {choice === 'own' && (
        <div className={styles.when}>
          <Field label="Day" type="date" value={date} min={dateOf(new Date())} onChange={(event) => setDate(event.target.value)} />
          <Field label="Time" type="time" value={time} onChange={(event) => setTime(event.target.value)} />
        </div>
      )}
    </Popup>
  );
}
