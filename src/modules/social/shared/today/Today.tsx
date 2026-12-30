'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, Flame, Link2, Search, UserPlus } from 'lucide-react';
import { PaperMenu, type MenuItem } from '@/src/client/components/ui/PaperMenu';
import type { Today as Data, TodayPerson } from '../cards';
import { allOf, headline } from '../photo';
import { useSharePhoto } from '../picture/BigPrint';
import { DressStage } from '../stage/DressStage';
import { creationSignInUrl } from '@/src/modules/auth-user/shared/auth/returnTo';
import { SOCIAL_PATH } from '@/src/modules/messaging/shared/chat';
import { bloom, toss, wobble } from '@/src/client/feel/bursts';
import { useAct } from '../useSocial';
import { useShareLink } from '../useShareLink';
import button from '../people-ui/Button.module.css';
import { OPEN_ROOMS } from '@/src/modules/studyroom/shared/studyroom/openRooms';
import { useOpenRooms } from '@/src/modules/studyroom/shared/studyroom/useOpenRooms';
import { todayQuery } from './api';
import { Bones } from './Bones';
import { MySheet } from './MySheet';
import { StudyRooms } from './StudyDoors';
import { Below } from './Below';
import { TodayPhoto } from './TodayPhoto';
import { callMe } from './who';
import styles from './Today.module.css';

const LINES = 3;
type Props = { onOpenPerson: (userId: string) => void; onOpenChat: (chatId: string) => void; onBack?: () => void };
type Open = { kind: 'streak' } | { kind: 'dress' } | { kind: 'nudge'; at: HTMLElement; person: TodayPerson; from: number } | null;

/** The front of the social page: today's photo, and the study rooms under it. */
export function Today({ onOpenPerson, onOpenChat, onBack }: Props) {
  const { data, isError, refetch, isFetching } = useQuery({ ...todayQuery, refetchInterval: 60_000 });
  const client = useQueryClient();
  const router = useRouter();
  const { act, busy } = useAct();
  const rooms = useOpenRooms();
  const share = useSharePhoto();
  const [open, setOpen] = useState<Open>(null);
  const close = () => setOpen(null);

  if (!data) {
    if (!isError) return <Bones />;
    return (
      <div className={styles.page}>
        <div className={styles.trouble} role="alert"><h1>Your friends didn’t load</h1><button type="button" className={button.button} disabled={isFetching} onClick={() => void refetch()}>Try again</button></div>
      </div>
    );
  }

  const { me, people, outside } = data;
  const alone = people.length === 1 && outside.length === 0;
  const crowd = people.map((one) => ({ ...one, name: callMe(one, me.id), done: one.in }));
  const everybody = crowd.length > 1 && crowd.every(({ done }) => done);
  const [plain, loud] = headline(crowd, me);
  /** Where most people are, or the first one when they are all empty. */
  const busiest = [...OPEN_ROOMS].sort((a, b) => (rooms.find(({ slug }) => slug === b.slug)?.here ?? 0) - (rooms.find(({ slug }) => slug === a.slug)?.here ?? 0))[0];

  /** Shows it before the server answers, and takes it back when that goes wrong. */
  const mark = async (id: string, change: Partial<TodayPerson>, doing: ReturnType<typeof act>) => {
    const before = client.getQueryData<Data>(todayQuery.queryKey);
    client.setQueryData<Data>(todayQuery.queryKey, (now) => now && { ...now, people: now.people.map((one) => (one.id === id ? { ...one, ...change } : one)), outside: now.outside.map((one) => (one.id === id ? { ...one, ...change } : one)) });
    if (!(await doing)) client.setQueryData(todayQuery.queryKey, before);
  };
  const figure = (id: string) => document.querySelector<HTMLElement>(`[data-person="${CSS.escape(id)}"]`);
  /** The flowers go from the button to whoever gets them. */
  const flowers = (id: string, from: HTMLElement) => {
    const to = figure(id)?.getBoundingClientRect();
    if (to?.width) { const at = { x: to.x + to.width / 2, y: to.y + to.height * 0.45 }; toss('💐', from.getBoundingClientRect(), at, () => { bloom('💐', at.x, at.y); wobble(figure(id)); }); }
  };
  const nudges = (person: TodayPerson, from: number, at: HTMLElement): MenuItem[] => {
    const all = person.lines;
    const now = Array.from({ length: Math.min(LINES, all.length) }, (_, index) => all[(from + index) % all.length]);
    return [
      ...now.map((line) => ({ label: line, onPick: () => { wobble(figure(person.id)); void mark(person.id, { nudged: true }, act({ action: 'nudge', userId: person.id, line })); } })),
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
          data={data} everybody={everybody} alone={alone} busy={busy}
          onPerson={(id) => (id === me.id ? setOpen({ kind: 'dress' }) : onOpenPerson(id))}
          onThing={(thing, person, at) => {
            if (thing.kind === 'join') router.push(`/studyroom/${thing.room.slug}`);
            else if (thing.kind === 'get-in') router.push(`/studyroom/${busiest.slug}`);
            else if (thing.kind === 'cheer') { flowers(person.id, at); void mark(person.id, { cheered: true }, act({ action: 'cheer', userId: person.id }, true)); }
            else if (thing.kind === 'nudge') setOpen({ kind: 'nudge', at, person, from: 0 });
            else setOpen({ kind: 'dress' });
          }}
        >
          {alone && <Alone code={me.code} guest={me.guest} />}
        </TodayPhoto>

        <StudyRooms />
        <Below data={data} onOpenChat={onOpenChat} onOpenPerson={onOpenPerson} onNudge={(person, at) => setOpen({ kind: 'nudge', at, person, from: 0 })} />
      </div>

      {open?.kind === 'streak' && <MySheet me={me} act={act} busy={busy} onClose={close} />}
      {open?.kind === 'dress' && <DressStage me={me} act={act} busy={busy} onClose={close} />}
      {open?.kind === 'nudge' && <PaperMenu key={open.from} at={open.at} label={`Nudge ${open.person.name}`} top={<p className={styles.menuTitle}>Nudge {open.person.name} with</p>} items={nudges(open.person, open.from, open.at)} onClose={close} />}
    </div>
  );
}

/** Nobody here yet: what the two pencil places next to me are for. */
function Alone({ code, guest }: { code: string; guest: boolean }) {
  const share = useShareLink(code);
  return (
    <div className={styles.alone}>
      <p>One photo a day with your friends. Study for ten minutes and you’re in it, in colour. Until then you’re a sketch.</p>
      {guest ? <Link href={creationSignInUrl(SOCIAL_PATH)} className={button.button}>Make an account</Link>
        : <button type="button" className={button.button} onClick={share}><Link2 aria-hidden="true" />Invite a friend</button>}
      {!guest && <Link href="/people" className={button.button} data-kind="soft"><Search aria-hidden="true" />Find people</Link>}
    </div>
  );
}
