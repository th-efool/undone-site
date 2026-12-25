'use client';

import { useState } from 'react';
import { Check, X } from 'lucide-react';
import { Face } from '@/src/modules/social/shared/face/Face';
import type { PollPart } from '../../../shared/chat';
import { shares } from './shares';
import styles from './Poll.module.css';

/** One tap votes and shows how the others voted; a tap on my own answer takes it back. In a quiz the first answer counts. */
export function Poll({ poll, onVote }: { poll: PollPart; onVote?: (options: number[]) => void }) {
  const mine = poll.options.flatMap(({ mine: on }, index) => (on ? [index] : []));
  const [chosen, setChosen] = useState<number[]>([]);
  const voted = mine.length > 0;
  const results = voted || poll.closed;
  const over = poll.closed || !onVote || (!!poll.quiz && voted);
  const percent = shares(poll.options.map(({ votes }) => votes), poll.total, poll.many);
  const right = poll.quiz?.right ?? null;
  const pick = (index: number) => {
    if (voted) return onVote!(mine.includes(index) ? mine.filter((one) => one !== index) : poll.many ? [...mine, index] : [index]);
    if (poll.many) return setChosen(chosen.includes(index) ? chosen.filter((one) => one !== index) : [...chosen, index]);
    onVote!([index]);
  };
  return (
    <div className={styles.poll} data-results={results || undefined}>
      <b className={styles.question}>{poll.question}</b>
      <small>{poll.closed ? 'Closed' : poll.quiz ? 'Quiz' : poll.hidden ? 'Anonymous vote' : 'Everybody sees who voted'}{poll.many && !poll.closed ? ', several answers' : ''}</small>
      <ul>
        {poll.options.map(({ text, who }, index) => {
          const on = mine.includes(index) || chosen.includes(index);
          const wrong = voted && right !== null && mine.includes(index) && index !== right;
          return (
            <li key={index}>
              <button type="button" className={styles.option} disabled={over} aria-pressed={on} data-right={(voted && index === right) || undefined} data-wrong={wrong || undefined} aria-label={results ? `${text}, ${percent[index]}%` : text} onClick={() => pick(index)}>
                <i data-many={poll.many || undefined}>{wrong ? <X aria-hidden="true" /> : (on || (voted && index === right)) && <Check aria-hidden="true" />}</i>
                <span>{text}</span>
                {results && who.length > 0 && <span className={styles.who} title={who.map(({ name }) => name).join(', ')}>{who.map((person) => <Face key={person.id} person={person} />)}</span>}
                {results && <u>{percent[index]}%</u>}
                <s style={{ transform: `scaleX(${results ? Math.max(percent[index], 1) / 100 : 0})` }} />
              </button>
            </li>
          );
        })}
      </ul>
      {voted && poll.quiz?.why && <p className={styles.why}>{poll.quiz.why}</p>}
      {poll.many && !voted && chosen.length > 0 && !over ? <button type="button" className={styles.send} onClick={() => { onVote!(chosen); setChosen([]); }}>Vote</button> : <small>{poll.total === 0 ? 'No votes yet' : `${poll.total} ${poll.quiz ? (poll.total === 1 ? 'answer' : 'answers') : poll.total === 1 ? 'vote' : 'votes'}`}</small>}
    </div>
  );
}
