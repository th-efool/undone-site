import { DMReaction } from '../../../../models';
import styles from './MessageReaction.module.css';
interface Props {
  reactions?: DMReaction[];
  outgoing?: boolean;
  onReaction?(emoji: string): void;
}
export function MessageReaction({ reactions, outgoing, onReaction }: Props) {
  if (!reactions?.length) return null;
  return (
    <div className={`${styles.reactions} ${outgoing ? styles.outgoing : ''}`}>
      {reactions.map((reaction) => (
        <button
          key={reaction.emoji}
          type="button"
          aria-pressed={Boolean(reaction.reactedByMe)}
          onClick={() => onReaction?.(reaction.emoji)}
        >
          {reaction.emoji} <span>{reaction.count}</span>
        </button>
      ))}
    </div>
  );
}
