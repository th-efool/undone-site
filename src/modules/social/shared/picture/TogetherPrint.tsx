import { WENT, type Seat, type SocialCard } from '../cards';
import { Crowd } from './Crowd';
import styles from './TogetherPrint.module.css';

type Over = Pick<Extract<SocialCard, { card: 'together' }>, 'minutes' | 'place' | 'seats'>;
/** Whoever stayed is in the print. Nobody is told that somebody left, so an empty one shows everybody. */
export const inPrint = ({ seats }: Pick<Over, 'seats'>) => { const stayed = seats.filter(({ left }) => !left); return stayed.length ? stayed : seats; };
/** "Maya: the last chapter, done". */
export const whatOf = ({ userId, name, doing, went }: Seat, me: string) => {
  const said = [doing, went && WENT[went].toLowerCase()].filter(Boolean).join(', ');
  return `${userId === me ? 'You' : name}${said && `: ${said}`}`;
};

/** What stays of a clock: the two of us, the place, and what each of us did. */
export function TogetherPrint({ clock, me }: { clock: Over; me: string }) {
  const seats = inPrint(clock);
  return (
    <div className={styles.print}>
      <div className={styles.scene}><Crowd scene={clock.place} people={seats.map(({ userId, look }) => ({ id: userId, look }))} /></div>
      <div className={styles.words}><b>{clock.minutes} minute{clock.minutes !== 1 && 's'}{seats.length > 1 && ', side by side'}</b>{seats.map((seat) => <span key={seat.userId}>{whatOf(seat, me)}</span>)}</div>
    </div>
  );
}
