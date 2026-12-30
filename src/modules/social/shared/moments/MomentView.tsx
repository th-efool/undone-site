'use client';

import { X } from 'lucide-react';
import { PaperSheet, paper } from '@/src/client/components/ui/PaperSheet/PaperSheet';
import { Bracelet } from '../bracelet/Bracelet';
import type { Today } from '../cards';
import { Creature } from '../creature/Creature';
import { Frame } from '../creature/Frame';
import button from '../people-ui/Button.module.css';
import { Confetti } from '../picture/Confetti';
import { listOf } from '../stage';
import { Chips } from '../today/Chips';
import { Feat } from '../today/Feat';
import type { Moment } from './engine';
import styles from './Moment.module.css';

/** The one thing the page says by itself: a paper with whoever it is about, or a line at its foot. `onPick`: the first button, or the second. */
export function MomentView({ moment, data, onPick, onClose }: { moment: Moment; data: Today; onPick: (which: 'main' | 'other') => void; onClose: () => void }) {
  const { slot, title, body, who, list, chips, prop, confetti, main, other } = moment;
  if (slot === 'banner') {
    // Nobody should have to say yes to something the line does not name.
    const small = body ?? chips?.map(({ figure, text }) => (figure ? `${figure} ${text}` : text)).join(' · ');
    return (
      <div className={styles.foot}>
        <aside className={styles.banner} role="status">
          {who.length > 0 && <span className={styles.few} aria-hidden="true">{who.slice(0, 3).map(({ id, look, mood }) => <Creature key={id} look={look} mood={mood} />)}</span>}
          <p><b>{list ? `Good news from ${listOf(list.map(({ name }) => name))}` : title}</b>{small && <small>{small}</small>}</p>
          <button type="button" className={button.button} data-size="small" data-kind="white" onClick={() => onPick('main')}>{main.label}</button>
          <button type="button" className={styles.close} aria-label="Close" onClick={onClose}><X aria-hidden="true" /></button>
        </aside>
      </div>
    );
  }
  const [me] = data.people;
  const friend = prop && 'bracelet' in prop ? data.people.find(({ id }) => id === prop.bracelet) : null;
  return (
    <PaperSheet title={title} onClose={onClose} size="medium" footer={(
      <>
        {other && <button type="button" className={paper.plain} onClick={() => onPick('other')}>{other.label}</button>}
        <button type="button" className={paper.main} onClick={() => onPick('main')}>{main.label}</button>
      </>
    )}>
      {!list && <div className={styles.scene} aria-hidden="true" data-prop={prop ? '' : undefined}>
        {prop && 'grade' in prop ? <Frame look={who[0].look} rank={{ grade: prop.grade, berries: 0 }} mood="happy" className={styles.framed} />
          : friend?.bracelet ? <><Bracelet beads={friend.bracelet.beads} word={friend.bracelet.word} mine={me.look.color} theirs={friend.look.color} size={220} /><span className={styles.inside}>{who.map(({ id, look, mood }) => <Creature key={id} look={look} mood={mood} />)}</span></>
            : <span className={styles.people} data-many={who.length > 2 || undefined}>{who.map(({ id, look, mood }) => <Creature key={id} look={look} mood={mood} />)}</span>}
        {confetti && <Confetti />}
      </div>}
      {body && <p className={paper.lead}>{body}</p>}
      {chips && <Chips chips={chips} />}
      {list && (
        <ul className={styles.list}>
          {confetti && <li className={styles.fall} aria-hidden="true"><Confetti /></li>}
          {list.map(({ id, name, look, words, what }) => <li key={id}><Creature look={look} mood="happy" /><b>{name}</b><Feat what={what} words={words} /></li>)}
        </ul>
      )}
    </PaperSheet>
  );
}
