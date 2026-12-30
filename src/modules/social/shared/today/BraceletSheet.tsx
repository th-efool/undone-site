'use client';

import { useState } from 'react';
import Link from 'next/link';
import { PaperSheet, paper } from '@/src/client/components/ui/PaperSheet/PaperSheet';
import { BEADS, WORD_LENGTH, cleanWord, type Bead, type Bracelet as Beads, type BeadKind } from '../bracelet';
import { Bracelet, OneBead } from '../bracelet/Bracelet';
import type { Person } from '../contracts';
import { Creature, moodOf } from '../creature/Creature';
import { gradeName, numeral, type Rank } from '../grades';
import type { Look } from '../look';
import { pageOf } from '../people-ui/api';
import styles from './Sheets.module.css';

export interface Side { name: string; look: Look; rank?: Rank | null; in: boolean; room?: unknown; excuse?: string | null }
const KINDS: [BeadKind, string][] = [['dot', 'you both did your day'], ['flower', 'and one gave a high five'], ['star', 'you studied side by side'], ['heart', 'you kept a promise']];
const dayName = (day: string) => new Date(`${day}T12:00:00Z`).toLocaleDateString('en', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' });
const wasThat = ({ kind, by }: Bead, name: string) => ({ dot: 'You both did your day.', flower: by === 'me' ? `You gave ${name} a high five.` : `${name} gave you a high five.`, star: 'You studied side by side.', heart: 'You kept a promise.' })[kind];
export const halfOf = (me: { in: boolean }, them: { in: boolean }) => (me.in === them.in ? null : me.in ? 'me' as const : 'them' as const);
export const beadsLeft = ({ beads }: Pick<Beads, 'beads'>) => BEADS - beads.length;

/** Our bracelet, close up: what every bead was, our word, the finished ones, and what else I can do about this friend. */
export function BraceletSheet({ friend, me, them, bracelet, onWord, onMessage, onOff, onClose }: {
  friend: Person; me: Side; them: Side; bracelet: Beads; onWord?: (word: string) => void; onMessage?: () => void; onOff?: () => void; onClose: () => void;
}) {
  const [picked, setPicked] = useState<number | null>(null);
  const [word, setWord] = useState(bracelet.word);
  const { beads, closed, finished } = bracelet;
  const bead = picked === null ? null : beads[picked];
  const half = halfOf(me, them);
  const left = beadsLeft(bracelet);
  const say = bead ? <><b>{dayName(bead.day)}.</b> {wasThat(bead, friend.name)}</>
    : left <= 0 ? 'It’s full. The next one begins tomorrow.'
      : half === 'me' ? `Today’s bead is half yours. ${friend.name} still has to do theirs.`
        : half === 'them' ? `${friend.name} did their half of today’s bead. Yours is missing.`
          : beads.length ? `${beads.length} ${beads.length === 1 ? 'bead' : 'beads'}. ${left} more and it’s finished.` : 'The first bead comes on the first day you both do.';
  const keep = () => { if (word !== bracelet.word) onWord?.(word); };
  return (
    <PaperSheet title={`You and ${friend.name}`} onClose={() => { keep(); onClose(); }}>
      <div className={styles.big}>
        <Bracelet beads={beads} word={word} mine={me.look.color} theirs={them.look.color} size={320} half={half} picked={picked} onPick={setPicked} label={`Your bracelet with ${beads.length} beads. Arrow keys go through them`} />
        <span className={styles.two}><Creature look={me.look} mood={moodOf(me)} /><Creature look={them.look} mood={moodOf(them)} /></span>
      </div>
      <p className={styles.say} role="status">{say}</p>
      {onWord && (
        <form className={styles.word} onSubmit={(event) => { event.preventDefault(); keep(); (document.activeElement as HTMLElement | null)?.blur(); }}>
          <label htmlFor="bracelet-word">Your word</label>
          <input id="bracelet-word" value={word} maxLength={WORD_LENGTH} autoComplete="off" onChange={(event) => setWord(cleanWord(event.target.value))} onBlur={keep} placeholder="CHAI" />
        </form>
      )}
      <ul className={styles.key}>{KINDS.map(([kind, words]) => <li key={kind}><OneBead kind={kind} colour={them.look.color} />{words}</li>)}</ul>
      {finished > 0 && (
        <div className={styles.old}><b>{finished} finished</b>{closed.map((kinds, index) => <Bracelet key={index} beads={kinds.map((kind) => ({ kind }))} word="" mine={me.look.color} theirs={them.look.color} size={56} />)}</div>
      )}
      {them.rank && <p className={paper.quiet}>{friend.name} is at grade {numeral(them.rank.grade)}: {gradeName(them.rank.grade)}.</p>}
      <div className={styles.does}>
        {onMessage && <button type="button" className={paper.soft} onClick={onMessage}>Message</button>}
        <Link href={pageOf(friend)} className={paper.soft}>See their page</Link>
        {onOff && <button type="button" className={paper.plain} onClick={onOff}>Take off my stage</button>}
      </div>
    </PaperSheet>
  );
}
