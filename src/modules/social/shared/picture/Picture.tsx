import type { CSSProperties, ReactNode } from 'react';
import { TALL, pictureOf, placeOf, thingOf, type Look } from '../look';
import { arrange, type Frame } from '../photo';
import styles from './Picture.module.css';

export interface Standing {
  id: string;
  name: string;
  /** What a screen reader says for the button, when it is more than the name. */
  says?: string;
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

/** Ties somebody in the photo to the same person in another view, so that they walk over instead of being swapped. */
export const walks = (id: string) => ({ viewTransitionName: `walks-${id.replace(/[^\w-]/g, '_')}` }) as CSSProperties;
/** One row with a place for everybody; a few people do not drift apart. On phones a place is wider, for the words under it. */
export const inRow = (count: number) => {
  const perRow = Math.max(5, count);
  return { wide: arrange(count, 0, { perRow, widest: 20 }), tall: arrange(count, 0, { perRow, widest: 100 / 3 }) };
};

/**
 * Everybody in front of a place. `onPick` makes each of them a button. `always` keeps the wide arrangement, for small prints;
 * `row` puts everybody next to each other, however many they are.
 */
export function Picture({ place, people, me, always, row, onPick, onHold, label, children }: {
  place: Look['place']; people: Standing[]; me: number; always?: boolean; row?: boolean; onPick?: (id: string) => void; /** Lifts somebody up: see `usePickUp`. */ onHold?: (event: React.PointerEvent<HTMLElement>) => void; label?: string; children?: ReactNode;
}) {
  const { wide, tall: phone } = row ? inRow(people.length) : framesFor(people.length, Math.max(0, me));
  const tall = always ? wide : phone;
  return (
    <div className={styles.picture} data-place={place} data-always={always || undefined} data-row={row || undefined} style={{ backgroundImage: `url(${placeOf(place)})` }} role={label ? 'img' : undefined} aria-label={label}>
      {people.map((one, index) => {
        const shared = { className: styles.person, style: poseOf(wide, tall, index), 'data-arriving': one.arriving || undefined };
        return onPick
          ? <button key={one.id} type="button" data-person={one.id} onPointerDown={onHold} onContextMenu={onHold && ((event) => event.preventDefault())} {...shared} style={{ ...shared.style, ...walks(one.id) }} onClick={() => onPick(one.id)} aria-label={one.says ?? one.name}><Figure {...one} eager /></button>
          : <span key={one.id} {...shared}><Figure {...one} /></span>;
      })}
      {children}
    </div>
  );
}
