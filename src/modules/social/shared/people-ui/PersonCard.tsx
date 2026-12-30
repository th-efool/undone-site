'use client';

import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useQuery } from '@tanstack/react-query';
import { ArrowUp } from 'lucide-react';
import { ago } from '../ago';
import { Face } from '../face/Face';
import { Creature } from '../creature/Creature';
import { Frame } from '../creature/Frame';
import { gradeName, numeral } from '../grades';
import type { PersonCard as Card } from '../people';
import { cardQuery, pageOf, writeTo } from './api';
import { FollowButton } from './FollowButton';
import styles from './PersonCard.module.css';

const OPEN_MS = 350;
const CLOSE_MS = 180;
const WIDTH = 320;
/** Roughly how tall a card gets; decides whether it still fits underneath. */
const ROOM = 340;

interface Known { id: string; name: string; username: string | null }

/**
 * Rest on a name or a face and see who it is. Wraps any one element, which keeps doing what it does.
 * With the keyboard: focus opens it, arrow down goes in, Escape closes. Touch opens it only with `tap`, for what does nothing else when pressed.
 */
export function PersonCard({ person, tap = false, children }: { person: Known; tap?: boolean; children: React.ReactNode }) {
  const trigger = useRef<HTMLSpanElement>(null);
  const card = useRef<HTMLDivElement>(null);
  const timer = useRef(0);
  /** Set by the first real movement over the name: a page that shifts under a still pointer opens nothing. */
  const over = useRef(false);
  const [spot, setSpot] = useState<React.CSSProperties | null>(null);

  const later = (ms: number, run: () => void) => { window.clearTimeout(timer.current); timer.current = window.setTimeout(run, ms); };
  const close = () => { window.clearTimeout(timer.current); setSpot(null); };
  const open = (wait = OPEN_MS) => later(wait, () => {
    const box = trigger.current?.firstElementChild?.getBoundingClientRect();
    if (!box) return;
    const below = box.bottom + ROOM < innerHeight || box.top < ROOM;
    setSpot({ left: Math.max(8, Math.min(box.left, innerWidth - WIDTH - 8)), ...(below ? { top: box.bottom + 8 } : { bottom: innerHeight - box.top + 8 }) });
  });
  const leave = () => later(CLOSE_MS, () => { if (!card.current?.contains(document.activeElement)) setSpot(null); });
  const mouse = (event: React.PointerEvent) => event.pointerType === 'mouse';

  useEffect(() => () => window.clearTimeout(timer.current), []);
  useEffect(() => {
    if (!spot) return;
    const away = (event: Event) => { if (!card.current?.contains(event.target as Node) && !(tap && event.type === 'pointerdown' && trigger.current?.contains(event.target as Node))) setSpot(null); };
    const key = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      if (card.current?.contains(document.activeElement)) trigger.current?.querySelector<HTMLElement>('a, button')?.focus();
      setSpot(null);
    };
    window.addEventListener('scroll', away, true);
    window.addEventListener('pointerdown', away, true);
    window.addEventListener('keydown', key);
    return () => { window.removeEventListener('scroll', away, true); window.removeEventListener('pointerdown', away, true); window.removeEventListener('keydown', key); };
  }, [spot, tap]);

  return (
    <span
      ref={trigger} className={styles.trigger}
      onPointerMove={(event) => { if (mouse(event) && !over.current) { over.current = true; open(); } }} onPointerOut={(event) => { if (mouse(event)) { over.current = false; leave(); } }}
      onFocus={(event) => { if (trigger.current?.contains(event.target) && event.target.matches(':focus-visible')) open(); }} onBlur={leave}
      onClick={tap ? () => (spot ? close() : open(0)) : undefined}
      onKeyDown={(event) => { if (event.key === 'ArrowDown' && card.current && !card.current.contains(event.target as Node)) { event.preventDefault(); event.stopPropagation(); card.current.querySelector<HTMLElement>('input, button, a')?.focus(); } }}
    >
      {children}
      {spot && createPortal(
        // A tap inside must not count as a tap on whatever the card belongs to.
        <div ref={card} className={styles.card} style={spot} role="dialog" aria-label={person.name} onClick={(event) => event.stopPropagation()} onPointerMove={(event) => event.stopPropagation()} onPointerOver={(event) => { event.stopPropagation(); window.clearTimeout(timer.current); }}>
          <Inside person={person} onLeave={close} />
        </div>,
        document.body,
      )}
    </span>
  );
}

function Inside({ person, onLeave }: { person: Known; onLeave: () => void }) {
  const { data, error } = useQuery(cardQuery(person.id));
  return (
    <>
      <span className={styles.scene}>
        {data && (data.rank && data.tie !== 'blocked' ? <Frame look={data.look} rank={data.rank} /> : <Creature look={data.look} outline={data.tie === 'blocked'} />)}
      </span>
      <Link href={pageOf(person)} className={styles.name} onClick={onLeave}>{data?.person.fullName ?? person.name}</Link>
      {data?.rank && data.tie !== 'blocked' && <p className={styles.rank}>Grade {numeral(data.rank.grade)}, {gradeName(data.rank.grade)}</p>}
      {data ? <Facts profile={data} onLeave={onLeave} /> : error ? <p>{error.message}</p> : <><div className={styles.wait} /><div className={styles.wait} /></>}
    </>
  );
}

function Facts({ profile: { person, here, mutual, tie, followsMe, asksMe, open, message }, onLeave }: { profile: Card; onLeave: () => void }) {
  const router = useRouter();
  const [text, setText] = useState('');
  return (
    <>
      <p className={styles.sub}>{person.username && `@${person.username}`}<Here here={here} after={!!person.username} /></p>
      <p className={styles.common}>{mutual.total > 0 && <><span>{mutual.people.slice(0, 2).map((one) => <Face key={one.id} person={one} />)}</span>{mutual.total} {mutual.total === 1 ? 'friend' : 'friends'} in common</>}</p>
      {tie !== 'me' && (
        <div className={styles.do}>
          {tie !== 'friends' && <FollowButton person={person} state={{ tie, followsMe, asksMe }} open={open} />}
          {message === 'open' && tie !== 'blocked' && (
            <form className={styles.say} onSubmit={(event) => { event.preventDefault(); if (text.trim()) { onLeave(); router.push(writeTo(person.id, text.trim())); } }}>
              <input value={text} onChange={(event) => setText(event.target.value)} placeholder="Say something" aria-label={`Say something to ${person.name}`} maxLength={1000} />
              <button type="submit" aria-label="Write it" disabled={!text.trim()}><ArrowUp aria-hidden="true" /></button>
            </form>
          )}
        </div>
      )}
    </>
  );
}

/** Whether they are around, when they let me see it. `after`: something stands in front of it on the same line. */
export function Here({ here, after }: { here: Card['here']; after?: boolean }) {
  if (!here?.now && !here?.last) return null;
  return <>{after && ' · '}{here.now ? <><i className={styles.dot} />here now</> : `last here ${ago(here.last!)}`}</>;
}
