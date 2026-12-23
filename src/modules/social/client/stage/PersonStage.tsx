'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useToast } from '@/src/client/hooks/useToast';
import { apiUrl } from '@/src/shared/api/apiUrl';
import { ago } from '@/src/modules/social/shared/ago';
import { CLAIMS } from '@/src/modules/social/shared/claims';
import { PLEDGE_TIMES, type BodyDoubling, type Friend } from '@/src/modules/social/shared/contracts';
import { LEAVABLE, type Company } from '@/src/modules/social/shared/look';
import { LEFT_LINES } from '@/src/modules/social/shared/nudges';
import { statusOf } from '../photo/Photo';
import { Prints } from '../photo/Prints';
import { Rescue } from '../sheets/Rescue';
import { Week } from '../sheets/Week';
import type { Act } from '../useSocial';
import { Stage, stage } from './Stage';
import { Tiles } from './Tiles';
import sheet from '../sheets/Sheet.module.css';

export type PersonView = 'person' | 'nudge' | 'pledge' | 'rescue' | 'leave' | 'tease';
type Run = (action: Parameters<Act>[0]) => Promise<boolean>;

/** One friend, full length, and everything the two of us can do. */
export function PersonStage({ friend, data, start, act, busy, onClose }: { friend: Friend; data: BodyDoubling; start: PersonView; act: Act; busy: boolean; onClose: () => void }) {
  const [view, setView] = useState<PersonView>(start);
  const [line, setLine] = useState(0);
  const { name, look } = friend;
  const text = friend.lines[line % (friend.lines.length || 1)];
  /** Closes when it worked. */
  const run: Run = async (action) => { const worked = await act(action); if (worked) onClose(); return worked; };
  const common = { look, pencil: !friend.done, onClose };

  if (view === 'nudge' && text) {
    return (
      <Stage title={`Nudge ${name}`} scene="yellow" {...common}>
        <blockquote className={stage.quote} key={text}><span>{text}</span></blockquote>
        <div className={stage.row}>
          <button type="button" className={stage.main} disabled={busy} onClick={() => run({ action: 'nudge', userId: friend.id, line: text })}>Send it</button>
          {friend.lines.length > 1 && <button type="button" className={stage.soft} onClick={() => setLine(line + 1)}>Another one</button>}
        </div>
      </Stage>
    );
  }
  if (view === 'pledge') {
    const cohorts = data.cohorts.filter((cohort) => cohort.open || cohort.members.includes(friend.id));
    return (
      <Stage title={`Promise ${name} something`} {...common}>
        <p className={stage.lead}>You both do it, and we remind you both. Keep it, and you each pick what the other one wears.</p>
        <div className={sheet.choices}>
          {PLEDGE_TIMES.map(({ label, target, days }, time) => (
            <button key={label} type="button" disabled={busy} onClick={() => run({ action: 'pledge', userId: friend.id, time })}><b>{label}</b><small>{target} of {days} days is enough</small></button>
          ))}
          {cohorts.map((cohort) => (
            <button key={cohort.id} type="button" disabled={busy} onClick={() => run({ action: 'pledge', userId: friend.id, cohortId: cohort.id })}><b>Finish {cohort.title}</b><small>{cohort.members.includes(friend.id) ? 'You’re both in it already' : `${name} joins when they say yes`}</small></button>
          ))}
        </div>
      </Stage>
    );
  }
  if (view === 'rescue' && friend.lost?.gems) {
    return <Stage title={`Save ${name}’s streak`} scene="blue" {...common}><Rescue days={friend.lost.streak} whose={name} offer={friend.lost.gems} busy={busy} onUse={() => run({ action: 'rescue', userId: friend.id })} onBack={() => setView('person')} /></Stage>;
  }
  if (view === 'leave') return <Leave friend={friend} guest={data.me.guest} run={run} busy={busy} onClose={onClose} />;
  if (view === 'tease') return <Tease friend={friend} run={run} busy={busy} onClose={onClose} />;
  return <Person friend={friend} data={data} run={run} busy={busy} onView={setView} onClose={onClose} />;
}

function Person({ friend, data, run, busy, onView, onClose }: { friend: Friend; data: BodyDoubling; run: Run; busy: boolean; onView: (view: PersonView) => void; onClose: () => void }) {
  const [leaving, setLeaving] = useState(false);
  const router = useRouter();
  const toast = useToast();
  const { name } = friend;
  const { me } = data;
  const together = data.album.filter(({ people }) => people.some(({ id }) => id === me.id) && people.some(({ id }) => id === friend.id)).slice(0, 2);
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
  const status = statusOf(friend);
  return (
    <Stage title={name} look={friend.look} pencil={!friend.done} onClose={onClose}>
      <p className={stage.lead}>{status[0].toUpperCase()}{status.slice(1)}.{friend.streak > 1 ? ` ${friend.streak} days in a row.` : ''}{friend.longestStreak > friend.streak && friend.longestStreak > 1 ? ` Best so far: ${friend.longestStreak}.` : ''}</p>
      <div className={stage.row}>
        {friend.now ? <Link className={stage.main} href={`/play?with=${encodeURIComponent(friend.id)}`}>Join {name}</Link>
          : friend.studyRoom ? <Link className={stage.main} href={`/studyroom/${friend.studyRoom.id}`}>Join {name}</Link>
            : friend.lines.length ? <button type="button" className={stage.main} onClick={() => onView('nudge')}>Nudge {name}</button> : null}
        {friend.done && !friend.cheered && <button type="button" className={friend.now ? stage.soft : stage.main} disabled={busy} onClick={() => run({ action: 'cheer', userId: friend.id })}>Send flowers</button>}
        <button type="button" className={stage.soft} onClick={() => onView('pledge')}>Promise something</button>
        {me.done && !friend.left && <button type="button" className={stage.soft} onClick={() => onView('leave')}>Leave something</button>}
        {!friend.teased && <button type="button" className={stage.soft} onClick={() => onView('tease')}>True or nonsense?</button>}
        {!me.guest && <button type="button" className={stage.soft} onClick={write}>Message</button>}
      </div>
      {friend.lost && (
        <div className={sheet.lost}>
          <p>{name}’s {friend.lost.streak}-day streak just broke.</p>
          {friend.lost.gems && <button type="button" className={stage.chip} onClick={() => onView('rescue')}>Save it for them</button>}
        </div>
      )}
      <Week week={friend.week} />
      {friend.lately.length > 0 && <ul className={sheet.lately}>{friend.lately.map(({ text: what, at }) => <li key={at + what}>{what}<small suppressHydrationWarning>{ago(at)}</small></li>)}</ul>}
      {together.length > 0 && <Prints prints={together} me={me.id} />}
      {leaving
        ? <p className={sheet.leaving}>You won’t see each other here any more. <button type="button" disabled={busy} onClick={() => run({ action: 'unfriend', userId: friend.id })}>Remove {name}</button><button type="button" onClick={() => setLeaving(false)}>Keep</button></p>
        : <button type="button" className={stage.back} onClick={() => setLeaving(true)}>Remove friend</button>}
    </Stage>
  );
}

/** Something that opens once their day is done: a thing only a friend can give, a line, or both. */
function Leave({ friend, guest, run, busy, onClose }: { friend: Friend; guest: boolean; run: Run; busy: boolean; onClose: () => void }) {
  const [item, setItem] = useState<Company | null>(LEAVABLE[0]);
  const [line, setLine] = useState(0);
  const [own, setOwn] = useState<string | null>(null);
  const text = own ?? LEFT_LINES[line];
  return (
    <Stage title={`Leave something for ${friend.name}`} look={{ ...friend.look, company: item }} pencil={!friend.done} scene="yellow" onClose={onClose}>
      <p className={stage.lead}>{friend.done ? `${friend.name} can open it right away.` : `It stays closed until ${friend.name} is in today’s photo.`}</p>
      <Tiles kind="company" items={LEAVABLE} chosen={item} onChoose={(next) => setItem(next === item ? null : next as Company)} disabled={busy} />
      {own === null
        ? <blockquote className={stage.quote} key={text}><span>{text}</span></blockquote>
        : <textarea className={sheet.own} value={own} onChange={(event) => setOwn(event.target.value)} maxLength={140} rows={3} autoFocus aria-label="Your own words" placeholder="Your own words" />}
      <div className={stage.row}>
        <button type="button" className={stage.main} disabled={busy || !text.trim()} onClick={() => run({ action: 'leave', userId: friend.id, item, text })}>Leave it</button>
        {own === null && <button type="button" className={stage.soft} onClick={() => setLine((line + 1) % LEFT_LINES.length)}>Another line</button>}
        {!guest && <button type="button" className={stage.soft} onClick={() => setOwn(own === null ? '' : null)}>{own === null ? 'Write my own' : 'Use one of yours'}</button>}
      </div>
    </Stage>
  );
}

/** One of our claims, told to a friend. */
function Tease({ friend, run, busy, onClose }: { friend: Friend; run: Run; busy: boolean; onClose: () => void }) {
  const [claim, setClaim] = useState(() => Math.floor(Math.random() * CLAIMS.length));
  const { text, truth, why } = CLAIMS[claim];
  return (
    <Stage title={`Will ${friend.name} fall for it?`} look={friend.look} pencil={!friend.done} scene="blue" onClose={onClose}>
      <blockquote className={stage.quote} key={text}><span>{text}</span></blockquote>
      <p className={stage.lead}><b>{truth ? 'It’s true.' : 'It’s nonsense.'}</b> {why}</p>
      <div className={stage.row}>
        <button type="button" className={stage.main} disabled={busy} onClick={() => run({ action: 'tease', userId: friend.id, claim })}>Tell {friend.name}</button>
        <button type="button" className={stage.soft} onClick={() => setClaim((claim + 1) % CLAIMS.length)}>Another one</button>
      </div>
    </Stage>
  );
}
