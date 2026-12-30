import { ITEMS, pictureOf, placeOf, thingOf, type Company, type Face, type Outfit, type Place } from '../look';
import { carryFrom } from '@/src/client/feel/carry';
import { stage } from './Stage';

type Kind = { kind: 'outfit'; items: readonly Outfit[]; face: Face } | { kind: 'face'; items: readonly Face[]; outfit: Outfit } | { kind: 'company'; items: readonly Company[] } | { kind: 'place'; items: readonly Place[] };

/** Things to choose from. What is not theirs yet is still a pencil drawing, with how to get it underneath. */
export function Tiles({ chosen, onChoose, owned, disabled, ...set }: Kind & { chosen: string | null; onChoose: (item: string) => void; owned?: readonly string[]; disabled?: boolean }) {
  return (
    <div className={stage.tiles}>
      {set.items.map((item, index) => {
        const far = !!owned && set.kind !== 'face' && !owned.includes(item);
        const src = set.kind === 'outfit' ? pictureOf({ face: set.face, outfit: item as Outfit }, far)
          : set.kind === 'face' ? pictureOf({ face: item as Face, outfit: set.outfit })
            : set.kind === 'company' ? thingOf(item as Company, far) : placeOf(item as Place);
        const thing = ITEMS[item as Outfit] as (typeof ITEMS)[Outfit] | undefined;
        return (
          <button
            key={item} type="button" className={stage.tile} data-kind={set.kind === 'company' ? 'thing' : set.kind} data-far={far || undefined} disabled={disabled}
            aria-pressed={chosen === item} aria-label={`${thing?.name ?? `Face ${index + 1}`}${far ? `. Not yours yet: ${thing?.how}` : ''}`} onDragStart={(event) => event.preventDefault()} onClick={() => onChoose(item)}
            onPointerDown={(event) => {
              const el = event.currentTarget;
              // Pulled over to them, they put it on.
              if (!disabled) carryFrom(event, () => ({ el, most: 150, goal: (under) => { const them = under.closest<HTMLElement>('[data-wears]'); return them && { el: them, says: 'Try it on', run: () => { if (chosen !== item) onChoose(item); } }; } }), { touch: true });
            }}
          >
            {/* eslint-disable-next-line @next/next/no-img-element -- small fixed pictures of the site's own */}
            <img src={src} alt="" loading="lazy" />
            {far && <small>{thing?.how}</small>}
          </button>
        );
      })}
    </div>
  );
}
