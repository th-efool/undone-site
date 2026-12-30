'use client';

import { useState } from 'react';
import { CarryTray } from '@/src/client/feel/carry';
import type { Today } from '../cards';
import { COMPANY, FACES, ITEMS, OUTFITS, PLACES, type Look } from '../look';
import type { Act } from '../useSocial';
import { Stage, stage } from './Stage';
import { Tiles } from './Tiles';

export type Rack = 'outfit' | 'face' | 'company' | 'place';
const RACKS: readonly [Rack, string][] = [['outfit', 'Outfit'], ['face', 'Face'], ['company', 'Company'], ['place', 'Place']];

/** How I stand in the photo. Anything can be tried on; only what is mine can be kept on. */
export function DressStage({ me, start = 'outfit', act, busy, onClose }: { me: Today['me']; start?: Rack; act: Act; busy: boolean; onClose: () => void }) {
  const [rack, setRack] = useState<Rack>(start);
  const [look, setLook] = useState<Look>(me.own);
  const far = [look.outfit, look.company, look.place].find((item) => item && !me.owned.includes(item));
  const same = (['face', 'outfit', 'company', 'place'] as const).every((key) => look[key] === me.own[key]);
  const wear = async () => { if (await act({ action: 'dress', look })) onClose(); };
  const choose = (key: Rack) => (item: string) => setLook((now) => ({ ...now, [key]: key === 'company' && now.company === item ? null : item }) as Look);
  /** The next thing on this rack. No company is one of them. */
  const step = (by: number) => {
    const all: readonly (string | null)[] = { outfit: OUTFITS, face: FACES, company: [null, ...COMPANY], place: PLACES }[rack];
    const next = all[(all.indexOf(look[rack]) + by + all.length) % all.length];
    if (!busy) setLook((now) => ({ ...now, [rack]: next }) as Look);
  };
  const shared = { owned: me.owned, disabled: busy };

  return (
    <><Stage title={me.dressed ? 'What are you wearing?' : 'Make it you'} look={look} pencil={!!far && far === look.outfit} onStep={step} onClose={onClose}>
      {me.pickedBy && <p className={stage.lead}>{me.pickedBy} picked today’s outfit for you. What you choose here is back on tomorrow.</p>}
      <div className={stage.row} role="tablist">
        {RACKS.map(([key, name]) => <button key={key} type="button" role="tab" className={stage.chip} aria-selected={rack === key} onClick={() => setRack(key)}>{name}</button>)}
      </div>
      {rack === 'outfit' && <Tiles kind="outfit" items={OUTFITS} face={look.face} chosen={look.outfit} onChoose={choose('outfit')} {...shared} />}
      {rack === 'face' && <Tiles kind="face" items={FACES} outfit={look.outfit} chosen={look.face} onChoose={choose('face')} {...shared} />}
      {rack === 'company' && <Tiles kind="company" items={COMPANY} chosen={look.company} onChoose={choose('company')} {...shared} />}
      {rack === 'place' && <Tiles kind="place" items={PLACES} chosen={look.place} onChoose={choose('place')} {...shared} />}
      <div className={stage.stick}><button type="button" className={stage.main} disabled={busy || !!far || (same && me.dressed)} onClick={wear}>{far ? `${ITEMS[far].name}: ${ITEMS[far].how?.toLowerCase()}` : 'That’s me'}</button></div>
    </Stage><CarryTray /></>
  );
}
