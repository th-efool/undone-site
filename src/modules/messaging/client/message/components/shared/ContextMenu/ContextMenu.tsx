import { useEffect, useRef, useState } from 'react';
import { SmilePlus, X } from 'lucide-react';
import { quickReactions, reactionEmojis } from '../../../constants';
import styles from './ContextMenu.module.css';

export interface ContextMenuItem {
  label: string;
  icon?: React.ReactNode;
  danger?: boolean;
  kbd?: string;
  /** Show in only one of the two layouts: desktop popover or mobile sheet */
  only?: 'desktop' | 'mobile';
  onClick(): void;
}

interface Props {
  items: ContextMenuItem[];
  x: number;
  y: number;
  onClose(): void;
  /** Mobile sheet: shows a reaction row above the actions */
  onReact?(emoji: string): void;
}

export function ContextMenu({ items, x, y, onClose, onReact }: Props) {
  const ref = useRef<HTMLDivElement>(null);
  const [allEmojis, setAllEmojis] = useState(false);
  const [confirming, setConfirming] = useState<string | null>(null);

  const run = (item: ContextMenuItem) => {
    // The sheet asks before a destructive action: a thumb slips more easily than a cursor.
    if (item.danger && confirming !== item.label && window.matchMedia('(max-width: 768px)').matches) {
      setConfirming(item.label);
      return;
    }
    item.onClick();
    onClose();
  };

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) onClose();
    };
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleKey);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleKey);
    };
  }, [onClose]);

  // Clamp position to viewport
  const menuWidth = 200;
  const menuHeight = items.length * 44 + 16;
  const maxX = Math.max(8, window.innerWidth - menuWidth - 8);
  const maxY = Math.max(8, (typeof window !== 'undefined' ? window.innerHeight : 700) - menuHeight - 8);
  const clampedX = Math.min(x, maxX);
  const clampedY = Math.min(y, maxY);

  return (
    <>
      <div className={styles.overlay} onClick={onClose} aria-hidden />
      <nav ref={ref} className={styles.menu} style={{ left: clampedX, top: clampedY }} role="menu">
        <div className={styles.sheetHead}>
          <i aria-hidden />
          <button type="button" aria-label="Close" onClick={onClose}>
            <X size={20} />
          </button>
        </div>
        {onReact && (
          <div className={`${styles.reactions} ${allEmojis ? styles.allEmojis : ''}`}>
            {(allEmojis ? reactionEmojis : quickReactions).map((emoji) => (
              <button
                key={emoji}
                type="button"
                aria-label={`React with ${emoji}`}
                onClick={() => { onReact(emoji); onClose(); }}
              >
                {emoji}
              </button>
            ))}
            {!allEmojis && (
              <button type="button" aria-label="More reactions" onClick={() => setAllEmojis(true)}>
                <SmilePlus size={22} />
              </button>
            )}
          </div>
        )}
        {items.map((item, i) => (
          <button
            key={i}
            type="button"
            className={`${styles.item}${item.danger ? ` ${styles.danger}` : ''}${item.only ? ` ${styles[item.only]}` : ''}`}
            onClick={() => run(item)}
            role="menuitem"
          >
            {item.icon && <span className={styles.icon}>{item.icon}</span>}
            {confirming === item.label ? `Tap again to ${item.label.toLowerCase()}` : item.label}
            {item.kbd && <kbd className={styles.kbd}>{item.kbd}</kbd>}
          </button>
        ))}
      </nav>
    </>
  );
}
