'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { useQuery } from '@tanstack/react-query';
import { CircleHelp, Gift, Handshake, UsersRound } from 'lucide-react';
import type { MenuItem } from '@/src/client/components/ui/PaperMenu';
import { PaperSheet, paper } from '@/src/client/components/ui/PaperSheet/PaperSheet';
import { useToast } from '@/src/client/hooks/useToast';
import { apiUrl } from '@/src/shared/api/apiUrl';
import type { ChatRow } from '@/src/modules/messaging/shared/chat';
import { CLAIMS } from '../claims';
import { PLEDGE_TIMES, type SocialAction } from '../contracts';
import { SceneSheet, sceneStyles as scene } from '../creature/SceneSheet';
import { LEAVABLE, THINGS, readLook, thingOf, type Company, type Look } from '../look';
import { LEFT_LINES } from '../nudges';
import { chatTodayQuery, todayQuery } from '../today/api';
import { StudyDoors } from '../today/StudyDoors';
import { useAct } from '../useSocial';
import sheet from '../today/Sheet.module.css';
import { openSheet, useSheet, type SocialSheet } from './sheets';

type Chat = Pick<ChatRow, 'id' | 'kind' | 'title' | 'person' | 'canWrite'>;

/** What the plus of a chat offers besides files: all of it between two friends, only the first in a group. */
export function socialAttachItems({ chat: { id: chatId, kind, title, person, canWrite }, onDone }: { chat: Chat; onDone?: () => void }): MenuItem[] {
  if (!canWrite || (kind !== 'GROUP' && !(kind === 'DIRECT' && person?.friend && !person.blocked))) return [];
  const open = (next: SocialSheet) => () => { onDone?.(); openSheet(next); };
  const items: MenuItem[] = [{ label: 'Study together', icon: UsersRound, onPick: open({ kind: 'together', chatId, name: person?.name ?? title }) }];
  if (!person) return items;
  const about = { chatId, userId: person.id, name: person.name };
  return [
    ...items,
    { label: 'Leave something', icon: Gift, onPick: open({ kind: 'leave', ...about }) },
    { label: 'Promise something', icon: Handshake, onPick: open({ kind: 'promise', ...about }) },
    { label: 'True or nonsense', icon: CircleHelp, onPick: open({ kind: 'tease', ...about }) },
  ];
}

/** Whatever of those is open. Mounted once on the page with the chats. */
export function SocialAttachSheets() {
  const open = useSheet();
  if (!open) return null;
  return open.kind === 'together' ? <TogetherSheet chatId={open.chatId} name={open.name} /> : <FriendSheet open={open} />;
}
const close = () => openSheet(null);

/** Goes into a study room and tells the chat where to come. Nobody is pulled in. */
function TogetherSheet({ chatId, name }: { chatId: string; name: string }) {
  const router = useRouter();
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const go = async (room: { slug: string; title: string }) => {
    setBusy(true);
    const text = `I’m in ${room.title}. Come and study with me: ${window.location.origin}/studyroom/${room.slug}`;
    const sent = await fetch(apiUrl(`/api/chat/${encodeURIComponent(chatId)}/messages`), { method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ clientId: crypto.randomUUID(), text }) }).catch(() => null);
    setBusy(false);
    if (!sent?.ok) return toast.error('The invitation didn’t go out. Try again.');
    close();
    router.push(`/studyroom/${room.slug}`);
  };
  return (
    <PaperSheet title="Study together" onClose={close}>
      <p className={paper.lead}>Pick a room. {name} gets a message with the way in.</p>
      <StudyDoors busy={busy} onPick={(room) => void go(room)} />
    </PaperSheet>
  );
}

type Friend = { id: string; name: string; look: Look; in: boolean };
type Props = { friend: Friend; busy: boolean; run: (action: SocialAction) => void };

type About = Exclude<SocialSheet, { kind: 'together' }>;
function FriendSheet({ open }: { open: About }) {
  const { data, isPending } = useQuery(chatTodayQuery(open.chatId));
  const { act, busy } = useAct();
  if (isPending) return null;
  const seen = data?.people.find(({ id }) => id === open.userId);
  const friend = { id: open.userId, name: open.name, look: seen?.look ?? readLook(null, open.userId), in: seen?.in ?? true };
  // The card in the chat says that it worked.
  const props = { friend, busy, run: async (action: SocialAction) => { if (await act(action, true)) close(); } };
  if (open.kind === 'leave') return <Leave {...props} chatId={open.chatId} />;
  if (open.kind === 'promise') return <PromiseSheet {...props} />;
  return <Tease {...props} />;
}

/** Something that opens once their day is done: a thing only a friend can give, and a line. */
function Leave({ friend, chatId, busy, run }: Props & { chatId: string }) {
  const today = useQuery(todayQuery).data;
  const me = today?.me;
  const [item, setItem] = useState<Company | null>(LEAVABLE[0]);
  const [line, setLine] = useState(0);
  const [own, setOwn] = useState<string | null>(null);
  const text = own ?? LEFT_LINES[line];
  if (me && !me.done) {
    return (
      <SceneSheet title="First you, then a present" look={today!.people[0].look} mood="sleep" onClose={close}>
        <p className={paper.lead}>Do your own day first, and you can leave something for {friend.name}.</p>
        <button type="button" className={paper.main} onClick={() => openSheet({ kind: 'together', chatId, name: friend.name })}>Study together</button>
      </SceneSheet>
    );
  }
  return (
    <SceneSheet title={`Leave something for ${friend.name}`} look={friend.look} mood={friend.in ? 'happy' : 'sleep'} thing={item && thingOf(item)} onClose={close}>
      <p className={paper.lead}>{friend.in ? `${friend.name} can open it right away.` : `It stays closed until ${friend.name}’s day is done.`}</p>
      <div className={scene.things}>
        {/* eslint-disable-next-line @next/next/no-img-element -- small fixed pictures of the site's own */}
        {LEAVABLE.map((one) => <button key={one} type="button" aria-label={THINGS[one]} aria-pressed={one === item} disabled={busy} onClick={() => setItem(one === item ? null : one)}><img src={thingOf(one)} alt="" /></button>)}
      </div>
      {own === null
        ? <blockquote className={scene.quote} key={text}><span>{text}</span></blockquote>
        : <textarea className={sheet.own} value={own} onChange={(event) => setOwn(event.target.value)} maxLength={140} rows={3} autoFocus aria-label="Your own words" placeholder="Your own words" />}
      <div className={scene.row}>
        <button type="button" className={paper.main} disabled={busy || !text.trim()} onClick={() => run({ action: 'leave', userId: friend.id, item, text })}>Leave it</button>
        {own === null && <button type="button" className={paper.soft} onClick={() => setLine((line + 1) % LEFT_LINES.length)}>Another line</button>}
        {!me?.guest && <button type="button" className={paper.soft} onClick={() => setOwn(own === null ? '' : null)}>{own === null ? 'Write my own' : 'Use one of yours'}</button>}
      </div>
    </SceneSheet>
  );
}

function PromiseSheet({ friend, busy, run }: Props) {
  return (
    <SceneSheet title={`Promise ${friend.name} something`} look={friend.look} mood="happy" onClose={close}>
      <p className={paper.lead}>You both do it, and we remind you both. Keep it, and your bracelet gets a heart.</p>
      <div className={sheet.choices}>
        {PLEDGE_TIMES.map(({ label, target, days }, time) => (
          <button key={label} type="button" disabled={busy} onClick={() => run({ action: 'pledge', userId: friend.id, time })}><b>{label}</b><small>{target} of {days} days is enough</small></button>
        ))}
      </div>
    </SceneSheet>
  );
}

/** One of our claims, told to a friend. */
function Tease({ friend, busy, run }: Props) {
  const [claim, setClaim] = useState(() => Math.floor(Math.random() * CLAIMS.length));
  const { text, truth, why } = CLAIMS[claim];
  return (
    <SceneSheet title={`Will ${friend.name} fall for it?`} look={friend.look} onClose={close}>
      <blockquote className={scene.quote} key={text}><span>{text}</span></blockquote>
      <p className={paper.lead}><b>{truth ? 'It’s true.' : 'It’s nonsense.'}</b> {why}</p>
      <div className={scene.row}>
        <button type="button" className={paper.main} disabled={busy} onClick={() => run({ action: 'tease', userId: friend.id, claim })}>Tell {friend.name}</button>
        <button type="button" className={paper.soft} onClick={() => setClaim((claim + 1) % CLAIMS.length)}>Another one</button>
      </div>
    </SceneSheet>
  );
}
