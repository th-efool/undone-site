import { PaperSheet } from '@/src/client/components/ui/PaperSheet/PaperSheet';
import type { Look } from '../look';
import { Creature, type Mood } from './Creature';
import styles from './SceneSheet.module.css';

/** A paper that begins with somebody standing there, and perhaps something beside them. */
export function SceneSheet({ title, look, mood, thing, onClose, children }: { title: string; look: Look; mood?: Mood; thing?: string | null; onClose: () => void; children: React.ReactNode }) {
  return (
    <PaperSheet title={title} onClose={onClose}>
      <div className={styles.scene} aria-hidden="true">
        <Creature look={look} mood={mood} />
        {/* eslint-disable-next-line @next/next/no-img-element -- small fixed pictures of the site's own */}
        {thing && <img key={thing} src={thing} alt="" />}
      </div>
      {children}
    </PaperSheet>
  );
}
export const sceneStyles = styles;
