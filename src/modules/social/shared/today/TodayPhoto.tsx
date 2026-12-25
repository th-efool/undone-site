'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, Flame } from 'lucide-react';
import type { Today, TodayPerson } from '../cards';
import { Confetti } from '../picture/Confetti';
import { Picture, inRow } from '../picture/Picture';
import { useArrivals } from '../picture/useArrivals';
import button from '../people-ui/Button.module.css';
import { clockText, leftOf, useNow } from './time';
import { NOBODY, atItNow, callMe, lineOf, oneThing, type OneThing } from './who';
import styles from './TodayPhoto.module.css';

type Pressed = Exclude<OneThing, null | { kind: 'said' }>;

/**
 * Everybody full length in one place: in colour whoever is in, in pencil whoever is not, and under each the one thing worth doing.
 * More people than fit stand on in the same row, with an arrow where it goes on.
 */
export function TodayPhoto({ data, everybody, alone, busy, onPerson, onThing, children }: {
  data: Today; everybody: boolean; alone: boolean; busy: boolean; onPerson: (id: string) => void; onThing: (thing: Pressed, person: TodayPerson, at: HTMLElement) => void; children?: React.ReactNode;
}) {
  const { people, me, running } = data;
  const now = useNow(1000, running.length > 0);
  const arrived = useArrivals(people.filter((one) => one.in).map(({ id }) => id));
  const mine = people.findIndex(({ id }) => id === me.id);
  const { row, edge, step } = useSideways(people.length, mine);
  const standing = people.map((one) => ({
    id: one.id, name: callMe(one, me.id), look: one.look, pencil: !one.in, arriving: arrived.has(one.id), flowers: one.cheered,
    says: `${callMe(one, me.id)}, ${lineOf(one, running, now)}. ${one.id === me.id ? 'Change how you look' : 'Open your chat'}`,
  }));
  const [left, right] = NOBODY.map((one) => ({ ...one, name: 'Free', pencil: true, says: 'A free place. Invite somebody' }));
  const crowd = alone ? [left, ...standing, right] : standing;
  const { wide, tall } = inRow(crowd.length);
  const between = (from: number, to = from) => ({ '--x': `${(wide.poses[from].x + wide.poses[to].x) / 2}%`, '--px': `${(tall.poses[from].x + tall.poses[to].x) / 2}%` }) as React.CSSProperties;

  return (
    <section className={styles.photo} aria-label="Today’s photo">
      <div className={styles.window}>
        <div ref={row} className={styles.row} tabIndex={edge.left || edge.right ? 0 : undefined} role={edge.left || edge.right ? 'group' : undefined} aria-label={edge.left || edge.right ? 'Everybody, scrolls sideways' : undefined}>
          <div className={styles.everybody} style={{ '--count': crowd.length } as React.CSSProperties}>
            <div className={styles.scene}>
              <Picture place={data.place} me={mine} row people={crowd} onPick={(id) => { if (people.some((one) => one.id === id)) onPerson(id); }}>
                {atItNow(data, now).map(({ clock, from, to, names }, index) => (
                  <span key={clock.id + from} className={styles.tag} data-lower={index % 2 === 1 || undefined} style={between(from, to)}>{names}, <time>{clockText(leftOf(clock.endsAt, now))}</time> to go</span>
                ))}
                {!me.dressed && !people[mine]?.runningId && <button type="button" className={styles.dress} style={between(mine + (alone ? 1 : 0))} onClick={() => onPerson(me.id)}>Make it you</button>}
                {everybody && <Confetti />}
              </Picture>
            </div>
            {!alone && (
              <ul className={styles.names} style={{ '--wide': `${wide.step! * crowd.length}%`, '--tall': `${tall.step! * crowd.length}%` } as React.CSSProperties}>
                {people.map((one) => (
                  <li key={one.id}>
                    <b>{callMe(one, me.id)}{one.streak > 1 && <i aria-label={`${one.streak} days in a row`}><Flame aria-hidden="true" />{one.streak}</i>}</b>
                    <small suppressHydrationWarning>{lineOf(one, running, now)}</small>
                    <Thing thing={oneThing(one, data, now)} person={one} mine={one.id === me.id} busy={busy} onThing={onThing} />
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
        {edge.left && <button type="button" className={styles.more} data-side="left" onClick={() => step(-1)} aria-label="Who stands further left"><ChevronLeft aria-hidden="true" /></button>}
        {edge.right && <button type="button" className={styles.more} data-side="right" onClick={() => step(1)} aria-label="Who stands further right"><ChevronRight aria-hidden="true" /></button>}
      </div>
      {children}
    </section>
  );
}

const SAYS = { 'get-in': 'Get in', dress: 'Change outfit', open: 'Show the clock', nudge: 'Nudge', cheer: 'Cheer' } as const;
const LOOKS = { 'get-in': undefined, dress: 'soft', open: 'blue', nudge: 'yellow', cheer: 'soft', join: 'blue' } as const;
function Thing({ thing, person, mine, busy, onThing }: { thing: OneThing; person: TodayPerson; mine: boolean; busy: boolean; onThing: (thing: Pressed, person: TodayPerson, at: HTMLElement) => void }) {
  if (!thing) return null;
  if (thing.kind === 'said') return <span className={styles.said}>{thing.text}</span>;
  const label = thing.kind === 'join' ? `Join ${thing.many ? 'them' : person.name}` : SAYS[thing.kind];
  return (
    <button
      type="button" className={button.button} data-size="small" data-kind={LOOKS[thing.kind]} disabled={busy} aria-haspopup={thing.kind === 'nudge' || thing.kind === 'get-in' ? 'menu' : undefined}
      aria-label={mine || thing.kind === 'join' ? undefined : `${label} ${person.name}`} onClick={(event) => onThing(thing, person, event.currentTarget)}
    >{label}</button>
  );
}

/** Scrolls the row, starts with me in the middle, and knows on which side it goes on. */
function useSideways(count: number, mine: number) {
  const row = useRef<HTMLDivElement>(null);
  const [edge, setEdge] = useState({ left: false, right: false });
  const look = useCallback(() => {
    const box = row.current;
    if (!box) return;
    const next = { left: box.scrollLeft > 8, right: box.scrollLeft + box.clientWidth < box.scrollWidth - 8 };
    setEdge((now) => (now.left === next.left && now.right === next.right ? now : next));
  }, []);
  useEffect(() => {
    const box = row.current!;
    box.scrollLeft = ((mine + 0.5) / count) * box.scrollWidth - box.clientWidth / 2;
    const watch = new ResizeObserver(look);
    watch.observe(box);
    box.addEventListener('scroll', look, { passive: true });
    return () => { watch.disconnect(); box.removeEventListener('scroll', look); };
  }, [count, mine, look]);
  const step = (side: number) => row.current?.scrollBy({ left: side * row.current.clientWidth * 0.7, behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  return { row, edge, step };
}
