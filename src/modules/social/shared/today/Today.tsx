'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useInfiniteQuery, useQuery, useQueryClient, type InfiniteData } from '@tanstack/react-query';
import { ArrowLeft, Check, DoorOpen, Flame, Hand, HeartHandshake, Link2, MessageCircle, Pointer, Search, Target, Undo2, UserMinus, UserPlus, UserRound, X } from 'lucide-react';
import { PaperMenu, type MenuItem } from '@/src/client/components/ui/PaperMenu';
import { CarryTray } from '@/src/client/feel/carry';
import { cheer as burst, hop, wobble } from '@/src/client/feel/bursts';
import { useToast } from '@/src/client/hooks/useToast';
import { creationSignInUrl } from '@/src/modules/auth-user/shared/auth/returnTo';
import { SOCIAL_PATH } from '@/src/modules/messaging/shared/chat';
import type { Feed as FeedPage, Today as Data, TodayFriend, TodayPerson } from '../cards';
import type { SocialAction } from '../contracts';
import { shareStage } from '../creature/share';
import type { Deed } from '../moments/engine';
import { MomentView } from '../moments/MomentView';
import { recall, remember } from '../moments/store';
import { useMoment } from '../moments/useMoment';
import { gradeName, numeral } from '../grades';
import { pageOf } from '../people-ui/api';
import button from '../people-ui/Button.module.css';
import { SECONDS_PER_PIECE } from '../rules';
import { allOf, headline, listOf } from '../stage';
import { useAct, useSend } from '../useSocial';
import { useShareLink } from '../useShareLink';
import { Bracelets, Groups, Shelf } from './Around';
import { Bones } from './Bones';
import { BraceletSheet } from './BraceletSheet';
import { Chips } from './Chips';
import { CreatureSheet } from './CreatureSheet';
import { Feed, feedQuery } from './Feed';
import { GradesSheet } from './GradesSheet';
import { HelloSheet } from './HelloSheet';
import { MySheet } from './MySheet';
import { PartnerSheet } from './PartnerSheet';
import { useAskForPush } from './PushOffer';
import { Stage } from './Stage';
import { StudyRooms } from './StudyDoors';
import { Tray, type TrayState } from './Tray';
import { todayQuery } from './api';
import { figureOf } from './lift';
import { useArrivals } from './useArrivals';
import { useLater } from './useLater';
import { linesFor, touchOf, touchWords } from './who';
import styles from './Today.module.css';

type Props = { onOpenPerson: (userId: string) => void; onOpenChat: (chatId: string) => void; onBack?: () => void };
type Open = { kind: 'streak' | 'creature' | 'partner' | 'grades' } | { kind: 'hello'; ids: string[] } | { kind: 'one'; at: HTMLElement; person: TodayPerson } | { kind: 'bracelet'; id: string } | { kind: 'friend'; at: HTMLElement; friend: TodayFriend } | null;
const NOBODY: string[] = [];
const MINUTES_PER_PIECE = SECONDS_PER_PIECE / 60;

/** The front of the social page: me and my partners, what we make together, and the friends around us. */
export function Today(props: Props) {
  const { data, isError, refetch, isFetching } = useQuery({ ...todayQuery, refetchInterval: 60_000 });
  if (data) return <Loaded data={data} {...props} />;
  if (!isError) return <Bones />;
  return (
    <div className={styles.page}>
      <div className={styles.trouble} role="alert"><h1>Your friends didn’t load</h1><button type="button" className={button.button} disabled={isFetching} onClick={() => void refetch()}>Try again</button></div>
    </div>
  );
}

function Loaded({ data, onOpenPerson, onOpenChat, onBack }: Props & { data: Data }) {
  const client = useQueryClient();
  const router = useRouter();
  const toast = useToast();
  const { act, busy } = useAct();
  const send = useSend();
  const wait = useLater();
  const [open, setOpen] = useState<Open>(null);
  const [tray, setTray] = useState<TrayState>(null);
  const close = () => setOpen(null);

  const { me, friends } = data;
  // Somebody on their way off the stage is gone from it at once, and back with Undo.
  const people = tray?.kind === 'off' ? data.people.filter(({ id }) => id !== tray.id) : data.people;
  const stage = { ...data, people };
  const mine = data.people[0];
  const waiting = friends.filter(({ state }) => state !== 'none');
  const around = friends.filter(({ state }) => state === 'none');
  const alone = people.length === 1 && friends.length === 0;
  const everybody = people.length > 1 && people.every((one) => one.in);
  const [plain, loud] = headline(people, me.id);
  const arrived = useArrivals(data.people.filter((one) => one.in).map(({ id }) => id));
  const whole = me.goal * MINUTES_PER_PIECE;
  const company = mine.room ? undefined : people.find((one) => one.room);

  const patch = (change: (now: Data) => Data) => client.setQueryData<Data>(todayQuery.queryKey, (now) => now && change(now));
  /** Shows it before the server answers; whatever did not work comes back with the next look. */
  const mark = (id: string, change: Partial<TodayPerson & TodayFriend>) => patch((now) => ({ ...now, people: now.people.map((one) => (one.id === id ? { ...one, ...change } : one)), friends: now.friends.map((one) => (one.id === id ? { ...one, ...change } : one)) }));
  /** Only this one may clear it: a later one stays. */
  const said = (text: string) => {
    const next = { kind: 'said' as const, text };
    setTray(next);
    window.setTimeout(() => setTray((now) => (now === next ? null : now)), 5000);
  };

  // Everything that waits for its Undo.
  const nudging = tray?.kind === 'nudge' ? tray : null;
  const picked = nudging ? people.filter(({ id }) => nudging.ids.includes(id)) : [];
  const lines = linesFor(picked);
  const nudge = (ids: string[], turn: number) => {
    if (!ids.length) { wait.cancel(); setTray(null); return; }
    const to = data.people.filter(({ id }) => ids.includes(id));
    const shared = linesFor(to);
    setTray({ kind: 'nudge', ids, turn });
    wait.later(() => {
      setTray((now) => (now?.kind === 'nudge' ? null : now));
      ids.forEach((id) => mark(id, { nudged: true, lines: [] }));
      hop(figureOf(me.id));
      void send(to.map((one): SocialAction => ({ action: 'nudge', userId: one.id, line: shared.length ? shared[turn % shared.length] : one.lines[0] })), `${listOf(to.map(({ name }) => name))} ${to.length > 1 ? 'have' : 'has'} your nudge.`);
    }, nudging !== null);
  };
  const off = (person: TodayPerson) => {
    close();
    wait.later(() => {
      setTray((now) => (now?.kind === 'off' ? null : now));
      patch((now) => ({ ...now, people: now.people.filter(({ id }) => id !== person.id) }));
      void send([{ action: 'partner', userId: person.id, on: false }]);
    });
    setTray({ kind: 'off', id: person.id, name: person.name });
  };

  // Escape takes back what waits, like Undo does.
  const waits = tray?.kind === 'nudge' || tray?.kind === 'off';
  useEffect(() => {
    if (!waits || open) return undefined;
    const undo = (event: KeyboardEvent) => { if (event.key === 'Escape' && !event.defaultPrevented && !document.documentElement.hasAttribute('data-carrying')) { wait.cancel(); setTray(null); } };
    window.addEventListener('keydown', undo);
    return () => window.removeEventListener('keydown', undo);
  }, [waits, open, wait]);

  const highFive = async (id: string, name: string, from: Element | null) => {
    if (from) burst(from);
    hop(figureOf(id));
    hop(figureOf(me.id));
    mark(id, { cheered: true });
    if (await act({ action: 'cheer', userId: id }, true)) said(me.done && people.some((one) => one.id === id && one.in) ? `High five. Today’s bead with ${name} is a flower now.` : `${name} has your high five.`);
  };
  const touch = (person: TodayPerson) => {
    const about = touchOf(person, stage);
    const figure = figureOf(person.id);
    if (about.kind === 'me') return setOpen({ kind: 'creature' });
    if (about.kind === 'join') return router.push(`/studyroom/${about.room.slug}`);
    if (about.kind === 'cheer') return void highFive(person.id, person.name, figure);
    if (about.kind === 'said') { wobble(figure); if (!nudging) said(about.text); return undefined; }
    const ids = nudging?.ids ?? NOBODY;
    if (!ids.includes(person.id)) wobble(figure);
    return nudge(ids.includes(person.id) ? ids.filter((id) => id !== person.id) : [...ids, person.id], nudging?.turn ?? 0);
  };

  const ask = async (chosen: TodayFriend[]) => {
    chosen.forEach(({ id }) => mark(id, { state: 'asked' }));
    await send(chosen.map(({ id }) => ({ action: 'partner', userId: id, on: true })), chosen.some(({ state }) => state === 'asking') ? `You and ${chosen[0].name} are partners now.` : `Asked ${listOf(chosen.map(({ name }) => name))}.`);
  };
  const refuse = (friend: TodayFriend) => { mark(friend.id, { state: 'none' }); void send([{ action: 'partner', userId: friend.id, on: false }]); };
  const menuFor = (friend: TodayFriend): (MenuItem | false)[] => [
    !!friend.room && { label: `Study with ${friend.name}`, icon: DoorOpen, onPick: () => router.push(`/studyroom/${friend.room!.slug}`) },
    !me.guest && friend.state === 'asking' && { label: `Yes, be partners`, icon: Check, onPick: () => void ask([friend]) },
    !me.guest && friend.state === 'asking' && { label: 'Not now', icon: X, onPick: () => refuse(friend) },
    !me.guest && friend.state === 'asked' && { label: 'Take the question back', icon: Undo2, onPick: () => refuse(friend) },
    !me.guest && friend.state === 'none' && !friend.private && { label: 'Ask to be partners', icon: HeartHandshake, onPick: () => void ask([friend]) },
    !me.guest && friend.lines.length > 0 && { label: 'Say hello', icon: Hand, onPick: () => setOpen({ kind: 'hello', ids: [friend.id] }) },
    { label: 'Message', icon: MessageCircle, onPick: () => onOpenPerson(friend.id) },
    { label: 'See their page', icon: UserRound, onPick: () => router.push(pageOf(friend)) },
  ];

  /** The same as touching, carrying and the name, by right-click or the menu key. */
  const menuOf = (person: TodayPerson): (MenuItem | false)[] => {
    const about = touchOf(person, stage);
    return [
      (about.kind === 'nudge' || about.kind === 'cheer' || about.kind === 'join') && { label: touchWords(about, person.name), icon: about.kind === 'nudge' ? Pointer : about.kind === 'join' ? DoorOpen : Hand, onPick: () => touch(person) },
      { label: 'Our bracelet', icon: HeartHandshake, onPick: () => setOpen({ kind: 'bracelet', id: person.id }) },
      { label: 'Message', icon: MessageCircle, onPick: () => onOpenPerson(person.id) },
      { label: 'See their page', icon: UserRound, onPick: () => router.push(pageOf(person)) },
      !me.guest && { label: 'Off the stage', icon: UserMinus, onPick: () => off(person) },
    ];
  };

  // What the page brings up by itself (`moments/`), and what its buttons do: only what the page can do anyway.
  const { data: feed } = useInfiniteQuery(feedQuery);
  const { moment, end } = useMoment(data, feed?.pages[0]?.items, open !== null || tray !== null || !!mine.room);
  const invite = useShareLink(me.code);
  const askForPush = useAskForPush();
  const [rare, setRare] = useState<boolean | null>(null);
  const cheered = (id: string) => client.setQueryData<InfiniteData<FeedPage>>(feedQuery.queryKey, (now) => now && { ...now, pages: now.pages.map((page) => ({ ...page, items: page.items.map((one) => (one.person.id === id && one.cheer === 'yes' ? { ...one, cheer: 'sent' as const } : one)) })) });
  const run = (deed: Deed) => {
    switch (deed.do) {
      case 'act':
        for (const action of deed.actions) {
          if (action.action === 'cheer') { cheered(action.userId); mark(action.userId, { cheered: true }); hop(figureOf(action.userId)); hop(figureOf(me.id)); }
          if (action.action === 'look') mark(me.id, { look: action.look });
          if (action.action === 'nudge') mark(action.userId, { nudged: true, lines: [] });
          if (action.action === 'partner' && !action.on) mark(action.userId, { state: 'none' });
        }
        if (deed.actions.length) void send(deed.actions, deed.say);
        return;
      case 'go': router.push(deed.href); return;
      case 'chat': onOpenPerson(deed.userId); return;
      case 'share': void share(); return;
      case 'invite': void invite(); return;
      case 'push': void askForPush(); return;
      case 'open': setOpen(deed.sheet === 'hello' ? { kind: 'hello', ids: deed.ids } : deed.sheet === 'bracelet' ? { kind: 'bracelet', id: deed.id } : { kind: deed.sheet });
    }
  };
  const answer = (which: 'main' | 'other') => {
    const deed = moment?.[which]?.deed;
    end(which === 'main' || deed ? 'took' : 'closed');
    if (deed) run(deed);
  };


  const share = async () => {
    try {
      if (await shareStage(people.map(({ name }) => name), `${allOf(people.length)} of us, ${new Date().toLocaleDateString('en', { weekday: 'long' })}`.replace(/^./, (first) => first.toUpperCase())) === 'saved') toast.success('Saved to your downloads.');
    } catch (error) {
      if ((error as Error).name !== 'AbortError') toast.error('The picture didn’t come out. Try again.');
    }
  };

  /** The one thing to do now: back to where I sit, next to whoever studies, or on with my own learning. */
  const go = mine.room ? { label: 'Back to my room', href: `/studyroom/${mine.room.slug}` } : company ? { label: `Study with ${company.name}`, href: `/studyroom/${company.room!.slug}` } : me.done ? null : { label: me.minutes < whole ? 'Keep learning' : 'Start learning', href: '/play' };
  const bracelet = open?.kind === 'bracelet' && data.people.find(({ id }) => id === open.id);
  const greet = open?.kind === 'hello' ? [...data.people, ...friends].filter(({ id, lines: theirs }) => open.ids.includes(id) && theirs.length) : [];

  return (
    <div className={styles.page}>
      <div className={styles.board}>
        <header className={styles.head}>
          {onBack && <button type="button" className={styles.back} onClick={onBack} aria-label="Back to your chats"><ArrowLeft aria-hidden="true" /></button>}
          <h1>{alone ? <>There’s room <em>next to you</em></> : <>{plain} <em>{loud}</em></>}</h1>
          <div className={styles.tools}>
            {everybody && <button type="button" className={button.button} data-kind="yellow" onClick={() => void share()}>Share a picture</button>}
            <button type="button" className={styles.streak} data-off={me.streak === 0 || undefined} onClick={() => setOpen({ kind: 'streak' })} aria-label={me.lost ? `Your ${me.lost.streak} days are waiting` : me.streak ? `${me.streak} days in a row. Your streak and goal` : 'Your streak and goal'}>
              {me.lost || me.streak ? <Flame aria-hidden="true" /> : <Target aria-hidden="true" />}{me.lost ? `Get ${me.lost.streak} back` : me.streak || 'Goal'}
            </button>
            {!me.guest && mine.rank && <button type="button" className={styles.grade} onClick={() => setOpen({ kind: 'grades' })} aria-label={`Grade ${numeral(mine.rank.grade)}, ${gradeName(mine.rank.grade)}. What the grades bring`}><b>{numeral(mine.rank.grade)}</b><span>{gradeName(mine.rank.grade)}</span></button>}
            {!alone && <Link href="/people" className={styles.add}><UserPlus aria-hidden="true" /><span>Find friends</span></Link>}
          </div>
        </header>

        <Stage
          data={stage} waiting={waiting} picked={nudging?.ids ?? NOBODY} arrived={arrived} everybody={everybody} onTouch={touch} onOff={off} onMenu={(person, at) => setOpen({ kind: 'one', person, at })}
          onName={(person) => setOpen(person.id === me.id ? { kind: 'streak' } : { kind: 'bracelet', id: person.id })}
          onWaiting={(friend, at) => setOpen({ kind: 'friend', at, friend })} onAdd={() => setOpen({ kind: 'partner' })}
        />
        <Tray
          tray={tray} names={picked.map(({ name }) => name)} line={lines.length ? lines[(nudging?.turn ?? 0) % lines.length] : null} more={lines.length > 1} go={go} day={{ minutes: me.minutes, share: 1 - me.minutes / whole }}
          onMore={() => nudging && nudge(nudging.ids, nudging.turn + 1)} onUndo={() => { wait.cancel(); setTray(null); }}
        />
        {alone && <Alone code={me.code} guest={me.guest} />}

        <div className={styles.below}>
          <div className={styles.main}>
            <Shelf friends={around} onPick={(friend, at) => setOpen({ kind: 'friend', at, friend })} onAsk={(friend) => { if (!me.guest) void ask([friend]); }} />
            <Bracelets data={stage} onOpen={(person) => setOpen({ kind: 'bracelet', id: person.id })} />
            <Groups data={data} onOpen={onOpenChat} />
            <StudyRooms />
          </div>
          <Feed guest={me.guest} onOpen={(item) => router.push(pageOf(item.person))} onCheer={(item, at) => {
            cheered(item.person.id);
            void highFive(item.person.id, item.person.name, at);
          }} />
        </div>
      </div>
      <CarryTray />
      {moment && <MomentView moment={moment} data={data} onPick={answer} onClose={() => end('closed')} />}

      {open?.kind === 'streak' && <MySheet me={me} act={act} busy={busy} rare={rare ?? recall(me.id, me.memory).rare.on} onRare={(on) => { setRare(on); remember(me.id, (memory) => ({ ...memory, rare: { on, at: Date.now() } })); }} onClose={close} />}
      {open?.kind === 'grades' && mine.rank && <GradesSheet look={mine.look} rank={mine.rank} xp={me.xp} onCreature={() => setOpen({ kind: 'creature' })} onClose={close} />}
      {open?.kind === 'creature' && <CreatureSheet look={mine.look} wears={me.wears} frames={mine.rank?.grade === 7} fresh={!me.dressed} busy={busy || me.guest} onClose={close} onSave={async (look) => { mark(me.id, { look }); close(); await act({ action: 'look', look }, true); hop(figureOf(me.id)); }} />}
      {open?.kind === 'partner' && <PartnerSheet friends={friends} taken={data.people.length - 1 + waiting.filter(({ state }) => state === 'asked').length} onClose={close} onAsk={(chosen) => { close(); void ask(chosen); }} />}
      {greet.length > 0 && open?.kind === 'hello' && <HelloSheet friends={greet} onClose={close} onSend={(to) => {
        close();
        to.forEach(({ id }) => mark(id, { nudged: true, lines: [] }));
        void send(to.map(({ id, line }) => ({ action: 'nudge', userId: id, line })), 'Your hello is on its way.');
      }} />}
      {bracelet && bracelet.bracelet && <BraceletSheet key={bracelet.id} friend={bracelet} me={mine} them={bracelet} bracelet={bracelet.bracelet} onClose={close}
        onWord={me.guest ? undefined : (word) => { mark(bracelet.id, { bracelet: { ...bracelet.bracelet!, word } }); void send([{ action: 'word', userId: bracelet.id, word }]); }}
        onMessage={() => { close(); onOpenPerson(bracelet.id); }} onOff={me.guest ? undefined : () => off(bracelet)} />}
      {open?.kind === 'one' && <PaperMenu at={open.at} label={open.person.name} items={menuOf(open.person)} onClose={() => setOpen((now) => (now?.kind === 'one' ? null : now))} />}
      {open?.kind === 'friend' && <PaperMenu at={open.at} label={open.friend.name} items={menuFor(open.friend)} onClose={() => setOpen((now) => (now?.kind === 'friend' ? null : now))} />}
    </div>
  );
}

/** Nobody here yet. */
function Alone({ code, guest }: { code: string; guest: boolean }) {
  const share = useShareLink(code);
  return (
    <div className={styles.alone}>
      <Chips chips={[{ icon: 'play', text: 'Learn to wake up' }, { icon: 'side', text: 'Bring a friend' }, { icon: 'bead', text: 'Make a bracelet' }]} />
      {guest ? <Link href={creationSignInUrl(SOCIAL_PATH)} className={button.button}>Make an account</Link>
        : <button type="button" className={button.button} onClick={share}><Link2 aria-hidden="true" />Invite a friend</button>}
      {!guest && <Link href="/people" className={button.button} data-kind="soft"><Search aria-hidden="true" />Find people</Link>}
    </div>
  );
}
