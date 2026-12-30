'use client';

import { useState } from 'react';
import Link from 'next/link';
import { PaperSheet, paper } from '@/src/client/components/ui/PaperSheet/PaperSheet';
import type { Today } from '../cards';
import { EXTRA_PER_RESTORE, GOALS, MAX_RESTORES } from '../rules';
import type { Act } from '../useSocial';
import { Chips } from './Chips';
import { PushOffer } from './PushOffer';
import { Rescue } from './Rescue';
import { Week } from './Week';
import styles from './Sheet.module.css';

const pieces = (count: number) => `${count} piece${count === 1 ? '' : 's'}`;

export const streakTitle = (streak: number) => (streak > 1 ? `${streak} days in a row` : streak === 1 ? 'Day one' : 'Your first day starts here');

/** My streak, how to get it back, and how much a day asks of me. */
export function MySheet({ me, act, busy, rare, onRare, onClose }: { me: Today['me']; /** They asked this page to say less by itself. */ rare: boolean; onRare: (on: boolean) => void; act: Act; busy: boolean; onClose: () => void }) {
  const [rescuing, setRescuing] = useState(false);
  const { lost } = me;
  const rescue = async () => { const back = await act({ action: 'rescue' }); if (back) onClose(); return back; };

  if (lost?.gems && rescuing) {
    return <PaperSheet title="Bring it back" onClose={onClose}><Rescue days={lost.streak} whose={null} offer={lost.gems} busy={busy} onUse={rescue} onBack={() => setRescuing(false)} /></PaperSheet>;
  }
  return (
    <PaperSheet title={lost ? `Your ${lost.streak} days are waiting` : streakTitle(me.streak)} onClose={onClose}>
      {lost && (
        <>
          <Chips chips={[{ icon: 'play', figure: String(lost.piecesLeft), text: `piece${lost.piecesLeft === 1 ? '' : 's'} today saves them` }]} />
          <div className={styles.buttons}>
            <Link href="/play" className={paper.main}>Start now</Link>
            {(lost.covered || lost.gems) && <button type="button" className={paper.plain} disabled={busy} onClick={lost.covered ? rescue : () => setRescuing(true)}>I can’t today</button>}
          </div>
        </>
      )}
      <Week week={me.week} />
      {!lost && (
        <Chips chips={[{ icon: 'shield', figure: String(me.restores), text: `missed day${me.restores === 1 ? '' : 's'} covered` }, ...(me.restores < MAX_RESTORES ? [{ icon: 'play' as const, figure: `+${EXTRA_PER_RESTORE - me.extra}`, text: `piece${EXTRA_PER_RESTORE - me.extra === 1 ? '' : 's'} over your goal cover${EXTRA_PER_RESTORE - me.extra === 1 ? 's' : ''} one more` }] : [])]} />
      )}
      <section>
        <h3 className={styles.small}>A day counts after</h3>
        <div className={styles.goals}>
          {GOALS.map((goal) => <button key={goal} type="button" aria-pressed={me.goal === goal} disabled={busy} onClick={() => act({ action: 'goal', goal })}><b>{pieces(goal)}</b><small>or {goal * 5} minutes</small></button>)}
        </div>
      </section>
      {!me.guest && (
        <section>
          <h3 className={styles.small}>This page brings things up</h3>
          <div className={styles.goals} data-two>
            {([[false, 'Now and then', 'News, friends, tips'], [true, 'Rarely', 'Only the big things']] as const).map(([on, label, line]) => <button key={label} type="button" aria-pressed={rare === on} onClick={() => onRare(on)}><b>{label}</b><small>{line}</small></button>)}
          </div>
        </section>
      )}
      {!me.guest && <PushOffer />}
    </PaperSheet>
  );
}
