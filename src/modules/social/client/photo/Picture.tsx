import type { CSSProperties, ReactNode } from 'react';
import { TALL, pictureOf, placeOf, thingOf, type Look } from '@/src/modules/social/shared/look';
import { arrange, type Frame } from '@/src/modules/social/shared/photo';
import styles from './Picture.module.css';

export interface Standing {
  id: string;
  name: string;
  look: Look;
  pencil?: boolean;
  /** Just got in: they turn from pencil to colour while somebody watches. */
  arriving?: boolean;
  flowers?: boolean;
}
/** How many stand in one row before a second one starts behind it. */
export const WIDE = { perRow: 7, widest: 20 };
const TALL_FRAME = { perRow: 3, widest: 38 };

/** A person, in colour or in pencil, with their company next to them. Its box is as tall as they are. */
export function Figure({ look, pencil, arriving, flowers, eager }: Pick<Standing, 'look' | 'pencil' | 'arriving' | 'flowers'> & { eager?: boolean }) {
  const loading = eager ? 'eager' : 'lazy';
  return (
    <>
      {/* eslint-disable @next/next/no-img-element -- small fixed pictures of the site's own */}
      <img className={styles.body} src={pictureOf(look, pencil)} alt="" loading={loading} draggable={false} />
      {arriving && <img className={styles.before} src={pictureOf(look, true)} alt="" draggable={false} />}
      {look.company && <img className={styles.thing} style={{ height: `${TALL[look.company] * 100}%` }} src={thingOf(look.company, pencil)} alt="" loading={loading} draggable={false} />}
      {flowers && <img className={styles.flowers} style={{ height: `${TALL.flowers * 100}%` }} src={thingOf('flowers')} alt="" loading={loading} draggable={false} />}
      {/* eslint-enable @next/next/no-img-element */}
    </>
  );
}

/** Company stands to the right of its person, so whoever is further left goes in front. */
const depth = (back: boolean, index: number) => (back ? 1 : 21) + 19 - index;
/** Where one of them stands, for a wide picture and for the tall one on phones. */
export const poseOf = (wide: Frame, tall: Frame, index: number) => {
  const [a, b] = [wide.poses[index], tall.poses[index]];
  return {
    '--x': `${a.x}%`, '--y': `${a.y}%`, '--h': `${a.h}%`, '--z': depth(a.back, index), '--px': `${b.x}%`, '--py': `${b.y}%`, '--ph': `${b.h}%`, '--pz': depth(b.back, index),
  } as CSSProperties;
};
export const framesFor = (count: number, me: number) => ({ wide: arrange(count, me, WIDE), tall: arrange(count, me, TALL_FRAME) });

/** Everybody in front of a place. `onPick` makes each of them a button. `always` keeps the wide arrangement, for small prints. */
export function Picture({ place, people, me, always, onPick, label, children }: {
  place: Look['place']; people: Standing[]; me: number; always?: boolean; onPick?: (id: string) => void; label?: string; children?: ReactNode;
}) {
  const { wide, tall } = framesFor(people.length, Math.max(0, me));
  return (
    <div className={styles.picture} data-place={place} data-always={always || undefined} style={{ backgroundImage: `url(${placeOf(place)})` }} role={label ? 'img' : undefined} aria-label={label}>
      {people.map((one, index) => {
        const pose = poseOf(wide, always ? wide : tall, index);
        return onPick
          ? <button key={one.id} type="button" className={styles.person} style={pose} data-arriving={one.arriving || undefined} onClick={() => onPick(one.id)} aria-label={one.name}><Figure {...one} eager /></button>
          : <span key={one.id} className={styles.person} style={pose}><Figure {...one} /></span>;
      })}
      {children}
    </div>
  );
}
