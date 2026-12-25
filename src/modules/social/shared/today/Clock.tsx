'use client';

import { useContext, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { ArrowLeft, MessageCircle, Pencil, Volume2, VolumeX } from 'lucide-react';
import { ToastContext } from '@/src/client/components/global/Toast/ToastProvider';
import { TOGETHER, WENT, type Running, type Seat, type Today } from '../cards';
import { sceneOf } from '../picture/Crowd';
import { Figure, walks } from '../picture/Picture';
import button from '../people-ui/Button.module.css';
import type { Finished } from './AfterClock';
import { chatTodayQuery, useTogether } from './api';
import { muted, useMuted } from './bell';
import { clockText, isOver, leftOf, serverNow, stayed, useNow } from './time';
import { useAwake } from './useAwake';
import { LAST_CALL_MS, NOBODY, here, together } from './who';
import styles from './Clock.module.css';

const LAST_MS = 10_000;
/** So many stand in the picture when it is open to everybody: me, and places kept free. */
const PLACES = 3;

/** My clock, full size: a place, everybody standing in it with what they do, and the time. Quiet until it rings, then one question. */
export function Clock({ clock, today, onToday, onOpenChat, onFinished }: { clock: Running; today?: Today; onToday: () => void; onOpenChat: (chatId: string) => void; onFinished: (finished: Finished) => void }) {
  const now = useNow();
  const { run, busy } = useTogether();
  const toasts = useContext(ToastContext);
  const [asking, setAsking] = useState(false);
  const silent = useMuted();
  const { data: chat } = useQuery({ ...chatTodayQuery(clock.chatId ?? ''), enabled: !!clock.chatId });
  const left = leftOf(clock.endsAt, now);
  const over = isOver(clock.endsAt, now);
  const me = today?.me.id ?? clock.seats.find(({ userId }) => userId === clock.hostId)!.userId;
  const seated = here(clock);
  const mine = seated.find(({ userId }) => userId === me);
  const others = seated.filter((seat) => seat !== mine);
  useAwake(!over);
  useTitle(over ? 'It rang' : clockText(left));

  const free = left < LAST_CALL_MS ? [] : clock.chatId
    ? (chat?.people ?? []).filter(({ id }) => !clock.seats.some(({ userId }) => userId === id)).slice(0, Math.max(1, PLACES - seated.length)).map(({ id, name, look }) => ({ id, name, says: 'can still join', look }))
    : NOBODY.slice(0, Math.max(0, PLACES - seated.length)).map(({ id, look }) => ({ id, name: 'Free', says: 'for whoever comes', look }));

  const answer = async (went: Seat['went'] & string) => {
    const wasIn = today?.people.find(({ id }) => id === me)?.in ?? true;
    const done = await run({ action: 'finish', id: clock.id, went });
    if (done) onFinished({ clock: done, me, went, minutes: stayed({ startedAt: clock.startedAt, endsAt: clock.endsAt }, serverNow()), wasIn });
  };
  const leave = async () => {
    onToday();
    if (await run({ action: 'leave', id: clock.id }, () => null) === null) toasts?.addToast({ type: 'info', message: 'You left. Nobody was told.', action: { label: 'Go back', onPick: () => void run({ action: 'join', id: clock.id }) } });
  };

  return (
    <div className={styles.pane} data-scene={clock.place} data-end={!over && left <= LAST_MS ? true : undefined} style={{ backgroundImage: `url(${sceneOf(clock.place)})` }}>
      <nav className={styles.top}>
        <button type="button" onClick={onToday}><ArrowLeft aria-hidden="true" />Today</button>
        {clock.chatId && <button type="button" onClick={() => onOpenChat(clock.chatId!)}><MessageCircle aria-hidden="true" />Chat</button>}
        <button type="button" data-round aria-pressed={silent} aria-label={silent ? 'It ends without a sound. Turn the sound on' : 'It rings softly at the end. Turn the sound off'} onClick={() => muted.set(!silent)}>{silent ? <VolumeX aria-hidden="true" /> : <Volume2 aria-hidden="true" />}</button>
      </nav>

      <section className={styles.middle}>
        {over || asking ? (
          <Question over={over} busy={busy} doing={mine?.doing ?? null} onAnswer={answer} onBack={over ? undefined : () => setAsking(false)} />
        ) : (
          <>
            <h1>{others.length ? together(seated.map(({ userId, name }) => ({ id: userId, name })), me) : clock.chatId && chat ? `You, and room for ${chat.people.length === 2 ? chat.people.find(({ id }) => id !== me)?.name : 'the others'}` : 'You, and room for a friend'}</h1>
            <Digits text={clockText(left)} />
            <p>{left <= LAST_MS ? 'Nearly there' : 'Quiet until it rings'}</p>
          </>
        )}
      </section>

      <ul className={styles.people} style={{ '--count': seated.length + free.length } as React.CSSProperties}>
        {seated.map((seat) => (
          <li key={seat.userId}>
            {seat === mine
              ? <Mine doing={seat.doing} locked={over} onSay={(doing) => void run({ action: 'say', id: clock.id, doing }, (before) => ({ ...before, seats: before.seats.map((one) => (one.userId === me ? { ...one, doing } : one)) }))} />
              : <p className={styles.says}><b>{seat.name}</b><span>{[seat.doing, seat.went && WENT[seat.went].toLowerCase()].filter(Boolean).join(': ') || 'keeps you company'}</span></p>}
            <span className={styles.figure} style={walks(seat.userId)}><Figure look={seat.look} eager /></span>
          </li>
        ))}
        {free.map(({ id, name, says, look }) => (
          <li key={id} data-free>
            <p className={styles.says}><b>{name}</b><span>{says}</span></p>
            <span className={styles.figure} style={walks(id)}><Figure look={look} pencil eager /></span>
          </li>
        ))}
      </ul>

      <footer className={styles.acts} data-hidden={over || asking || undefined}>
        <button type="button" className={button.button} onClick={() => setAsking(true)}>I’m done</button>
        <Link href="/play" className={button.button} data-kind="white">Open my feed</Link>
        <button type="button" className={button.button} data-kind="white" disabled={busy} onClick={() => void leave()}>Leave</button>
      </footer>
    </div>
  );
}

/** Every digit has a place of its own, so that nothing moves but the time. */
function Digits({ text }: { text: string }) {
  return <div className={styles.digits} role="timer" aria-label={`${text} to go`}>{[...text].map((sign, index) => <span key={text.length - index} data-colon={sign === ':' || undefined} aria-hidden="true">{sign}</span>)}</div>;
}

function Question({ over, busy, doing, onAnswer, onBack }: { over: boolean; busy: boolean; doing: string | null; onAnswer: (went: Seat['went'] & string) => void; onBack?: () => void }) {
  const title = useRef<HTMLHeadingElement>(null);
  useEffect(() => title.current?.focus({ preventScroll: true }), []);
  return (
    <div className={styles.question}>
      <h1 ref={title} tabIndex={-1}>{over ? 'Did you get it done?' : 'Done already?'}</h1>
      {doing && <p>“{doing}”</p>}
      <div>
        {(Object.keys(WENT) as (keyof typeof WENT)[]).map((went) => <button key={went} type="button" className={button.button} data-kind={went === 'DONE' ? undefined : 'white'} disabled={busy} onClick={() => onAnswer(went)}>{WENT[went]}</button>)}
        {onBack && <button type="button" className={styles.keep} onClick={onBack}>Keep going</button>}
      </div>
    </div>
  );
}

/** What I am doing, over my head. A tap and I can change it. */
function Mine({ doing, locked, onSay }: { doing: string | null; locked: boolean; onSay: (doing: string) => void }) {
  const [words, setWords] = useState<string | null>(null);
  if (words === null || locked) {
    return (
      <button type="button" className={styles.says} data-mine disabled={locked} onClick={() => setWords(doing ?? '')} aria-label={doing ? `You: ${doing}. Change it` : 'Say what you are doing'}>
        <b>You{!locked && <Pencil aria-hidden="true" />}</b>{(doing || !locked) && <span>{doing ?? 'What are you doing?'}</span>}
      </button>
    );
  }
  const save = () => { setWords(null); if (words.trim() !== (doing ?? '')) onSay(words.trim()); };
  return (
    <form className={styles.says} data-mine onSubmit={(event) => { event.preventDefault(); save(); }}>
      <b>You</b>
      <input value={words} onChange={(event) => setWords(event.target.value)} onBlur={save} onKeyDown={(event) => { if (event.key === 'Escape') { event.stopPropagation(); setWords(null); } }} maxLength={TOGETHER.doing} autoFocus enterKeyHint="done" aria-label="What are you doing?" />
    </form>
  );
}

/** The time in the tab, for whoever works in another one. */
function useTitle(text: string) {
  useEffect(() => {
    const before = document.title;
    return () => { document.title = before; };
  }, []);
  useEffect(() => { document.title = `${text} · Undone`; }, [text]);
}
