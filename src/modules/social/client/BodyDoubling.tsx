'use client';

import { useState } from 'react';
import Link from 'next/link';
import { Flame, UserPlus } from 'lucide-react';
import type { BodyDoubling as Data } from '@/src/modules/social/shared/contracts';
import { Asks } from './Asks';
import { Feats } from './Feats';
import { LearningNow } from './LearningNow';
import { FriendsSheet } from './sheets/FriendsSheet';
import { MySheet } from './sheets/MySheet';
import { PersonSheet, type PersonView } from './sheets/PersonSheet';
import { Today } from './Today';
import { Together } from './Together';
import { useSocial } from './useSocial';
import { useShareLink } from './useShareLink';
import styles from './BodyDoubling.module.css';

type Open = 'me' | 'friends' | { friend: string; view: PersonView } | null;
const listOf = (names: string[]) => (names.length < 3 ? names.join(' and ') : `${names[0]}, ${names[1]} and ${names.length - 2} more`);

/** Learning next to a friend: who is at it right now, how today is going for everybody, shared goals, and what everybody pulled off. */
export function BodyDoubling({ initial }: { initial?: Data }) {
  const { data, failed, retry, act, busy } = useSocial(initial);
  const [open, setOpen] = useState<Open>(null);

  if (!data) {
    return (
      <main className={styles.page}>
        <p className={styles.waiting} role="status">{failed ? <>Your friends didn’t load. <button type="button" className={styles.soft} onClick={retry}>Try again</button></> : 'One moment…'}</p>
      </main>
    );
  }

  const { me, friends } = data;
  const learning = friends.filter((friend) => friend.now || friend.studyRoom);
  const friend = typeof open === 'object' && open ? friends.find(({ id }) => id === open.friend) : undefined;
  const openFriend = (id: string, view: PersonView = 'person') => setOpen({ friend: id, view });

  return (
    <main className={styles.page}>
      <div className={styles.grid} data-alone={friends.length === 0 || undefined}>
        <header className={styles.head}>
          <h1>
            {friends.length === 0 ? <>Learn next to <em>a friend</em></>
              : learning.length ? <>{listOf(learning.map(({ name }) => name))} {learning.length === 1 ? 'is' : 'are'} <em>learning right now</em></>
                : <>Nobody’s learning yet. <em>You go first</em></>}
          </h1>
          <div className={styles.tools}>
            <button type="button" className={styles.streak} data-off={me.streak === 0 || undefined} onClick={() => setOpen('me')} aria-label={me.streak ? `${me.streak} days in a row. Your streak and goal` : 'Your streak and goal'}><Flame aria-hidden="true" />{me.streak || 'Goal'}</button>
            {friends.length > 0 && <button type="button" className={styles.soft} onClick={() => setOpen('friends')}><UserPlus aria-hidden="true" />Add a friend</button>}
          </div>
        </header>

        {friends.length === 0 ? (
          <>
            <Asks data={data} act={act} busy={busy} onOpen={openFriend} />
            <BigInvite data={data} onSearch={() => setOpen('friends')} />
          </>
        ) : (
          <>
            <LearningNow friends={learning} me={me} />
            <div className={styles.side}>
              <Asks data={data} act={act} busy={busy} onOpen={openFriend} />
              <Today me={me} friends={friends} act={act} busy={busy} onOpen={openFriend} onMe={() => setOpen('me')} />
              <Together data={data} act={act} busy={busy} onOpen={openFriend} />
            </div>
            <Feats feats={data.feats} friends={friends} act={act} busy={busy} />
          </>
        )}
      </div>

      {open === 'me' && <MySheet me={me} act={act} busy={busy} onClose={() => setOpen(null)} />}
      {open === 'friends' && <FriendsSheet data={data} act={act} busy={busy} onClose={() => setOpen(null)} />}
      {friend && typeof open === 'object' && open && <PersonSheet key={friend.id} friend={friend} data={data} start={open.view} act={act} busy={busy} onClose={() => setOpen(null)} />}
    </main>
  );
}

/** With nobody here yet there is only one thing worth doing. */
function BigInvite({ data, onSearch }: { data: Data; onSearch: () => void }) {
  const share = useShareLink(data.me.code);
  return (
    <section className={styles.invite}>
      <div>
        <h2>It’s easier when somebody else is at it too.</h2>
        <p>Send a friend your link. You’ll see when they’re learning, sit down next to them, and keep each other going.</p>
        <button type="button" className={styles.go} onClick={share}>Invite a friend</button>
        {!data.me.guest && <button type="button" className={styles.soft} onClick={onSearch}>They’re already on Undone</button>}
      </div>
      {/* eslint-disable-next-line @next/next/no-img-element -- a fixed picture of the site's own */}
      <img src="/images/landing/coffee-break.webp" alt="" />
      <Link href="/play" className={styles.alone}>Learn on my own for now</Link>
    </section>
  );
}
