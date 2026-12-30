'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { Bell, BellOff, Ellipsis, Image as ImageIcon, Link2, LogOut, Settings, UserPlus, UserRound, X } from 'lucide-react';
import { Face } from '@/src/modules/social/shared/face/Face';
import { pictureOf, placeOf } from '@/src/modules/social/shared/look';
import { pageOf, personQuery } from '@/src/modules/social/shared/people-ui/api';
import { Here } from '@/src/modules/social/shared/people-ui/PersonCard';
import { PanelToday } from '@/src/modules/social/shared/today/PanelToday';
import { CHAT_LIMITS, type ChatDetails, type ChatRequest, type ChatRow, type GroupMember } from '../../../shared/chat';
import { ChatFace } from '../ChatFace';
import { wallpaper } from '../dialogs/parts';
import { mayIn, memberItems } from '../menus/items';
import { chatStore, useChats } from '../store';
import { useChatUi } from '../ui';
import { useLongPress } from '../useLongPress';
import { useTell } from '../useTell';
import { hop } from '@/src/client/feel/bursts';
import { usePickUp } from '@/src/client/feel/usePickUp';
import { isGroup, lastHere, people } from '../words';
import { Shelves } from './Shelves';
import styles from './Panel.module.css';

/** Beside the conversation: who this is, or what this group is, and everything that was ever put into it. */
export function Panel({ chat, onClose }: { chat: ChatRow; onClose: () => void }) {
  const details = useChats((state) => state.details[chat.id]);
  useEffect(() => { void chatStore.loadDetails(chat.id); }, [chat.id]);
  return (
    <aside className={styles.panel} aria-label={`About ${chat.title}`}>
      <button type="button" className={styles.close} aria-label="Close" onClick={onClose}><X aria-hidden="true" /></button>
      {chat.person ? <Somebody chat={chat} /> : isGroup(chat) ? <Group chat={chat} details={details} /> : <Notes chat={chat} />}
      <Shelves key={chat.id} chatId={chat.id} counts={details?.counts} />
      {chat.kind === 'GROUP' && <Leave chat={chat} />}
    </aside>
  );
}

function Quick({ icon: Icon, label, onClick }: { icon: typeof Bell; label: string; onClick: (event: React.MouseEvent<HTMLButtonElement>) => void }) {
  return <button type="button" onClick={onClick}><Icon aria-hidden="true" /><span>{label}</span></button>;
}
/** The two every chat has, and "More". */
function Always({ chat, few }: { chat: ChatRow; few?: boolean }) {
  const ui = useChatUi();
  const tell = useTell();
  return (
    <>
      {chat.kind !== 'SAVED' && <Quick icon={chat.mutedUntil ? BellOff : Bell} label={chat.mutedUntil ? 'Unmute' : 'Mute'} onClick={() => (chat.mutedUntil ? void tell(chatStore.mine(chat.id, { mutedUntil: null })) : ui.show({ kind: 'mute', chat }))} />}
      {!few && <Quick icon={ImageIcon} label="Wallpaper" onClick={() => ui.show({ kind: 'place', chat })} />}
      <Quick icon={Ellipsis} label="More" onClick={(event) => ui.menu({ kind: 'header', at: event.currentTarget, chat })} />
    </>
  );
}

function Somebody({ chat }: { chat: ChatRow }) {
  const guest = useChats((state) => state.guest);
  const person = chat.person!;
  const pickUp = usePickUp();
  const { data } = useQuery(personQuery(person.id));
  const now = data?.here ?? (person.here || person.lastHere ? { now: person.here, last: person.lastHere } : null);
  return (
    <>
      <div className={styles.card} style={{ backgroundImage: data && `url(${placeOf(data.look.place)})` }}>
        {/* eslint-disable-next-line @next/next/no-img-element -- small fixed pictures of the site's own */}
        {data && <img src={pictureOf(data.look, person.blocked)} alt="" draggable={false} onPointerDown={pickUp} onClick={(event) => hop(event.currentTarget)} onContextMenu={(event) => event.preventDefault()} />}
      </div>
      <h2><Link href={pageOf(person)}>{data?.person.fullName ?? person.fullName}</Link></h2>
      <p className={styles.sub}>{person.username && `@${person.username}`}{chat.person!.here ? <Here here={{ now: true, last: null }} after={!!person.username} /> : <Here here={now} after={!!person.username} />}</p>
      <div className={styles.quick}>
        <Link href={pageOf(person)}><UserRound aria-hidden="true" /><span>Profile</span></Link>
        {!guest && <Always chat={chat} />}
      </div>
      <PanelToday chatId={chat.id} kind={chat.kind} />
      {data?.bio && <p className={styles.bio}>{data.bio}</p>}
      {!!data?.mutual.total && <p className={styles.common}><span>{data.mutual.people.map((one) => <Face key={one.id} person={one} />)}</span>{data.mutual.total} {data.mutual.total === 1 ? 'friend' : 'friends'} in common</p>}
    </>
  );
}

const Notes = ({ chat }: { chat: ChatRow }) => (
  <>
    <div className={styles.card} data-low style={{ backgroundImage: `url(${wallpaper(chat.place)})` }}><ChatFace chat={chat} /></div>
    <h2>My notes</h2>
    <p className={styles.bio}>Only you can read this. Forward things here to keep them.</p>
    <div className={styles.quick}><Always chat={chat} /></div>
  </>
);

function Group({ chat, details }: { chat: ChatRow; details: ChatDetails | undefined }) {
  const ui = useChatUi();
  const guest = useChats((state) => state.guest);
  const cohort = chat.kind === 'COHORT';
  const runs = !!details && details.myRole !== 'MEMBER';
  const may = (rule: 'add' | 'change') => !guest && !cohort && mayIn(details, rule);
  const here = details?.members.filter((member) => member.here).length ?? 0;
  return (
    <>
      <div className={styles.card} data-low style={{ backgroundImage: `url(${wallpaper(chat.place)})` }}>
        <ChatFace chat={chat} />
        {may('change') && <button type="button" className={styles.settings} aria-label="Group settings" title="Group settings" onClick={() => ui.show({ kind: 'group', chat })}><Settings aria-hidden="true" /></button>}
      </div>
      {may('change') ? <Title key={chat.title} chat={chat} /> : <h2>{chat.title}</h2>}
      <p className={styles.sub}>{people(chat.members)}{here > 0 && `, ${here} here now`}</p>
      {details?.about && <p className={styles.bio}>{details.about}</p>}
      <div className={styles.quick}>
        {may('add') && <Quick icon={UserPlus} label="Add" onClick={() => ui.show({ kind: 'add', chat })} />}
        {runs && !guest && !cohort && <Quick icon={Link2} label="Link" onClick={() => ui.show({ kind: 'link', chat })} />}
        {!guest && <Always chat={chat} few={may('add') && runs} />}
      </div>
      <PanelToday chatId={chat.id} kind={chat.kind} />
      {!!details?.joining.length && <Waiting requests={details.joining} chat={chat} />}
      {details && <Members chat={chat} details={details} />}
    </>
  );
}

/** The name, changed where it stands. */
function Title({ chat }: { chat: ChatRow }) {
  const tell = useTell();
  const [title, setTitle] = useState(chat.title);
  const save = () => {
    const next = title.trim();
    if (!next || next === chat.title) setTitle(chat.title);
    else void tell(chatStore.group(chat.id, { action: 'change', title: next }).catch((error) => { setTitle(chat.title); throw error; }));
  };
  return (
    <h2>
      <input
        aria-label="Name of the group" title="Change the name" value={title} maxLength={CHAT_LIMITS.title} spellCheck={false} onChange={(event) => setTitle(event.target.value)} onBlur={save}
        onKeyDown={(event) => { if (event.key === 'Enter') event.currentTarget.blur(); if (event.key === 'Escape') { event.stopPropagation(); setTitle(chat.title); } }}
      />
    </h2>
  );
}

function Waiting({ requests, chat }: { requests: ChatRequest[]; chat: ChatRow }) {
  const tell = useTell();
  const [busy, setBusy] = useState(false);
  const answer = async (userId: string, accept: boolean) => { setBusy(true); await tell(chatStore.group(chat.id, { action: 'answer-join', userId, accept })); setBusy(false); };
  return (
    <section className={styles.waiting} aria-label="Waiting to come in">
      <h3>{requests.length === 1 ? 'Somebody wants to come in' : `${requests.length} people want to come in`}</h3>
      <ul>
        {requests.map(({ person }) => (
          <li key={person.id}>
            <Face person={person} /><b>{person.name}</b>
            <button type="button" disabled={busy} aria-label={`Not ${person.name}`} title="Not this time" onClick={() => void answer(person.id, false)}><X aria-hidden="true" /></button>
            <button type="button" disabled={busy} data-yes onClick={() => void answer(person.id, true)}>Let in</button>
          </li>
        ))}
      </ul>
    </section>
  );
}

const FIRST = 6;
const RANK = { OWNER: 0, ADMIN: 1, MEMBER: 2 };
const ROLES = { OWNER: 'Owner', ADMIN: 'Admin', MEMBER: null };
function Members({ chat, details }: { chat: ChatRow; details: ChatDetails }) {
  const [all, setAll] = useState(false);
  const me = useChats((state) => state.me?.id);
  const sorted = [...details.members].sort((a, b) => RANK[a.role] - RANK[b.role] || Number(b.here) - Number(a.here) || (b.lastHere ?? '').localeCompare(a.lastHere ?? '') || a.person.name.localeCompare(b.person.name));
  const shown = all || sorted.length <= FIRST + 1 ? sorted : sorted.slice(0, FIRST);
  return (
    <section className={styles.members} aria-label="People in it">
      <h3>In it</h3>
      <ul>{shown.map((member) => <Member key={member.person.id} chat={chat} member={member} role={details.myRole} mine={member.person.id === me} />)}</ul>
      {shown.length < sorted.length && <button type="button" className={styles.all} onClick={() => setAll(true)}>All {sorted.length}</button>}
    </section>
  );
}
function Member({ chat, member, role, mine }: { chat: ChatRow; member: GroupMember; role: ChatDetails['myRole']; mine: boolean }) {
  const ui = useChatUi();
  const guest = useChats((state) => state.guest);
  const { person, here, lastHere: last } = member;
  const dots = useRef<HTMLButtonElement>(null);
  const press = useLongPress((at) => ui.menu({ kind: 'member', at, chat, member }));
  return (
    <li {...press}>
      <Link href={pageOf(person)}>
        <ChatFace chat={{ id: person.id, kind: 'DIRECT', image: null, faces: [], person: { ...person, here, lastHere: last, friend: member.friend, blocked: false } }} />
        <span><b>{mine ? 'You' : person.fullName}</b>{!mine && (here || last) && <small>{here ? 'here now' : lastHere(last!)}</small>}</span>
      </Link>
      {ROLES[member.role] && <em>{ROLES[member.role]}</em>}
      {memberItems(member, role, mine ? person.id : undefined, guest, chat.kind).length > 1 && <button ref={dots} type="button" aria-label={`More about ${person.name}`} aria-haspopup="menu" onClick={() => ui.menu({ kind: 'member', at: dots.current!, chat, member })}><Ellipsis aria-hidden="true" /></button>}
    </li>
  );
}

function Leave({ chat }: { chat: ChatRow }) {
  const ui = useChatUi();
  if (useChats((state) => state.guest)) return null;
  return <button type="button" className={styles.leave} onClick={() => ui.show({ kind: 'leave', chat })}><LogOut aria-hidden="true" />Leave group</button>;
}
