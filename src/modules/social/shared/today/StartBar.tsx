'use client';

import { useEffect, useRef, useState } from 'react';
import { Check, ChevronDown, UsersRound } from 'lucide-react';
import { PaperMenu } from '@/src/client/components/ui/PaperMenu';
import { TOGETHER, type TogetherAction } from '../cards';
import { Face } from '../face/Face';
import button from '../people-ui/Button.module.css';
import styles from './StartBar.module.css';

const EXAMPLES = ['the washing up', 'that one email', 'a chapter', 'the tax thing', 'ten pages', 'the balcony plants', 'a phone call I keep putting off', 'chords, slowly'];
const EXAMPLE_MS = 3800;
export type Start = Extract<TogetherAction, { action: 'start' }>;
/** Who to do it with: a friend, or a group's chat. */
export type With = { userId: string; name: string; image: string | null } | { chatId: string; name: string };
const keyOf = (one: With | null) => (!one ? '' : 'userId' in one ? one.userId : one.chatId);

/** Say what you want to get done, and the clock starts. `fixed`: in a chat, where it is clear with whom. */
export function StartBar({ options = [], fixed, busy, autoFocus, field, onStart }: {
  options?: With[]; fixed?: With; busy: boolean; autoFocus?: boolean; field?: React.RefObject<HTMLInputElement | null>; onStart: (start: Start) => void;
}) {
  const [doing, setDoing] = useState('');
  const [minutes, setMinutes] = useState<number>(TOGETHER.minutes[1]);
  const [chosen, setChosen] = useState<With | null>(null);
  const [menu, setMenu] = useState<HTMLElement | null>(null);
  const own = useRef<HTMLInputElement>(null);
  const company = fixed ?? chosen;
  const pick = (one: With | null) => { setMenu(null); setChosen(one); (field ?? own).current?.focus(); };
  const start = (event: React.FormEvent) => {
    event.preventDefault();
    if (!busy) onStart({ action: 'start', minutes, ...(doing.trim() && { doing: doing.trim() }), ...(company && ('userId' in company ? { userId: company.userId } : { chatId: company.chatId })) });
  };

  return (
    <form className={styles.bar} data-stacked={fixed ? true : undefined} onSubmit={start}>
      <label className={styles.field}>
        <UsersRound aria-hidden="true" />
        <input ref={field ?? own} value={doing} onChange={(event) => setDoing(event.target.value)} maxLength={TOGETHER.doing} placeholder=" " autoComplete="off" enterKeyHint="go" autoFocus={autoFocus} aria-label="What do you want to get done?" />
        <span aria-hidden="true">What do you want to get done? <Example /></span>
      </label>
      <div className={styles.minutes} role="radiogroup" aria-label="How long">
        {TOGETHER.minutes.map((count) => (
          <label key={count}><input type="radio" name="minutes" checked={minutes === count} onChange={() => setMinutes(count)} aria-label={`${count} minutes`} /><span>{count}{minutes === count && ' min'}</span></label>
        ))}
      </div>
      {!fixed && (
        <button type="button" className={styles.with} aria-haspopup="menu" aria-expanded={!!menu} aria-label={`With: ${company?.name ?? 'anyone'}`} onClick={(event) => setMenu(event.currentTarget)}>
          {company && 'userId' in company && <Face person={{ id: company.userId, image: company.image }} className={styles.face} />}
          <span>{company?.name ?? 'Anyone'}</span><ChevronDown aria-hidden="true" />
        </button>
      )}
      <button type="submit" className={button.button} data-kind="blue" disabled={busy}>Start</button>
      {menu && (
        <PaperMenu
          at={menu} label="With whom?" items={[]} onClose={() => setMenu(null)}
          top={(
            <div className={styles.whom}>
              {[null, ...options].map((one) => (
                <button key={keyOf(one)} type="button" role="menuitem" onClick={() => pick(one)}>
                  {one && 'userId' in one ? <Face person={{ id: one.userId, image: one.image }} className={styles.face} /> : <i className={styles.many}><UsersRound aria-hidden="true" /></i>}
                  <span>{one?.name ?? 'Anyone'}{!one && <small>Whoever of your friends comes</small>}</span>
                  {keyOf(one) === keyOf(chosen) && <Check aria-label="Chosen" />}
                </button>
              ))}
            </div>
          )}
        />
      )}
    </form>
  );
}

/** Small everyday things, one after the other, so that nobody thinks it has to be something big. */
function Example() {
  const [index, setIndex] = useState(0);
  useEffect(() => {
    const next = window.setInterval(() => { if (!document.hidden) setIndex((now) => (now + 1) % EXAMPLES.length); }, EXAMPLE_MS);
    return () => window.clearInterval(next);
  }, []);
  return <em key={index}>{EXAMPLES[index]}</em>;
}
