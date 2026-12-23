import type { Feat, Friend } from '@/src/modules/social/shared/contracts';
import { Face } from '@/src/modules/social/shared/face/Face';
import { ago } from '@/src/modules/social/shared/ago';
import type { Act } from './useSocial';
import styles from './BodyDoubling.module.css';

/** What everybody pulled off lately, me included. */
export function Feats({ feats, friends, act, busy }: { feats: Feat[]; friends: Friend[]; act: Act; busy: boolean }) {
  if (feats.length === 0) return null;
  return (
    <section className={styles.feats} aria-labelledby="feats">
      <h2 id="feats">Worth a cheer</h2>
      <ul>
        {feats.map(({ id, person, mine, number, text, at }) => (
          <li key={id}>
            <p data-plain={number === null || undefined}>{number !== null && <b>{number}</b>}{text}</p>
            <footer>
              <Face person={person} />
              <span><b>{mine ? 'You' : person.name}</b><small suppressHydrationWarning>{ago(at)}</small></span>
              {!mine && (friends.find((friend) => friend.id === person.id)?.cheered
                ? <small className={styles.sent}>Cheered</small>
                : <button type="button" className={styles.act} disabled={busy} onClick={() => act({ action: 'cheer', userId: person.id })} aria-label={`Cheer for ${person.name}`}>Cheer</button>)}
            </footer>
          </li>
        ))}
      </ul>
    </section>
  );
}
