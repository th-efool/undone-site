'use client';

import { useState } from 'react';
import Link from 'next/link';
import type { Friend, Left, Me } from '@/src/modules/social/shared/contracts';
import { ITEMS, OUTFITS, type Outfit } from '@/src/modules/social/shared/look';
import { EXCUSES } from '@/src/modules/social/shared/nudges';
import type { Act } from '../useSocial';
import { Stage, stage } from './Stage';
import { Tiles } from './Tiles';

type Shared = { friend: Friend; act: Act; busy: boolean; onClose: () => void };

/** We both kept a promise: I choose what they wear tomorrow. */
export function TreatStage({ friend, pledgeId, act, busy, onClose }: Shared & { pledgeId: string }) {
  const [outfit, setOutfit] = useState<Outfit>(friend.look.outfit === 'cape' ? 'diver' : 'cape');
  return (
    <Stage kicker="You both kept it" title={`Dress ${friend.name} for tomorrow`} look={{ ...friend.look, outfit }} scene="yellow" onClose={onClose}>
      <p className={stage.lead}>{friend.name} has no say, and gets to keep it.</p>
      <Tiles kind="outfit" items={OUTFITS} face={friend.look.face} chosen={outfit} onChoose={(item) => setOutfit(item as Outfit)} disabled={busy} />
      <div className={stage.stick}><button type="button" className={stage.main} disabled={busy} onClick={async () => { if (await act({ action: 'treat', pledgeId, outfit })) onClose(); }}>Give it to {friend.name}</button></div>
    </Stage>
  );
}

/** A friend nudged me. Coming is one answer; an excuse is another. */
export function NudgedStage({ friend, line, act, busy, onClose }: Shared & { line: string }) {
  return (
    <Stage kicker={`${friend.name} nudged you`} title={`“${line}”`} look={friend.look} scene="pink" onClose={onClose}>
      <Link href="/play" className={stage.main}>Fine, I’m coming</Link>
      <p className={stage.quiet}>Or send an excuse</p>
      <div className={stage.row}>
        {EXCUSES.map((said, excuse) => <button key={said} type="button" className={stage.chip} disabled={busy} onClick={async () => { if (await act({ action: 'excuse', userId: friend.id, excuse })) onClose(); }}>{said}</button>)}
      </div>
    </Stage>
  );
}

/** What a friend left for me, open. */
export function OpenedStage({ friend, left, me, act, busy, onClose }: Shared & { left: Left; me: Me }) {
  const { item, text } = left.opened!;
  const next = item && me.look.company !== item;
  return (
    <Stage kicker={`From ${friend.name}`} title={item ? `${ITEMS[item].name}, and it’s yours` : 'A few words'} look={{ ...friend.look, company: item ?? friend.look.company }} scene="yellow" onClose={onClose}>
      <blockquote className={stage.quote}><span>{text}</span></blockquote>
      <div className={stage.row}>
        {next && <button type="button" className={stage.main} disabled={busy} onClick={async () => { if (await act({ action: 'dress', look: { ...me.own, company: item } })) onClose(); }}>Put it next to me</button>}
        <button type="button" className={next ? stage.soft : stage.main} onClick={onClose}>Lovely</button>
      </div>
    </Stage>
  );
}
