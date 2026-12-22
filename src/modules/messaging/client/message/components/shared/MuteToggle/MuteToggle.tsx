import { Bell, BellOff } from 'lucide-react';
import styles from './MuteToggle.module.css';

interface Props {
  muted: boolean;
  onToggle(): void;
}

/** Mobile only: mutes the conversation on the account. */
export function MuteToggle({ muted, onToggle }: Props) {
  return (
    <button type="button" className={styles.toggle} aria-pressed={muted} onClick={onToggle}>
      {muted ? <BellOff size={20} /> : <Bell size={20} />}
      <span>{muted ? 'Unmute conversation' : 'Mute conversation'}</span>
    </button>
  );
}
