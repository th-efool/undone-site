import Image from 'next/image';
import styles from './ChatAvatar.module.css';

interface Props {
  src: string;
  name: string;
  /** Communities use a cover tile, people a circle */
  square?: boolean;
  className?: string;
}

/** Mobile only: a picture, or the first letter when there is none. */
export function ChatAvatar({ src, name, square, className }: Props) {
  const hasPicture = src && src !== '/undone-logo.svg';
  const tint = [...name].reduce((sum, char) => sum + char.charCodeAt(0), 0) % 4;

  return (
    <span
      className={`${styles.avatar} ${square ? styles.square : ''} ${className ?? ''}`}
      data-tint={hasPicture ? undefined : tint}
      aria-hidden
    >
      {hasPicture ? (
        <Image src={src} alt="" fill sizes="96px" unoptimized={src.startsWith('http')} />
      ) : (
        name.trim().charAt(0).toUpperCase() || '#'
      )}
    </span>
  );
}
