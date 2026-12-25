import type { Place as Scene } from '@/src/modules/messaging/shared/chat';
import { pictureOf, placeOf, type Look, type Place } from '../look';
import styles from './Crowd.module.css';

const MOST = 5;
export const sceneOf = (place: Scene) => `/images/chat/${place}.webp`;

/** A small picture of a few people from the knees up, in front of one of their places or of a chat's. Its parent sets the height. */
export function Crowd({ people, place, scene, label }: { people: { id: string; look: Look; pencil?: boolean }[]; place?: Place; scene?: Scene; label?: string }) {
  // Whoever is in colour first gets a place, but everybody keeps their order.
  const shown = new Set([...people].sort((a, b) => Number(!!a.pencil) - Number(!!b.pencil)).slice(0, MOST));
  return (
    <div className={styles.crowd} data-many={shown.size > 3 || undefined} data-scene={scene} style={{ backgroundImage: `url(${scene ? sceneOf(scene) : placeOf(place!)})` }} role={label ? 'img' : undefined} aria-label={label}>
      {/* eslint-disable-next-line @next/next/no-img-element -- small fixed pictures of the site's own */}
      {people.filter((one) => shown.has(one)).map((one) => <img key={one.id} src={pictureOf(one.look, one.pencil)} alt="" loading="lazy" draggable={false} />)}
    </div>
  );
}
/** Only the drawn head, for places as small as a photo of somebody. `--head` sets the size. */
export const Head = ({ look }: { look: Look }) => <i className={styles.head} style={{ backgroundImage: `url(${pictureOf(look)})` }} aria-hidden="true" />;
