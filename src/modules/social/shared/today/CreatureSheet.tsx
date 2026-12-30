'use client';

import { useState } from 'react';
import { PaperSheet, paper } from '@/src/client/components/ui/PaperSheet/PaperSheet';
import { COLOUR_NAMES, COLOURS, SHAPES, type Look } from '../look';
import { Creature } from '../creature/Creature';
import styles from './Sheets.module.css';

const SHAPE_NAMES = { round: 'Round', bean: 'Bean', box: 'Box', tall: 'Tall', hill: 'Hill', ear: 'With ears', drop: 'Drop' } as const;

/** Who I am here: a shape and a colour. Nothing is saved before the button. */
export function CreatureSheet({ look: saved, fresh, busy, onSave, onClose }: { look: Look; /** They never chose one. */ fresh: boolean; busy: boolean; onSave: (look: Look) => void; onClose: () => void }) {
  const [look, setLook] = useState(saved);
  const same = !fresh && look.shape === saved.shape && look.color === saved.color;
  return (
    <PaperSheet title="Your creature" onClose={onClose} footer={<button type="button" className={paper.main} disabled={busy || same} onClick={() => onSave(look)}>That’s me</button>}>
      <div className={styles.make}><Creature key={look.shape + look.color} look={look} mood="happy" /></div>
      <div className={styles.shapes} role="group" aria-label="Shape">
        {SHAPES.map((shape) => <button key={shape} type="button" aria-label={SHAPE_NAMES[shape]} aria-pressed={look.shape === shape} onClick={() => setLook({ ...look, shape })}><Creature look={{ ...look, shape }} /></button>)}
      </div>
      <div className={styles.colours} role="group" aria-label="Colour">
        {COLOUR_NAMES.map((color) => <button key={color} type="button" aria-label={color} aria-pressed={look.color === color} style={{ background: COLOURS[color] }} onClick={() => setLook({ ...look, color })} />)}
      </div>
    </PaperSheet>
  );
}
