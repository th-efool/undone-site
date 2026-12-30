'use client';

import { useContext, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { useRouter } from 'next/navigation';
import { signOut } from 'next-auth/react';
import { useQuery } from '@tanstack/react-query';
import { Ban, Camera, Ellipsis, Eye, Flag, Link2, Pencil, Share, Smile, UserX, X } from 'lucide-react';
import { cheer, hop } from '@/src/client/feel/bursts';
import { CarryTray } from '@/src/client/feel/carry';
import { usePickUp } from '@/src/client/feel/usePickUp';
import { creationSignInUrl } from '@/src/modules/auth-user/shared/auth/returnTo';
import { PaperMenu } from '@/src/client/components/ui/PaperMenu';
import { ToastContext } from '@/src/client/components/global/Toast/ToastProvider';
import { useToast } from '@/src/client/hooks/useToast';
import { badgeOf } from '@/src/modules/social/shared/badges';
import { Face } from '@/src/modules/social/shared/face/Face';
import { Creature } from '@/src/modules/social/shared/creature/Creature';
import { Frame } from '@/src/modules/social/shared/creature/Frame';
import { gradeName, numeral } from '@/src/modules/social/shared/grades';
import { GradeBar, GradesSheet } from '@/src/modules/social/shared/today/GradesSheet';
import type { ListKind, MyProfileSettings, PersonProfile, SeenAs } from '@/src/modules/social/shared/people';
import { pageOf, peopleApi, personQuery } from '@/src/modules/social/shared/people-ui/api';
import button from '@/src/modules/social/shared/people-ui/Button.module.css';
import { FollowButton, MessageButton } from '@/src/modules/social/shared/people-ui/FollowButton';
import { Here } from '@/src/modules/social/shared/people-ui/PersonCard';
import { useTie } from '@/src/modules/social/shared/people-ui/useTie';
import { Collection } from './Collection';
import { EYES } from './eyes';
import { MyCreature } from './MyCreature';
import { PeopleSheet } from './PeopleSheet';
import { PhotoSheet } from './PhotoSheet';
import { PrivacySheet } from './PrivacySheet';
import { AskMe, Badges, Us, Weeks } from './ProfileParts';
import { BlockSheet, ReportSheet } from './Trouble';
import { useMyPage } from './useMyPage';
import { AskSheet, BioSheet, NameSheet, UsernameSheet } from './WordsSheets';
import styles from './Profile.module.css';

type Open =
  | { kind: 'photo' | 'name' | 'username' | 'bio' | 'ask' | 'privacy' | 'creature' | 'grades' | 'block' | 'report' }
  | { kind: 'people'; list: ListKind }
  | { kind: 'badges'; badge?: string }
  | null;

/** Somebody's page: them in their place, what they are proud of, and what the two of you have done. `mine` when it is my own; the shared guest account sees its page and changes nothing. */
export function ProfilePage({ initial, me, mine, as }: { initial: PersonProfile; me: string; mine?: MyProfileSettings; as?: SeenAs }) {
  const { data: profile } = useQuery({ ...personQuery(initial.person.username ?? initial.person.id), initialData: initial, enabled: !as, refetchOnWindowFocus: true });
  return mine && !as ? <Mine profile={profile} me={me} start={mine} /> : <Theirs profile={as ? initial : profile} me={me} as={as} />;
}

/** Copies the address of a page, or hands it to the phone's own share sheet. */
function usePageLink({ person }: PersonProfile) {
  const toast = useToast();
  return async () => {
    const url = `${window.location.origin}${pageOf(person)}`;
    try {
      if (navigator.share && window.matchMedia('(pointer: coarse)').matches) await navigator.share({ title: person.fullName, url });
      else {
        await navigator.clipboard.writeText(url);
        toast.success('Link copied.');
      }
    } catch (error) {
      if ((error as Error).name !== 'AbortError') toast.error(`Copy it yourself: ${url}`, 15_000);
    }
  };
}

function Theirs({ profile, me, as }: { profile: PersonProfile; me: string; as?: SeenAs }) {
  const router = useRouter();
  const [open, setOpen] = useState<Open>(null);
  const [menu, setMenu] = useState<HTMLElement | null>(null);
  const { person, tie, followsMe, asksMe, hidden } = profile;
  const { now, act } = useTie(person, { tie, followsMe, asksMe }, { open: profile.open });
  // What a page shows depends on the tie, so a new one means asking again.
  const { refetch } = useQuery({ ...personQuery(person.username ?? person.id), enabled: false });
  const change = async (...what: Parameters<typeof act>) => { if (await act(...what)) void refetch(); };
  const link = usePageLink(profile);
  const close = () => setOpen(null);

  if (now.tie === 'blocked') {
    return (
      <main className={styles.page}>
        <div className={styles.lone}>
          <Creature look={profile.look} outline />
          <h1>You blocked <em>{person.name}</em></h1>
          <p>They can’t find you, see your page or write to you.</p>
          <div className={styles.acts}><button type="button" className={button.button} onClick={() => void change('unblock')}>Unblock</button></div>
        </div>
      </main>
    );
  }
  return (
    <main className={styles.page}>
      <div className={styles.board}>
        {as && <div className={styles.notice} data-eyes><Eye size={20} aria-hidden="true" /><p>{EYES[as].says}</p><button type="button" className={button.button} data-kind="yellow" data-size="small" onClick={() => router.push(pageOf(person))}>Done</button></div>}
        {now.asksMe && !as && (
          <div className={styles.notice}>
            <Face person={person} /><p><b>{person.name}</b> wants to {now.tie === 'following' ? 'be friends' : 'follow you'}</p>
            <div className={styles.chips}>
              <button type="button" className={button.button} data-size="small" onClick={(event) => { cheer(event.currentTarget); void change('accept', true); }}>Be friends</button>
              {now.tie !== 'following' && <button type="button" className={button.button} data-kind="white" data-size="small" onClick={() => void change('accept')}>Just let them follow</button>}
              <button type="button" className={button.button} data-kind="bare" data-size="small" onClick={() => void change('decline')}>No</button>
            </div>
          </div>
        )}
        <Postcard
          profile={profile} onGrade={() => setOpen({ kind: 'grades' })} onPeople={hidden.includes('people') ? undefined : (list) => setOpen({ kind: 'people', list })}
          acts={now.tie === 'me' ? <span className={styles.acts}><button type="button" className={button.button} onClick={() => void signOut({ redirectTo: creationSignInUrl('/u') })}>Make an account</button></span> : (
            // Through somebody else's eyes the buttons are only there to be seen.
            <span className={styles.acts} inert={!!as}>
              {profile.message !== 'none' && <MessageButton id={person.id} />}
              <FollowButton person={person} state={now} open={profile.open} onChange={() => void refetch()} />
              <button type="button" className={button.button} data-kind="soft" data-round aria-label="More" aria-haspopup="menu" aria-expanded={!!menu} onClick={(event) => setMenu(event.currentTarget)}><Ellipsis aria-hidden="true" /></button>
            </span>
          )}
        />
        <Rest profile={profile} me={me} still={!!as} onBadges={(badge) => setOpen({ kind: 'badges', badge })} />
      </div>

      {menu && (
        <PaperMenu
          at={menu} label={person.name} onClose={() => setMenu(null)}
          items={[
            { label: 'Copy link', icon: Link2, onPick: () => void link() },
            now.followsMe && { label: now.tie === 'friends' ? 'Remove friend' : 'Take off my followers', icon: UserX, onPick: () => void change('remove-follower') },
            'line',
            { label: 'Block…', icon: Ban, danger: true, onPick: () => setOpen({ kind: 'block' }) },
            { label: 'Report…', icon: Flag, danger: true, onPick: () => setOpen({ kind: 'report' }) },
          ]}
        />
      )}
      {open?.kind === 'grades' && profile.rank && <GradesSheet look={profile.look} rank={profile.rank} name={profile.tie === 'me' ? undefined : person.name} xp={profile.xp ?? undefined} onClose={close} />}
      {open?.kind === 'people' && <PeopleSheet person={person} start={open.list} counts={profile.counts} onClose={close} />}
      {open?.kind === 'badges' && profile.badges && <Collection badges={profile.badges} name={person.name} start={open.badge} onClose={close} />}
      {open?.kind === 'block' && <BlockSheet name={person.name} onBlock={() => void change('block')} onClose={close} />}
      {open?.kind === 'report' && <ReportSheet person={person} onDone={() => void refetch()} onClose={close} />}
    </main>
  );
}

const CLOSED = 'undone:profile-strip';
const never = () => () => {};

function Mine({ profile, me, start }: { profile: PersonProfile; me: string; start: MyProfileSettings }) {
  const router = useRouter();
  const { settings, busy, save, photo, reload } = useMyPage(profile, start);
  const { person, bio, askMe, badges } = profile;
  const [open, setOpen] = useState<Open>(person.username ? null : { kind: 'username' });
  const [shut, setShut] = useState(false);
  const shutBefore = useSyncExternalStore(never, () => localStorage.getItem(CLOSED) === '1', () => true);
  const link = usePageLink(profile);
  const close = () => setOpen(null);
  const missing = ([
    [!person.username, 'username', 'Pick a username'], [!person.image, 'photo', 'Add a photo'], [!bio, 'bio', 'Say a line about you'], [!askMe?.length, 'ask', 'Give people something to ask'],
  ] as const).filter(([gone]) => gone);
  useNewBadge(badges, (badge) => setOpen({ kind: 'badges', badge }));

  const edit = (kind: 'name' | 'username' | 'bio', label: string, empty = false) => ({ type: 'button' as const, className: styles.edit, 'aria-label': label, 'data-empty': empty || undefined, onClick: () => setOpen({ kind }) });
  const saved = (patch: Parameters<typeof save>[0]) => void save(patch).then((worked) => { if (worked) close(); });
  const words = { busy, onClose: close };
  return (
    <main className={styles.page}>
      <div className={styles.board}>
        {!shut && !shutBefore && missing.length > 0 && (
          <div className={styles.notice}>
            <p>{missing.length === 1 ? 'One thing left.' : 'Nearly you.'}</p>
            <div className={styles.chips}>{missing.map(([, kind, label]) => <button key={kind} type="button" className={button.button} data-kind="white" data-size="small" onClick={() => setOpen({ kind })}>{label}</button>)}</div>
            <button type="button" className={button.button} data-kind="bare" data-size="small" aria-label="Close" onClick={() => { localStorage.setItem(CLOSED, '1'); setShut(true); }}><X aria-hidden="true" /></button>
          </div>
        )}
        <Postcard
          profile={profile} onGrade={() => setOpen({ kind: 'grades' })} onPeople={(list) => setOpen({ kind: 'people', list })}
          photo={<button type="button" aria-label="Change your photo" onClick={() => setOpen({ kind: 'photo' })}><Camera aria-hidden="true" /></button>}
          name={(children) => <button {...edit('name', `${person.fullName}. Change your name`)}>{children}<Pencil aria-hidden="true" /></button>}
          handle={<button {...edit('username', 'Change your username', !person.username)}>{person.username ? `@${person.username}` : 'Pick a username'}<Pencil aria-hidden="true" /></button>}
          bio={<button {...edit('bio', bio ? `${bio}. Change it` : 'Say a line about you', !bio)}>{bio ?? 'Say a line about you'}<Pencil aria-hidden="true" /></button>}
          acts={(
            <span className={styles.acts}>
              <button type="button" className={button.button} onClick={() => setOpen({ kind: 'creature' })}><Smile aria-hidden="true" />Your creature</button>
              <button type="button" className={button.button} data-kind="soft" onClick={() => setOpen({ kind: 'privacy' })}><Eye aria-hidden="true" />Who sees what</button>
              <button type="button" className={button.button} data-kind="soft" onClick={() => router.push('/settings/plans')}>Plan &amp; MCP</button>
              <button type="button" className={button.button} data-kind="soft" data-round aria-label="Share my page" onClick={() => void link()}><Share aria-hidden="true" /></button>
            </span>
          )}
        />
        <Rest profile={profile} me={me} onBadges={(badge) => setOpen({ kind: 'badges', badge })} onAsk={() => setOpen({ kind: 'ask' })} onPin={(pinned) => void save({ pinned })} />
      </div>
      <CarryTray />

      {open?.kind === 'photo' && <PhotoSheet has={!!person.image} busy={busy} onClose={close} onSave={(blob) => void photo(blob).then((worked) => { if (worked) close(); })} onRemove={() => void photo(null).then((worked) => { if (worked) close(); })} />}
      {open?.kind === 'name' && <NameSheet value={person.fullName} onSave={(name) => saved({ name })} {...words} />}
      {open?.kind === 'username' && <UsernameSheet value={person.username ?? ''} onSave={(username) => saved({ username })} {...words} />}
      {open?.kind === 'bio' && <BioSheet value={bio ?? ''} onSave={(text) => saved({ bio: text })} {...words} />}
      {open?.kind === 'ask' && <AskSheet value={askMe ?? []} onSave={(things) => saved({ askMe: things })} {...words} />}
      {open?.kind === 'privacy' && <PrivacySheet settings={settings} onChange={(patch) => void save(patch)} onLook={(as) => router.push(`${pageOf(person)}?as=${as}`)} onClose={close} />}
      {open?.kind === 'creature' && <MyCreature look={profile.look} rank={profile.rank} onSaved={reload} onClose={close} />}
      {open?.kind === 'grades' && profile.rank && <GradesSheet look={profile.look} rank={profile.rank} name={profile.tie === 'me' ? undefined : person.name} xp={profile.xp ?? undefined} onClose={close} />}
      {open?.kind === 'people' && <PeopleSheet person={person} start={open.list} counts={profile.counts} onClose={close} />}
      {open?.kind === 'badges' && badges && <Collection badges={badges} name={person.name} start={open.badge} onPin={(pinned) => void save({ pinned })} onClose={close} />}
    </main>
  );
}

/** Says once that there is something new to be proud of, however much it is. */
function useNewBadge(badges: PersonProfile['badges'], onShow: (badge?: string) => void) {
  const toasts = useContext(ToastContext);
  const told = useRef(false);
  useEffect(() => {
    const fresh = badges?.got.filter((badge) => badge.fresh) ?? [];
    if (told.current || !fresh.length || !toasts) return;
    told.current = true;
    const [{ key, tier }] = fresh;
    const badge = badgeOf(key);
    toasts.addToast({
      type: 'success', duration: 5000, image: `/images/people/badges/${key}.webp`, message: fresh.length === 1 ? `${badge?.name}. ${badge?.tiers[tier - 1]?.[1] ?? ''}` : `${badge?.name}, and ${fresh.length - 1} more. They’re yours now.`,
      action: { label: 'Show', onPick: () => onShow(fresh.length === 1 ? key : undefined) },
    });
    void peopleApi.act({ action: 'badges-seen' }).catch(() => undefined);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once per visit
  }, [badges]);
}

/** The top of the page: their creature, and who they are. My own page puts buttons where the words are. */
function Postcard({ profile: { person, look, rank, xp, bio, counts, mutual, here, days }, onPeople, onGrade, acts, photo, name, handle, bio: ownBio }: {
  profile: PersonProfile; onPeople?: (list: ListKind) => void; onGrade: () => void; acts: React.ReactNode; photo?: React.ReactNode; name?: (children: React.ReactNode) => React.ReactNode; handle?: React.ReactNode; bio?: React.ReactNode;
}) {
  const words = person.fullName.split(' ');
  const last = words.pop();
  const title = <>{words.join(' ')} <em>{last}</em></>;
  const number = (list: ListKind, word: string) => {
    const inside = <><b>{counts[list].toLocaleString('en')}</b> {word}</>;
    return onPeople && counts[list] > 0 ? <button type="button" onClick={() => onPeople(list)}>{inside}</button> : <span>{inside}</span>;
  };
  const others = mutual.total - Math.min(2, mutual.people.length);
  const pickUp = usePickUp();
  const awake = days?.marks.filter(({ mark }) => mark !== 'ahead').at(-1)?.mark === 'in';
  return (
    <section className={styles.card}>
      <div className={styles.scene} aria-hidden="true"><span className={styles.figure} onPointerDown={pickUp} onClick={(event) => hop(event.currentTarget)}>{rank ? <Frame look={look} rank={rank} mood={awake ? 'happy' : 'awake'} className={styles.framed} /> : <Creature look={look} mood={awake ? 'happy' : 'awake'} />}</span></div>
      <div className={styles.who}>
        <span className={styles.photo}><Face person={person} />{photo}</span>
        <h1>{name ? name(title) : title}</h1>
        <p className={styles.sub}>{handle ?? (person.username && `@${person.username}`)}<Here here={here} after={!!handle || !!person.username} /></p>
        {rank && <button type="button" className={styles.rank} onClick={onGrade} aria-label={`Grade ${numeral(rank.grade)}, ${gradeName(rank.grade)}. What the grades are`}><b>{numeral(rank.grade)}</b>{gradeName(rank.grade)}</button>}
        {xp !== null && <div className={styles.xp}><GradeBar xp={xp} /></div>}
        {(ownBio || bio) && <p className={styles.bio}>{ownBio ?? bio}</p>}
        <div className={styles.counts}>{number('followers', counts.followers === 1 ? 'follower' : 'followers')}{number('following', 'following')}{number('friends', counts.friends === 1 ? 'friend' : 'friends')}</div>
        {acts}
        {mutual.total > 0 && (
          <p className={styles.common}>
            <span>{mutual.people.map((one) => <Face key={one.id} person={one} />)}</span>
            <span>{mutual.people.slice(0, 2).map((one) => one.name).join(others ? ', ' : ' and ')}{others > 0 && ` and ${others} more`} {mutual.total === 1 ? 'knows' : 'know'} you both</span>
          </p>
        )}
      </div>
    </section>
  );
}

/** Everything under the postcard. Parts they keep to themselves are one quiet line together. */
function Rest({ profile, me, still, onBadges, onAsk, onPin }: { profile: PersonProfile; me: string; still?: boolean; onBadges: (badge?: string) => void; onAsk?: () => void; onPin?: (keys: string[]) => void }) {
  const { person, look, badges, days, askMe, us, hidden, tie } = profile;
  const kept = hidden.some((part) => part !== 'here' && part !== 'people');
  const side = [
    (askMe || onAsk) && <AskMe key="ask" things={askMe ?? []} to={still || tie === 'me' || profile.message === 'none' ? null : person.id} onEdit={onAsk} />,
    us && <Us key="us" us={us} person={person} me={me} look={look} />,
  ].filter(Boolean);
  return (
    <>
      <div className={styles.columns} data-one={!side.length || undefined}>
        <div>
          {badges && <Badges badges={badges} onOpen={onBadges} onPin={onPin} />}
          {days && <Weeks days={days} look={look} />}
          {kept && (
            <div className={styles.quiet}>
              <span aria-hidden="true"><Creature look={look} mood="sleep" /></span>
              <p>{person.name} keeps the rest for people {tie === 'none' || tie === 'asked' ? 'they know' : 'closer to them'}.</p>
            </div>
          )}
        </div>
        {side.length > 0 && <div>{side}</div>}
      </div>
    </>
  );
}
