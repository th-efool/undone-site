'use client';

import { useRef, useState } from 'react';
import { Check, X } from 'lucide-react';
import { PaperToggle } from '@/src/client/components/ui/PaperToggle';
import { CHAT_LIMITS, type ChatRow } from '../../../shared/chat';
import { chatStore } from '../store';
import { Field, Label, Popup } from './parts';
import { NEW_POLL, dropOption, pollBody, pollProblem, setQuiz, writeOption } from './pollRules';
import styles from './popups.module.css';

export function Poll({ chat, onClose }: { chat: ChatRow; onClose: () => void }) {
  const [draft, setDraft] = useState(NEW_POLL);
  const answers = useRef<HTMLUListElement>(null);
  const problem = pollProblem(draft);
  const written = !!draft.question || draft.options.some(Boolean);
  const send = () => { void chatStore.send(chat.id, { text: '', poll: pollBody(draft) }); onClose(); };
  /** Enter goes to the next line, and sends from the last empty one. */
  const enter = (event: React.KeyboardEvent, index: number) => {
    if (event.key === 'Backspace' && !draft.options[index] && index > 1) { event.preventDefault(); setDraft(dropOption(draft, index)); answers.current?.querySelectorAll<HTMLInputElement>('input[type=text]')[index - 1]?.focus(); return; }
    if (event.key !== 'Enter' || (!problem && !draft.options[index])) return;
    event.preventDefault();
    answers.current?.querySelectorAll<HTMLInputElement>('input[type=text]')[index + 1]?.focus();
  };
  return (
    <Popup title={draft.quiz ? 'Make a quiz' : 'Make a poll'} main={draft.quiz ? 'Send quiz' : 'Send poll'} ready={!problem} note={written && problem} keep={written} onMain={send} onClose={onClose}>
      <Field label="Question" value={draft.question} maxLength={CHAT_LIMITS.pollQuestion} autoFocus onChange={(event) => setDraft({ ...draft, question: event.target.value })} onKeyDown={(event) => enter(event, -1)} />
      <Label>{draft.quiz ? 'Answers. Tick the right one' : 'Answers'}</Label>
      <ul ref={answers} className={styles.answers}>
        {draft.options.map((option, index) => (
          <li key={index}>
            {draft.quiz && <label className={styles.right} title="This one is right"><input type="radio" name="right" aria-label={`Answer ${index + 1} is right`} disabled={!option.trim()} checked={draft.right === index} onChange={() => setDraft({ ...draft, right: index })} /><Check aria-hidden="true" /></label>}
            <input data-bare-input type="text" aria-label={`Answer ${index + 1}`} value={option} maxLength={CHAT_LIMITS.pollText} placeholder={index > 1 ? 'Add another' : `Answer ${index + 1}`} autoComplete="off" onKeyDown={(event) => enter(event, index)} onChange={(event) => setDraft(writeOption(draft, index, event.target.value))} />
            {option && draft.options.length > 2 && <button type="button" aria-label={`Take out answer ${index + 1}`} onClick={() => setDraft(dropOption(draft, index))}><X aria-hidden="true" /></button>}
          </li>
        ))}
      </ul>
      <div className={styles.rules}>
        <PaperToggle label="Hide who voted" on={draft.hidden} onChange={(hidden) => setDraft({ ...draft, hidden })} />
        <PaperToggle label="More than one answer" on={draft.many} disabled={draft.quiz} onChange={(many) => setDraft({ ...draft, many })} />
        <PaperToggle label="One answer is right" line="Makes it a quiz" on={draft.quiz} onChange={(quiz) => setDraft(setQuiz(draft, quiz))} />
      </div>
      {draft.quiz && <Field label="Why it’s right (shown after they answer)" value={draft.why} maxLength={200} onChange={(event) => setDraft({ ...draft, why: event.target.value })} />}
    </Popup>
  );
}
