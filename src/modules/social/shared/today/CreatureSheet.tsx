'use client';

import { useState } from 'react';
import { PaperSheet, paper } from '@/src/client/components/ui/PaperSheet/PaperSheet';
import { EARNED, howToGet, type Grade } from '../grades';
import { COLOUR_NAMES, COLOURS, SHAPES, WEAR_NAMES, type Look, type Wear } from '../look';
import { Creature } from '../creature/Creature';
import { Frame } from '../creature/Frame';
import styles from './Sheets.module.css';

const SHAPE_NAMES = { round: 'Round', bean: 'Bean', box: 'Box', tall: 'Tall', hill: 'Hill', ear: 'With ears', drop: 'Drop' } as const;

/** Who I am here: a shape and a colour, free, and what I wear, earned. Nothing is saved before the button. */
export function CreatureSheet({ look: saved, wears, frames, fresh, busy, onSave, onClose }: { look: Look; /** What I may wear. */ wears: readonly Wear[]; /** At the last grade any earlier frame may be worn. */ frames?: boolean; /** They never chose one. */ fresh: boolean; busy: boolean; onSave: (look: Look) => void; onClose: () => void }) {
  const [look, setLook] = useState(saved);
  const [far, setFar] = useState<Wear | null>(null);
  const same = !fresh && look.shape === saved.shape && look.color === saved.color && look.wear === saved.wear && look.frame === saved.frame;
  const own = (wear: Wear) => wears.includes(wear) || saved.wear === wear;
  const all = (Object.keys(EARNED) as Wear[]).sort((a, b) => Number(own(b)) - Number(own(a)));
  return (
    <PaperSheet title="Your creature" onClose={onClose} footer={<button type="button" className={paper.main} disabled={busy || same} onClick={() => onSave(look)}>That’s me</button>}>
      <div className={styles.make}><Creature key={look.shape + look.color + look.wear} look={look} mood="happy" /></div>
      <div className={styles.shapes} role="group" aria-label="Shape">
        {SHAPES.map((shape) => <button key={shape} type="button" aria-label={SHAPE_NAMES[shape]} aria-pressed={look.shape === shape} onClick={() => setLook({ ...look, shape })}><Creature look={{ ...look, shape }} /></button>)}
      </div>
      <div className={styles.colours} role="group" aria-label="Colour">
        {COLOUR_NAMES.map((color) => <button key={color} type="button" aria-label={color} aria-pressed={look.color === color} style={{ background: COLOURS[color] }} onClick={() => setLook({ ...look, color })} />)}
      </div>
      <div className={styles.wears} role="group" aria-label="What it wears">
        <button type="button" aria-pressed={!look.wear} onClick={() => { setFar(null); setLook({ ...look, wear: undefined }); }}><Creature look={{ ...look, wear: undefined }} /><small>Nothing</small></button>
        {all.map((wear) => (own(wear) ? (
          <button key={wear} type="button" aria-pressed={look.wear === wear} onClick={() => { setFar(null); setLook({ ...look, wear }); }}><Creature look={{ ...look, wear }} /><small>{WEAR_NAMES[wear]}</small></button>
        ) : (
          <button key={wear} type="button" data-far aria-label={`${WEAR_NAMES[wear]}, not yours yet. ${howToGet(wear)}`} aria-describedby="how-to-get" onClick={() => setFar(wear)}><Creature look={{ ...look, wear }} /><small>{WEAR_NAMES[wear]}</small></button>
        )))}
      </div>
      <p id="how-to-get" className={paper.quiet} role="status">{far ? `${WEAR_NAMES[far]}: ${howToGet(far).replace(/^./, (first) => first.toLowerCase())}.` : 'Grades and good days with friends bring more to wear.'}</p>
      {frames && (
        <div className={styles.frames} role="group" aria-label="Your frame">
          {([1, 2, 3, 4, 5, 6, 7] as const).map((grade) => <button key={grade} type="button" aria-label={`Frame of grade ${grade}`} aria-pressed={(look.frame ?? 7) === grade} onClick={() => setLook({ ...look, frame: grade === 7 ? undefined : grade })}><Frame look={{ ...look, frame: undefined }} rank={{ grade: grade as Grade, berries: 0 }} /></button>)}
        </div>
      )}
    </PaperSheet>
  );
}
