'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { useQuery } from '@tanstack/react-query';
import { Gift, Handshake, Shirt, Sparkles, UsersRound } from 'lucide-react';
import type { MenuItem } from '@/src/client/components/ui/PaperMenu';
import { PaperSheet, paper } from '@/src/client/components/ui/PaperSheet/PaperSheet';
import { useToast } from '@/src/client/hooks/useToast';
import { apiUrl } from '@/src/shared/api/apiUrl';
import type { ChatRow } from '@/src/modules/messaging/shared/chat';
import { CLAIMS } from '../claims';
import { PLEDGE_TIMES, type SocialAction } from '../contracts';
import { LEAVABLE, OUTFITS, type Company, type Look, type Outfit } from '../look';
import { LEFT_LINES } from '../nudges';
import { Stage, stage } from '../stage/Stage';
import { Tiles } from '../stage/Tiles';
import { chatTodayQuery, todayQuery } from '../today/api';
import { StudyDoors } from '../today/StudyDoors';
import { NOBODY } from '../today/who';
import { useAct } from '../useSocial';
import sheet from '../today/Sheet.module.css';
import { openSheet, treatFor, useSheet, type SocialSheet } from './sheets';

type Chat = Pick<ChatRow, 'id' | 'kind' | 'title' | 'person' | 'canWrite'>;

/** What the plus of a chat offers besides files: all of it between two friends, only the first in a group. */
export function socialAttachItems({ chat: { id: chatId, kind, title, person, canWrite }, onDone }: { chat: Chat; onDone?: () => void }): MenuItem[] {
  if (!canWrite || (kind !== 'GROUP' && !(kind === 'DIRECT' && person?.friend && !person.blocked))) return [];
  const open = (next: SocialSheet) => () => { onDone?.(); openSheet(next); };
  const items: MenuItem[] = [{ label: 'Study together', icon: UsersRound, onPick: open({ kind: 'together', chatId, name: person?.name ?? title }) }];
  if (!person) return items;
  const about = { chatId, userId: person.id, name: person.name };
  const pledgeId = treatFor(person.id);
  return [
    ...items,
    { label: 'Leave something', icon: Gift, onPick: open({ kind: 'leave', ...about }) },
    { label: 'Promise something', icon: Handshake, onPick: open({ kind: 'promise', ...about }) },
    { label: 'True or nonsense', icon: Sparkles, onPick: open({ kind: 'tease', ...about }) },
    ...(pledgeId ? [{ label: 'Dress them', icon: Shirt, onPick: open({ kind: 'treat', pledgeId, ...about }) }] : []),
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
  const friend = { id: open.userId, name: open.name, look: seen?.look ?? NOBODY[0].look, in: seen?.in ?? true };
  // The card in the chat says that it worked.
  const props = { friend, busy, run: async (action: SocialAction) => { if (await act(action, true)) close(); } };
  if (open.kind === 'leave') return <Leave {...props} chatId={open.chatId} />;
  if (open.kind === 'promise') return <PromiseSheet {...props} />;
  if (open.kind === 'treat') return <Treat {...props} pledgeId={open.pledgeId} />;
  return <Tease {...props} />;
}

/** Something that opens once they are in today's photo: a thing only a friend can give, and a line. */
function Leave({ friend, chatId, busy, run }: Props & { chatId: string }) {
  const me = useQuery(todayQuery).data?.me;
  const [item, setItem] = useState<Company | null>(LEAVABLE[0]);
  const [line, setLine] = useState(0);
  const [own, setOwn] = useState<string | null>(null);
  const text = own ?? LEFT_LINES[line];
  if (me && !me.done) {
    return (
      <Stage title="First you, then a present" look={me.own} pencil scene="yellow" onClose={close}>
        <p className={stage.lead}>Get in today’s photo, and you can leave something for {friend.name}.</p>
        <button type="button" className={stage.main} onClick={() => openSheet({ kind: 'together', chatId, name: friend.name })}>Study together</button>
      </Stage>
    );
  }
  return (
    <Stage title={`Leave something for ${friend.name}`} look={{ ...friend.look, company: item }} pencil={!friend.in} scene="yellow" onClose={close}>
      <p className={stage.lead}>{friend.in ? `${friend.name} can open it right away.` : `It stays closed until ${friend.name} is in today’s photo.`}</p>
      <Tiles kind="company" items={LEAVABLE} chosen={item} onChoose={(next) => setItem(next === item ? null : next as Company)} disabled={busy} />
      {own === null
        ? <blockquote className={stage.quote} key={text}><span>{text}</span></blockquote>
        : <textarea className={sheet.own} value={own} onChange={(event) => setOwn(event.target.value)} maxLength={140} rows={3} autoFocus aria-label="Your own words" placeholder="Your own words" />}
      <div className={stage.row}>
        <button type="button" className={stage.main} disabled={busy || !text.trim()} onClick={() => run({ action: 'leave', userId: friend.id, item, text })}>Leave it</button>
        {own === null && <button type="button" className={stage.soft} onClick={() => setLine((line + 1) % LEFT_LINES.length)}>Another line</button>}
        {!me?.guest && <button type="button" className={stage.soft} onClick={() => setOwn(own === null ? '' : null)}>{own === null ? 'Write my own' : 'Use one of yours'}</button>}
      </div>
    </Stage>
  );
}

function PromiseSheet({ friend, busy, run }: Props) {
  return (
    <Stage title={`Promise ${friend.name} something`} look={friend.look} pencil={!friend.in} onClose={close}>
      <p className={stage.lead}>You both do it, and we remind you both. Keep it, and you each pick what the other one wears.</p>
      <div className={sheet.choices}>
        {PLEDGE_TIMES.map(({ label, target, days }, time) => (
          <button key={label} type="button" disabled={busy} onClick={() => run({ action: 'pledge', userId: friend.id, time })}><b>{label}</b><small>{target} of {days} days is enough</small></button>
        ))}
      </div>
    </Stage>
  );
}

/** One of our claims, told to a friend. */
function Tease({ friend, busy, run }: Props) {
  const [claim, setClaim] = useState(() => Math.floor(Math.random() * CLAIMS.length));
  const { text, truth, why } = CLAIMS[claim];
  return (
    <Stage title={`Will ${friend.name} fall for it?`} look={friend.look} pencil={!friend.in} scene="blue" onClose={close}>
      <blockquote className={stage.quote} key={text}><span>{text}</span></blockquote>
      <p className={stage.lead}><b>{truth ? 'It’s true.' : 'It’s nonsense.'}</b> {why}</p>
      <div className={stage.row}>
        <button type="button" className={stage.main} disabled={busy} onClick={() => run({ action: 'tease', userId: friend.id, claim })}>Tell {friend.name}</button>
        <button type="button" className={stage.soft} onClick={() => setClaim((claim + 1) % CLAIMS.length)}>Another one</button>
      </div>
    </Stage>
  );
}

/** We both kept a promise: I choose what they wear tomorrow. */
function Treat({ friend, pledgeId, busy, run }: Props & { pledgeId: string }) {
  const [outfit, setOutfit] = useState<Outfit>(friend.look.outfit === 'cape' ? 'diver' : 'cape');
  return (
    <Stage kicker="You both kept it" title={`Dress ${friend.name} for tomorrow`} look={{ ...friend.look, outfit }} scene="yellow" onClose={close}>
      <p className={stage.lead}>{friend.name} has no say, and gets to keep it.</p>
      <Tiles kind="outfit" items={OUTFITS} face={friend.look.face} chosen={outfit} onChoose={(item) => setOutfit(item as Outfit)} disabled={busy} />
      <div className={stage.stick}><button type="button" className={stage.main} disabled={busy} onClick={() => run({ action: 'treat', pledgeId, outfit })}>Give it to {friend.name}</button></div>
    </Stage>
  );
}
