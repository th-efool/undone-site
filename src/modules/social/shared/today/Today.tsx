'use client';

import { useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, Flame, Link2, Search, UserPlus } from 'lucide-react';
import { PaperMenu, type MenuItem } from '@/src/client/components/ui/PaperMenu';
import { PaperSheet, paper } from '@/src/client/components/ui/PaperSheet/PaperSheet';
import { creationSignInUrl } from '@/src/modules/auth-user/shared/auth/returnTo';
import { SOCIAL_PATH } from '@/src/modules/messaging/shared/chat';
import type { Running, Today as Data, TodayPerson, TogetherAction } from '../cards';
import { allOf, headline } from '../photo';
import { sceneOf } from '../picture/Crowd';
import { useSharePhoto } from '../picture/BigPrint';
import { DressStage } from '../stage/DressStage';
import { useAct } from '../useSocial';
import { useShareLink } from '../useShareLink';
import button from '../people-ui/Button.module.css';
import { AfterClock, type Finished } from './AfterClock';
import { CLOCK_PATH, TODAY_PATH, todayQuery, useMyClock, useTogether } from './api';
import { Bones } from './Bones';
import { Clock } from './Clock';
import { MySheet } from './MySheet';
import { PushOffer } from './PushOffer';
import { StartBar, type Start, type With } from './StartBar';
import { Below } from './Below';
import { TodayPhoto } from './TodayPhoto';
import { MyClockBar } from './MyClockBar';
import { ready, walk } from './walk';
import { serverNow } from './time';
import { callMe, elsewhere } from './who';
import styles from './Today.module.css';

const LINES = 3;
type Props = { onOpenPerson: (userId: string) => void; onOpenChat: (chatId: string) => void; onBack?: () => void };
type Open = { kind: 'streak' } | { kind: 'dress' } | { kind: 'account' } | { kind: 'nudge'; at: HTMLElement; person: TodayPerson; from: number } | { kind: 'get-in'; at: HTMLElement } | null;

/** The front of the social page: today's photo, and my clock in its place while one runs. */
export function Today({ onOpenPerson, onOpenChat, onBack }: Props) {
  const asked = useSearchParams().get('clock') !== null;
  const [open, setOpen] = useState(asked);
  const [was, setWas] = useState(asked);
  const [finished, setFinished] = useState<Finished | null>(null);
  const { clock, isPending } = useMyClock(open);
  const { data } = useQuery(todayQuery);
  // Back, Forward and links from elsewhere.
  if (was !== asked) { setWas(asked); setOpen(asked); if (!asked) setFinished(null); }

  const show = (on: boolean, done: Finished | null = null) => {
    walk(() => { setOpen(on); setFinished(done); });
    // Back leads from my clock to the photo, but not from the photo to a clock I have left.
    if (on && !asked) window.history.pushState(null, '', CLOCK_PATH);
    else if (!on && asked) window.history.replaceState(null, '', TODAY_PATH);
  };
  const enter = async (running: Running) => { await ready(sceneOf(running.place)); show(true); };

  if (open && finished) return <AfterClock finished={finished} today={data} onToday={() => show(false)} onOpenChat={onOpenChat} />;
  if (open && clock) return <Clock clock={clock} today={data} onToday={() => show(false)} onOpenChat={onOpenChat} onFinished={(done) => show(true, done)} />;
  if (open && isPending) return <Bones clock />;
  return <Board clock={clock} onEnter={enter} onOpenPerson={onOpenPerson} onBack={onBack} onOpenChat={onOpenChat} />;
}

function Board({ clock, onEnter, onOpenPerson, onOpenChat, onBack }: Props & { clock: Running | null; onEnter: (running: Running) => Promise<void> }) {
  const { data, isError, refetch, isFetching } = useQuery({ ...todayQuery, refetchInterval: 60_000 });
  const client = useQueryClient();
  const router = useRouter();
  const { act, busy } = useAct();
  const { run, busy: starting } = useTogether();
  const share = useSharePhoto();
  const [open, setOpen] = useState<Open>(null);
  const field = useRef<HTMLInputElement>(null);
  const close = () => setOpen(null);

  if (!data) {
    if (!isError) return <Bones />;
    return (
      <div className={styles.page}>
        <div className={styles.trouble} role="alert"><h1>Your friends didn’t load</h1><button type="button" className={button.button} disabled={isFetching} onClick={() => void refetch()}>Try again</button></div>
      </div>
    );
  }

  const { me, people, outside, groups } = data;
  const alone = people.length === 1 && outside.length === 0;
  const crowd = people.map((one) => ({ ...one, name: callMe(one, me.id), done: one.in }));
  const everybody = crowd.length > 1 && crowd.every(({ done }) => done);
  const [plain, loud] = headline(crowd, me);
  const friends = [...people, ...outside].filter(({ id }) => id !== me.id);
  const options: With[] = [...friends.map(({ id, name, image }) => ({ userId: id, name, image })), ...groups.filter(({ total }) => total > 2).map(({ chatId, title }) => ({ chatId, name: title }))];

  /** Shows it before the server answers, and takes it back when that goes wrong. */
  const mark = async (id: string, change: Partial<TodayPerson>, doing: ReturnType<typeof act>) => {
    const before = client.getQueryData<Data>(todayQuery.queryKey);
    client.setQueryData<Data>(todayQuery.queryKey, (now) => now && { ...now, people: now.people.map((one) => (one.id === id ? { ...one, ...change } : one)), outside: now.outside.map((one) => (one.id === id ? { ...one, ...change } : one)) });
    if (!(await doing)) client.setQueryData(todayQuery.queryKey, before);
  };
  const begin = async (action: TogetherAction) => { const running = await run(action); if (running) await onEnter(running); };
  const start = (action: Start) => { if (me.guest) setOpen({ kind: 'account' }); else void begin(action); };
  const nudges = (person: TodayPerson, from: number, at: HTMLElement): MenuItem[] => {
    const all = person.lines;
    const now = Array.from({ length: Math.min(LINES, all.length) }, (_, index) => all[(from + index) % all.length]);
    return [
      ...now.map((line) => ({ label: line, onPick: () => void mark(person.id, { nudged: true }, act({ action: 'nudge', userId: person.id, line })) })),
      ...(all.length > LINES ? ['line' as const, { label: 'Something else', onPick: () => setOpen({ kind: 'nudge', at, person, from: from + LINES }) }] : []),
    ];
  };

  return (
    <div className={styles.page} data-all={everybody || undefined}>
      <div className={styles.board}>
        <header className={styles.head}>
          {onBack && <button type="button" className={styles.back} onClick={onBack} aria-label="Back to your chats"><ArrowLeft aria-hidden="true" /></button>}
          <h1>{alone ? <>There’s room <em>next to you</em></> : <>{plain} <em>{loud}</em></>}</h1>
          <div className={styles.tools}>
            {everybody && <button type="button" className={button.button} data-kind="yellow" onClick={() => share({ place: data.place, people, me: people.findIndex(({ id }) => id === me.id), caption: `${allOf(crowd.length)} of us, ${new Date().toLocaleDateString('en', { weekday: 'long' })}`.replace(/^./, (first) => first.toUpperCase()) })}>Share the photo</button>}
            <button type="button" className={styles.streak} data-off={me.streak === 0 || undefined} onClick={() => setOpen({ kind: 'streak' })} aria-label={me.lost ? `Your ${me.lost.streak} days are waiting` : me.streak ? `${me.streak} days in a row. Your streak and goal` : 'Your streak and goal'}>
              <Flame aria-hidden="true" />{me.lost ? `Get ${me.lost.streak} back` : me.streak || 'Goal'}
            </button>
            {!alone && <Link href="/people" className={styles.add}><UserPlus aria-hidden="true" /><span>Add a friend</span></Link>}
          </div>
        </header>

        <TodayPhoto
          data={data} everybody={everybody} alone={alone} busy={busy || starting}
          onPerson={(id) => (id === me.id ? setOpen({ kind: 'dress' }) : onOpenPerson(id))}
          onThing={(thing, person, at) => {
            if (thing.kind === 'join') void begin({ action: 'join', id: thing.clock.id });
            else if (thing.kind === 'open' && clock) void onEnter(clock);
            else if (thing.kind === 'cheer') void mark(person.id, { cheered: true }, act({ action: 'cheer', userId: person.id }, true));
            else if (thing.kind === 'nudge') setOpen({ kind: 'nudge', at, person, from: 0 });
            else if (thing.kind === 'get-in') setOpen({ kind: 'get-in', at });
            else setOpen({ kind: 'dress' });
          }}
        >
          {alone && <Alone code={me.code} guest={me.guest} />}
        </TodayPhoto>

        {clock ? <MyClockBar clock={clock} me={me.id} onOpen={() => void onEnter(clock)} /> : <StartBar options={me.guest ? [] : options} busy={starting} field={field} onStart={start} />}
        {elsewhere(data, serverNow()).map((one) => <MyClockBar key={one.id} clock={one} me={me.id} busy={starting} onOpen={() => void begin({ action: 'join', id: one.id })} />)}
        <Below data={data} onOpenChat={onOpenChat} onOpenPerson={onOpenPerson} onNudge={(person, at) => setOpen({ kind: 'nudge', at, person, from: 0 })} />
        {!alone && !me.guest && <PushOffer />}
      </div>

      {open?.kind === 'streak' && <MySheet me={me} act={act} busy={busy} onClose={close} />}
      {open?.kind === 'dress' && <DressStage me={me} act={act} busy={busy} onClose={close} />}
      {open?.kind === 'nudge' && <PaperMenu key={open.from} at={open.at} label={`Nudge ${open.person.name}`} top={<p className={styles.menuTitle}>Nudge {open.person.name} with</p>} items={nudges(open.person, open.from, open.at)} onClose={close} />}
      {open?.kind === 'get-in' && (
        <PaperMenu at={open.at} label="Get in the photo" top={<p className={styles.menuTitle}>Two ways in</p>} onClose={close} items={[
          { label: 'Do something for ten minutes', onPick: () => field.current?.focus() },
          { label: 'Open my feed', note: `${me.left} piece${me.left === 1 ? '' : 's'}`, onPick: () => router.push('/play') },
        ]} />
      )}
      {open?.kind === 'account' && (
        <PaperSheet title="Make an account to do this with friends" size="medium" onClose={close} footer={<Link href={creationSignInUrl(SOCIAL_PATH)} className={paper.main}>Make an account</Link>}>
          <p className={paper.lead}>The guest account is shared, so nobody would know it’s you.</p>
        </PaperSheet>
      )}
    </div>
  );
}

/** Nobody here yet: what the two pencil places next to me are for. */
function Alone({ code, guest }: { code: string; guest: boolean }) {
  const share = useShareLink(code);
  return (
    <div className={styles.alone}>
      <p>One photo a day with your friends. Do anything for ten minutes and you’re in it, in colour. Until then you’re a sketch.</p>
      {guest ? <Link href={creationSignInUrl(SOCIAL_PATH)} className={button.button}>Make an account</Link>
        : <button type="button" className={button.button} onClick={share}><Link2 aria-hidden="true" />Invite a friend</button>}
      {!guest && <Link href="/people" className={button.button} data-kind="soft"><Search aria-hidden="true" />Find people</Link>}
    </div>
  );
}
