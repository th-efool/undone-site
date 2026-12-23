'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { MessageCircle, RefreshCw, Target } from 'lucide-react';
import { useToast } from '@/src/client/hooks/useToast';
import { PaperSheet, paper } from '@/src/client/components/ui/PaperSheet/PaperSheet';
import { apiUrl } from '@/src/shared/api/apiUrl';
import { PLEDGE_TIMES, type BodyDoubling, type Friend } from '@/src/modules/social/shared/contracts';
import { Face } from '@/src/modules/social/shared/face/Face';
import { ago, since } from '@/src/modules/social/shared/ago';
import type { Act } from '../useSocial';
import { Rescue } from './Rescue';
import { Week } from './Week';
import styles from './Sheet.module.css';

export type PersonView = 'person' | 'nudge' | 'pledge' | 'rescue';

/** Everything about one friend, and everything you can do for them. */
export function PersonSheet({ friend, data, start, act, busy, onClose }: { friend: Friend; data: BodyDoubling; start: PersonView; act: Act; busy: boolean; onClose: () => void }) {
  const [view, setView] = useState<PersonView>(start);
  const [line, setLine] = useState(0);
  const [leaving, setLeaving] = useState(false);
  const router = useRouter();
  const toast = useToast();
  const { name } = friend;
  const text = friend.lines[line % (friend.lines.length || 1)];
  /** Closes when it worked. */
  const run = async (action: Parameters<Act>[0]) => { const worked = await act(action); if (worked) onClose(); return worked; };

  const write = async () => {
    try {
      const response = await fetch(apiUrl('/api/conversations'), {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, credentials: 'include', body: JSON.stringify({ kind: 'DIRECT', recipientId: friend.id }),
      });
      const conversation = await response.json().catch(() => null);
      if (!response.ok || !conversation?.conversationId) throw new Error();
      router.push(`/message?conversation=${encodeURIComponent(conversation.conversationId)}`);
    } catch {
      toast.error('The chat didn’t open. Try again.');
    }
  };

  if (view === 'nudge' && text) {
    return (
      <PaperSheet title={`Nudge ${name}`} onClose={onClose}>
        <div className={styles.bubble}><Face person={data.me} /><blockquote key={text}>{text}</blockquote></div>
        <div className={styles.buttons}>
          <button type="button" className={paper.main} disabled={busy} onClick={() => run({ action: 'nudge', userId: friend.id, line: text })}>Send it</button>
          {friend.lines.length > 1 && <button type="button" className={paper.plain} onClick={() => setLine(line + 1)}><RefreshCw aria-hidden="true" />Another one</button>}
        </div>
      </PaperSheet>
    );
  }

  if (view === 'pledge') {
    const cohorts = data.cohorts.filter((cohort) => cohort.open || cohort.members.includes(friend.id));
    return (
      <PaperSheet title={`A goal with ${name}`} onClose={onClose}>
        <div className={styles.choices}>
          {PLEDGE_TIMES.map(({ label, target, days }, time) => (
            <button key={label} type="button" disabled={busy} onClick={() => run({ action: 'pledge', userId: friend.id, time })}><b>{label}</b><small>{target} of {days} days is enough</small></button>
          ))}
          {cohorts.map((cohort) => (
            <button key={cohort.id} type="button" disabled={busy} onClick={() => run({ action: 'pledge', userId: friend.id, cohortId: cohort.id })}><b>Finish {cohort.title}</b><small>{cohort.members.includes(friend.id) ? 'You’re both in it already' : `${name} joins when they say yes`}</small></button>
          ))}
        </div>
      </PaperSheet>
    );
  }

  if (view === 'rescue' && friend.lost?.gems) {
    return <PaperSheet title={`Save ${name}’s streak`} onClose={onClose}><Rescue days={friend.lost.streak} whose={name} offer={friend.lost.gems} busy={busy} onUse={() => run({ action: 'rescue', userId: friend.id })} onBack={() => setView('person')} /></PaperSheet>;
  }

  return (
    <PaperSheet title={name} onClose={onClose}>
      <div className={styles.who}>
        <Face person={friend} className={styles.bigFace} />
        <p>
          <b>{friend.now ? 'Learning right now' : friend.studyRoom ? 'In a study room' : friend.today}</b>
          {friend.now && <span>{since(friend.now.since)}</span>}
        </p>
      </div>
      <div className={styles.buttons}>
        {friend.now ? <Link className={paper.main} href={`/play?with=${encodeURIComponent(friend.id)}`}>Join {name}</Link>
          : friend.studyRoom ? <Link className={paper.main} href={`/studyroom/${friend.studyRoom.id}`}>Join {name}</Link>
            : text ? <button type="button" className={paper.main} onClick={() => setView('nudge')}>Nudge {name}</button>
              : friend.done && !friend.cheered ? <button type="button" className={paper.main} disabled={busy} onClick={() => run({ action: 'cheer', userId: friend.id })}>Cheer for {name}</button> : null}
        <button type="button" className={paper.plain} onClick={() => setView('pledge')}><Target aria-hidden="true" />Set a goal</button>
        {!data.me.guest && <button type="button" className={paper.plain} onClick={write}><MessageCircle aria-hidden="true" />Message</button>}
      </div>
      {friend.lost && (
        <div className={styles.lost}>
          <p>{name}’s {friend.lost.streak}-day streak just broke.</p>
          {friend.lost.gems && <button type="button" className={paper.plain} onClick={() => setView('rescue')}>Save it for them</button>}
        </div>
      )}
      <Week week={friend.week} />
      <p className={paper.quiet}>
        {friend.streak > 1 ? `${friend.streak} days in a row. ` : ''}{friend.longestStreak > friend.streak && friend.longestStreak > 1 ? `Best so far: ${friend.longestStreak} days. ` : ''}{friend.finished > 0 ? `${friend.finished} cohort${friend.finished === 1 ? '' : 's'} finished.` : ''}
      </p>
      {friend.lately.length > 0 && <ul className={styles.lately}>{friend.lately.map(({ text: what, at }) => <li key={at + what}>{what}<small>{ago(at)}</small></li>)}</ul>}
      {leaving
        ? <p className={styles.leaving}>You won’t see each other here any more. <button type="button" disabled={busy} onClick={() => run({ action: 'unfriend', userId: friend.id })}>Remove {name}</button><button type="button" onClick={() => setLeaving(false)}>Keep</button></p>
        : <button type="button" className={styles.faint} onClick={() => setLeaving(true)}>Remove friend</button>}
    </PaperSheet>
  );
}
