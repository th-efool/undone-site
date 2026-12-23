'use client';

import { useState } from 'react';
import Link from 'next/link';
import { Flame, UserPlus } from 'lucide-react';
import type { BodyDoubling as Data } from '@/src/modules/social/shared/contracts';
import { allOf, headline, lineUp } from '@/src/modules/social/shared/photo';
import { Cards, type Show } from './Cards';
import { Confetti } from './photo/Confetti';
import { Photo, Theirs, partnerOf, statusOf } from './photo/Photo';
import { Picture } from './photo/Picture';
import { Prints, useSharePhoto } from './photo/Prints';
import { PushOffer } from './PushOffer';
import { FriendsSheet } from './sheets/FriendsSheet';
import { MySheet } from './sheets/MySheet';
import { DressStage, type Rack } from './stage/DressStage';
import { NudgedStage, OpenedStage, TreatStage } from './stage/GivingStages';
import { PersonStage } from './stage/PersonStage';
import { useSocial } from './useSocial';
import { useShareLink } from './useShareLink';
import styles from './BodyDoubling.module.css';

type Open = Show | { kind: 'me' } | { kind: 'friends' } | { kind: 'dress'; rack?: Rack } | null;

/** One photo a day with your friends. Whoever does their day is in it; the page is that photo and what friends do for each other. */
export function BodyDoubling({ initial }: { initial?: Data }) {
  const { data, failed, retry, act, busy } = useSocial(initial);
  const [open, setOpen] = useState<Open>(null);
  const share = useSharePhoto();

  if (!data) {
    return (
      <main className={styles.page}>
        <p className={styles.waiting} role="status">{failed ? <>Your friends didn’t load. <button type="button" className={styles.soft} onClick={retry}>Try again</button></> : 'One moment…'}</p>
      </main>
    );
  }

  const { me, friends } = data;
  const close = () => setOpen(null);
  const common = { act, busy, onClose: close };
  const crowd = lineUp(me, friends, partnerOf(data)?.friend.person.id ?? null);
  const everybody = crowd.length > 1 && crowd.every(({ done }) => done);
  const [plain, loud] = headline(crowd, me);
  const outside = friends.filter((friend) => !crowd.includes(friend));
  const friend = open && 'id' in open ? friends.find(({ id }) => id === open.id) : undefined;
  const left = open?.kind === 'opened' ? data.left.find(({ id }) => id === open.leftId) : undefined;
  const alone = friends.length === 0;

  return (
    <main className={styles.page} data-all={everybody || undefined}>
      <div className={styles.board}>
        <header className={styles.head}>
          <h1>{alone ? <>There’s room <em>next to you</em></> : <>{plain} <em>{loud}</em></>}</h1>
          {everybody && (
            <div className={styles.party}>
              <button type="button" className={styles.go} data-yellow onClick={() => share({ place: me.look.place, people: crowd, me: crowd.indexOf(me), caption: `${allOf(crowd.length)} of us, ${new Date().toLocaleDateString('en', { weekday: 'long' })}`.replace(/^./, (first) => first.toUpperCase()) })}>Share the photo</button>
              <button type="button" className={styles.go} data-blue onClick={() => setOpen({ kind: 'dress', rack: 'place' })}>Change the place</button>
            </div>
          )}
          <div className={styles.tools}>
            <button type="button" className={styles.streak} data-off={me.streak === 0 || undefined} onClick={() => setOpen({ kind: 'me' })} aria-label={me.streak ? `${me.streak} days in a row. Your streak and goal` : 'Your streak and goal'}><Flame aria-hidden="true" />{me.streak || 'Goal'}</button>
            {!alone && <button type="button" className={styles.soft} onClick={() => setOpen({ kind: 'friends' })}><UserPlus aria-hidden="true" />Add a friend</button>}
          </div>
        </header>

        {alone ? <EmptyPhoto data={data} onSearch={() => setOpen({ kind: 'friends' })} onDress={() => setOpen({ kind: 'dress' })} /> : (
          <Photo data={data} act={act} busy={busy} onOpen={(id, view) => setOpen({ kind: 'friend', id, view })} onDress={() => setOpen({ kind: 'dress' })}>
            {everybody && <Confetti />}
          </Photo>
        )}
        {!alone && !me.done && <Link href="/play" className={`${styles.go} ${styles.getIn}`}>Get in the photo</Link>}

        {(!alone || data.requests.length > 0 || data.notes.length > 0) && <Cards data={data} act={act} busy={busy} onShow={setOpen} onMe={() => setOpen({ kind: 'me' })} />}
        {!alone && !me.guest && <PushOffer />}

        {outside.length > 0 && (
          <section className={styles.outside} aria-labelledby="outside">
            <h2 id="outside">Not in today’s frame</h2>
            <ul>
              {outside.map((one) => (
                <li key={one.id}>
                  <button type="button" onClick={() => setOpen({ kind: 'friend', id: one.id })}><b>{one.name}</b><small suppressHydrationWarning>{statusOf(one)}</small></button>
                  <Theirs friend={one} act={act} busy={busy} onOpen={(id, view) => setOpen({ kind: 'friend', id, view })} />
                </li>
              ))}
            </ul>
          </section>
        )}
        {data.album.length > 0 && !alone && <section className={styles.album} aria-labelledby="album"><h2 id="album">Your photos</h2><Prints prints={data.album} me={me.id} /></section>}
      </div>

      {open?.kind === 'me' && <MySheet me={me} {...common} />}
      {open?.kind === 'friends' && <FriendsSheet data={data} {...common} />}
      {open?.kind === 'dress' && <DressStage me={me} start={open.rack} {...common} />}
      {open?.kind === 'friend' && friend && <PersonStage key={friend.id + open.view} friend={friend} data={data} start={open.view ?? 'person'} {...common} />}
      {open?.kind === 'treat' && friend && <TreatStage friend={friend} pledgeId={open.pledgeId} {...common} />}
      {open?.kind === 'nudged' && friend && <NudgedStage friend={friend} line={open.line} {...common} />}
      {open?.kind === 'opened' && friend && left?.opened && <OpenedStage friend={friend} left={left} me={me} {...common} />}
    </main>
  );
}

/** Nobody here yet: I stand there, and two places next to me are only drawn. */
function EmptyPhoto({ data: { me }, onSearch, onDress }: { data: Data; onSearch: () => void; onDress: () => void }) {
  const share = useShareLink(me.code);
  const spot = (id: string, face: 'bun' | 'parting', outfit: 'coat' | 'raincoat') => ({ id, name: 'Your friend', pencil: true, look: { face, outfit, company: null, place: me.look.place } });
  return (
    <section className={styles.empty}>
      <Picture place={me.look.place} me={1} onPick={(id) => (id === me.id ? onDress() : share())} people={[spot('left', 'bun', 'coat'), { id: me.id, name: 'You', look: me.look }, spot('right', 'parting', 'raincoat')]} />
      <div>
        <h2>One photo a day, with your friends.</h2>
        <p>Whoever learns something today is in it, in colour. Everybody else stays a pencil sketch until they do.</p>
        <button type="button" className={styles.go} onClick={share}>Invite a friend</button>
        {!me.guest && <button type="button" className={styles.soft} onClick={onSearch}>They’re already on Undone</button>}
        <button type="button" className={styles.soft} onClick={onDress}>{me.dressed ? 'Change outfit' : 'Make it you'}</button>
      </div>
    </section>
  );
}
