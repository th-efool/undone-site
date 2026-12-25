'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useQuery } from '@tanstack/react-query';
import { PaperMenu, type MenuItem } from '@/src/client/components/ui/PaperMenu';
import { EventButton } from '@/src/modules/studyroom/shared/events/EventButton';
import { eventsQuery } from '@/src/modules/studyroom/shared/events/api';
import { dayText, timeText } from '@/src/modules/studyroom/shared/events/times';
import type { SocialCard } from '../cards';
import { CLAIMS } from '../claims';
import type { SocialAction } from '../contracts';
import { ITEMS, thingOf, type Company, type Look } from '../look';
import { EXCUSES } from '../nudges';
import { Confetti } from '../picture/Confetti';
import { Figure } from '../picture/Picture';
import { TogetherPrint } from '../picture/TogetherPrint';
import button from '../people-ui/Button.module.css';
import { CLOCK_PATH, chatTodayQuery, todayQuery, useTogether } from '../today/api';
import { isOver, leftOf, minutesText, useNow } from '../today/time';
import { here, together } from '../today/who';
import { useAct, type Act } from '../useSocial';
import { answersOf, isCard } from './answers';
import { keepTreat, openSheet } from './sheets';
import styles from './SocialCard.module.css';

type Of<K extends SocialCard['card']> = Extract<SocialCard, { card: K }>;
interface About {
  mine: boolean;
  meId: string;
  chatId: string;
  /** The other one of the two; in a group whoever sent it. */
  friend: { id: string; name: string; look?: Look; in: boolean };
  myLook?: Look;
  busy: boolean;
  /** Does it, and shows `then` until the card itself has changed. */
  run: (action: SocialAction, then?: Between) => ReturnType<Act>;
  show: (then: Between) => void;
}
type Props<K extends SocialCard['card']> = About & { card: Of<K> };

/** Something between friends, in their chat. What a card does not know, it does not draw. */
export function SocialCardView({ card, ...rest }: CardProps) {
  if (!isCard(card)) return null;
  return card.card === 'event' ? <Planned card={card} /> : <Known card={card} {...rest} />;
}
interface CardProps { card: unknown; mine: boolean; author: { id: string; name: string }; /** Who the chat is with, when it is with one person. */ friend?: string; meId: string; chatId: string; messageId: string }

type Between = Exclude<SocialCard, { card: 'event' }>;
function Known({ card, mine, author, friend, meId, chatId, messageId }: CardProps & { card: Between }) {
  const [shown, setShown] = useState<{ instead: string; card: Between } | null>(null);
  const { data, isPending } = useQuery(chatTodayQuery(chatId));
  const { act, busy } = useAct();
  const now = shown?.instead === JSON.stringify(card) ? shown.card : card;
  const other = data?.people.find(({ id }) => (mine ? id !== meId : id === author.id));
  const show = (then: Between) => setShown({ instead: JSON.stringify(card), card: then });
  const about: About = {
    mine, meId, chatId, busy,
    friend: { id: other?.id ?? author.id, name: other?.name ?? (mine ? friend ?? 'your friend' : author.name), look: other?.look, in: other?.in ?? true },
    myLook: data?.people.find(({ id }) => id === meId)?.look,
    show,
    run: async (action, then) => {
      if (then) show(then);
      const worked = await act(action, true);
      if (!worked) setShown(null);
      return worked;
    },
  };
  // In a group my own cards wait for a name instead of changing under somebody's eyes.
  return <div className={styles.whole} data-waits={(mine && !friend && isPending) || undefined}><Drawn card={now} author={author} messageId={messageId} {...about} /></div>;
}

function Drawn({ card: now, author, messageId, ...about }: Props<Between['card']> & Pick<CardProps, 'author' | 'messageId'>) {
  const { mine } = about;
  switch (now.card) {
    case 'nudge': return <Nudge card={now} {...about} />;
    case 'cheer': return <Frame tone="yellow" kicker={mine ? `You sent ${about.friend.name} flowers` : `${author.name} sent you flowers`} title={`“${now.line}”`} thing="flowers" />;
    case 'present': return <Present card={now} {...about} />;
    case 'claim': return <Claim card={now} {...about} />;
    case 'promise': return <PromiseCard card={now} {...about} />;
    case 'outfit': return (
      <Frame tone="yellow" kicker={mine ? `You dressed ${about.friend.name}` : `${author.name} picked this for you`} title={ITEMS[now.outfit].name} figure={outfitOn(mine ? about.friend.look : about.myLook, now.outfit)}>
        <p>{mine ? `${about.friend.name} wears it the next day, and keeps it.` : 'You wear it for a day, and it stays yours.'}</p>
      </Frame>
    );
    case 'together': return <Together card={now} messageId={messageId} author={author} {...about} />;
  }
}
const outfitOn = (look: Look | undefined, outfit: Look['outfit']): Look => ({ face: 'bun', place: 'quay', ...look, outfit, company: null });

function Frame({ tone, kicker, title, figure, pencil, thing, joy, children }: {
  tone: 'pink' | 'yellow' | 'blue' | 'sky' | 'white'; kicker: string; title: string; /** Null: somebody will stand here once their look is known. */ figure?: Look | null; pencil?: boolean; thing?: Company | 'flowers' | 'wrapped'; joy?: boolean; children?: React.ReactNode;
}) {
  return (
    <article className={styles.card} data-tone={tone} data-side={figure !== undefined || !!thing || undefined}>
      <small className={styles.kicker}>{kicker}</small>
      <h3 data-long={title.length > 52 || undefined}>{title}</h3>
      {children}
      {figure && <span className={styles.peek} aria-hidden="true"><Figure look={{ ...figure, company: null }} pencil={pencil} /></span>}
      {/* eslint-disable-next-line @next/next/no-img-element -- small fixed pictures of the site's own */}
      {thing && thing !== 'wrapped' && <img className={styles.thing} src={thingOf(thing)} alt="" loading="lazy" draggable={false} />}
      {joy && <span className={styles.joy}><Confetti /></span>}
    </article>
  );
}

const Small = ({ kind, ...props }: { kind?: 'white' | 'yellow' | 'soft' } & React.ButtonHTMLAttributes<HTMLButtonElement>) => <button type="button" className={button.button} data-size="small" data-kind={kind} {...props} />;

/** Something planned in a cohort. Once it is over, called off or not for me, the buttons are gone. */
function Planned({ card: { id, cohortId, title, host, startsAt, off } }: { card: Of<'event'> }) {
  const { data } = useQuery({ ...eventsQuery(cohortId), enabled: !off });
  const event = data?.events.find((one) => one.id === id);
  const now = useNow(60_000);
  return (
    <Frame tone="white" kicker={off ? 'Called off' : `${dayText(startsAt, now)}, ${timeText(startsAt)}`} title={title ?? `Study with ${host}`}>
      {title && <p>with {host}</p>}
      {event && !data!.guest && <footer><EventButton event={event} cohortId={cohortId} now={now} /></footer>}
    </Frame>
  );
}

function Nudge({ card, mine, meId, friend, chatId, busy, run }: Props<'nudge'>) {
  const router = useRouter();
  const [menu, setMenu] = useState<{ at: HTMLElement; items: MenuItem[]; label: string } | null>(null);
  const { came, answer } = card;
  return (
    <Frame tone="pink" kicker={mine ? `You nudged ${friend.name}` : `${friend.name} nudged you`} title={`“${card.line}”`} figure={friend.look ?? null} pencil={!friend.in}>
      {came ? <p>{mine ? `${friend.name} came.` : 'And you came.'}</p> : answer && <p>{mine ? `${friend.name} says` : 'You said'}: “{answer}”</p>}
      {answersOf(card, { mine, meId, now: 0 }).length > 0 && (
        <footer>
          <Small aria-haspopup="menu" onClick={({ currentTarget }) => setMenu({
            at: currentTarget, label: 'Two ways in', items: [
              { label: `Do something with ${friend.name}`, onPick: () => openSheet({ kind: 'together', chatId, name: friend.name }) },
              { label: 'Open my feed', onPick: () => router.push('/play') },
            ],
          })}>I’m coming</Small>
          <Small kind="white" aria-haspopup="menu" disabled={busy} onClick={({ currentTarget }) => setMenu({
            at: currentTarget, label: 'An excuse', items: EXCUSES.map((said, excuse) => ({ label: said, onPick: () => void run({ action: 'excuse', userId: friend.id, excuse }, { ...card, answer: said }) })),
          })}>An excuse…</Small>
        </footer>
      )}
      {menu && <PaperMenu at={menu.at} label={menu.label} items={menu.items} onClose={() => setMenu(null)} />}
    </Frame>
  );
}

function Present({ card, mine, friend, busy, run, show }: Props<'present'>) {
  const router = useRouter();
  const [joy, setJoy] = useState(false);
  const { item, text } = card;
  const own = useQuery({ ...todayQuery, enabled: card.opened && !mine && !!item }).data?.me.own;
  if (card.opened) {
    return (
      <Frame tone="yellow" kicker={mine ? `${friend.name} opened it` : `From ${friend.name}`} title={item ? ITEMS[item].name : text ? `“${text}”` : 'A few words'} thing={item ?? undefined} joy={joy}>
        {item && text && <p>“{text}”</p>}
        {!mine && item && own && own.company !== item && <footer><Small disabled={busy} onClick={() => void run({ action: 'dress', look: { ...own, company: item } })}>Put it next to me</Small></footer>}
      </Frame>
    );
  }
  const open = async () => {
    const answer = await run({ action: 'open', parcelId: card.id });
    if (!answer) return;
    setJoy(true);
    if (answer.inside) show({ ...card, opened: true, ...answer.inside });
  };
  const waits = mine ? `It waits until ${friend.name} is in` : 'It opens when you’re in';
  return (
    <Frame tone="yellow" kicker={mine ? `You left ${friend.name} something` : `${friend.name} left you something`} thing="wrapped" title={card.ready ? (mine ? `${friend.name} can open it now` : 'You’re in, so it opens') : waits}>
      {!mine && <footer>{card.ready ? <Small disabled={busy} onClick={() => void open()}>Open it</Small> : <Small onClick={() => router.push('/play')}>Get in the photo</Small>}</footer>}
      <svg className={styles.wrapped} viewBox="0 0 120 124" aria-hidden="true">
        <path fill="#1f2a8f" d="M12 52h96v64a6 6 0 0 1-6 6H18a6 6 0 0 1-6-6z" /><path fill="#f3c6bd" d="M50 52h20v70H50z" />
        <g><path fill="#08143d" d="M6 34h108a4 4 0 0 1 4 4v16H2V38a4 4 0 0 1 4-4z" /><path fill="#f3c6bd" d="M50 34h20v20H50z" /><path fill="none" stroke="#f3c6bd" strokeWidth="7" strokeLinejoin="round" d="M60 33C48 6 24 6 30 20c4 9 18 12 30 13 12-1 26-4 30-13 6-14-18-14-30 13z" /></g>
      </svg>
    </Frame>
  );
}

function Claim({ card, mine, friend, busy, run }: Props<'claim'>) {
  const { result, text } = card;
  const known = CLAIMS.find((claim) => claim.text === text);
  const guess = (truth: boolean) => void run({ action: 'guess', parcelId: card.id, truth }, known && { ...card, result: { right: truth === known.truth, truth: known.truth, why: known.why } });
  const verdict = result && (mine ? (result.right ? `${friend.name} knew better.` : `${friend.name} fell for it.`) : result.right ? 'You got it.' : `${friend.name} got you.`);
  const facts = result ?? (mine ? known : undefined);
  return (
    <Frame tone="sky" kicker={mine ? `You told ${friend.name}` : `${friend.name} says`} title={text} figure={friend.look ?? null} pencil={!friend.in}>
      {facts && <p role={result ? 'status' : undefined}><b>{verdict ? `${verdict} ` : ''}It’s {facts.truth ? 'true' : 'nonsense'}.</b> {facts.why}</p>}
      {!mine && !result && <footer><Small kind="white" disabled={busy} onClick={() => guess(true)}>True</Small><Small kind="white" disabled={busy} onClick={() => guess(false)}>Nonsense</Small></footer>}
    </Frame>
  );
}

const DAY_MS = 86_400_000;
const DOTS = 7;
function PromiseCard({ card, mine, meId, chatId, friend, busy, run }: Props<'promise'>) {
  const { id, status, title, sides, endsAt } = card;
  const now = useNow(60_000, status === 'ACTIVE');
  const answers = answersOf(card, { mine, meId, now });
  const dress = answers.includes('dress');
  const theirs = sides.find(({ userId }) => userId !== meId)?.userId ?? friend.id;
  useEffect(() => keepTreat(theirs, id, dress), [theirs, id, dress]);
  const days = endsAt ? Math.min(card.days, Math.max(1, Math.ceil((Date.parse(endsAt) - now) / DAY_MS))) : 0;
  const answer = (accept: boolean) => void run({ action: 'answer-pledge', pledgeId: id, accept }, { ...card, status: accept ? 'ACTIVE' : 'ENDED' });
  const kicker = {
    PROPOSED: mine ? `You asked ${friend.name}` : `${friend.name} wants to promise you`,
    ACTIVE: `You and ${friend.name}${days ? `, ${days === 1 ? 'last day' : `${days} days left`}` : ''}`,
    KEPT: 'You both kept it',
    ENDED: endsAt ? 'Not this time. No hard feelings' : 'Not now',
  }[status];
  return (
    <Frame tone={status === 'KEPT' ? 'yellow' : 'white'} kicker={kicker} title={title} figure={dress ? friend.look ?? null : undefined}>
      {(status === 'ACTIVE' || (status === 'ENDED' && endsAt)) && (
        <ul className={styles.sides}>
          {[...sides].sort((a, b) => Number(b.userId === meId) - Number(a.userId === meId)).map(({ userId, done, target }) => (
            <li key={userId}>
              <b>{userId === meId ? 'You' : friend.name}</b>
              <span role="img" aria-label={`${done} of ${target} days`}>
                {target <= DOTS ? Array.from({ length: target }, (_, index) => <i key={index} data-full={index < done || undefined} />) : <i data-bar><i style={{ width: `${Math.min(1, done / target) * 100}%` }} /></i>}
              </span>
            </li>
          ))}
        </ul>
      )}
      {answers.length > 0 && (
        <footer>
          {answers.includes('accept') && <Small disabled={busy} onClick={() => answer(true)}>I’m in</Small>}
          {status === 'PROPOSED' && <Small kind="soft" disabled={busy} onClick={() => answer(false)}>{mine ? 'Take it back' : 'Not now'}</Small>}
          {dress && <Small onClick={() => openSheet({ kind: 'treat', pledgeId: id, chatId, userId: theirs, name: friend.name })}>Dress {friend.name}</Small>}
        </footer>
      )}
    </Frame>
  );
}

function Together({ card, mine, meId, friend, author, messageId }: Props<'together'> & { author: { id: string; name: string }; messageId: string }) {
  const router = useRouter();
  const { run, busy } = useTogether();
  const now = useNow(15_000, !card.over);
  const later = `undone.later.${messageId}`;
  const [no, setNo] = useState(() => typeof window !== 'undefined' && sessionStorage.getItem(later) !== null);
  const seated = here(card);
  if (card.over || isOver(card.endsAt, now) || !seated.length) return <div className={styles.print}><TogetherPrint clock={card} me={meId} /></div>;

  const answers = answersOf(card, { mine, meId, now });
  const sitting = answers.includes('show');
  const others = seated.filter(({ userId }) => userId !== meId);
  const names = together(seated.map(({ userId, name }) => ({ id: userId, name })), meId);
  const starter = card.seats.find(({ userId }) => userId === author.id);
  const doing = (sitting ? seated.find(({ userId }) => userId === meId) : starter)?.doing;
  const left = `${minutesText(leftOf(card.endsAt, now))} to go`;
  const [kicker, title] = sitting
    ? [`${mine ? 'You started' : 'You’re in'}, ${left}`, others.length ? names : `There’s room for ${friend.id === meId ? 'a friend' : friend.name}`]
    : answers.includes('join') && !no ? [`${seated.length > 1 ? `${names} are at it` : `${names} started`}, ${left}`, seated.length > 1 ? 'Room for one more' : 'Keep me company?']
      : [left.replace(/^./, (first) => first.toUpperCase()), `${names} ${seated.length > 1 ? 'are' : 'is'} at it`];
  const join = async () => { if (await run({ action: 'join', id: card.id })) router.push(CLOCK_PATH); };
  return (
    <Frame tone="blue" kicker={kicker} title={title} figure={others[0]?.look ?? friend.look ?? null} pencil={!others.length}>
      {doing && <p>“{doing}”</p>}
      {answers.length > 0 && (
        <footer>
          {sitting ? <Small kind="yellow" onClick={() => router.push(CLOCK_PATH)}>Show the clock</Small> : (
            <>
              <Small kind="yellow" disabled={busy} onClick={() => void join()}>Join {seated.length > 1 ? 'them' : names}</Small>
              {!no && <Small data-ghost onClick={() => { sessionStorage.setItem(later, ''); setNo(true); }}>Not now</Small>}
            </>
          )}
        </footer>
      )}
    </Frame>
  );
}
