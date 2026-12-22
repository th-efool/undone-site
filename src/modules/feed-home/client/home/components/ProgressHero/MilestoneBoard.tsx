import type { CSSProperties } from 'react';
import type { BoardId } from './progressLook';
import styles from './MilestoneBoard.module.css';

export function getMilestone(count: number) {
  const target = [5, 10].find((step) => count <= step) ?? Math.ceil(count / 25) * 25;
  const from = target > 25 ? target - 25 : 0;
  return { target, dots: target - from, filled: count - from, left: target - count };
}

const WORDS: Record<BoardId, { one: string; zero: string; first: string; full: string }> = {
  dots: { one: 'dot', zero: 'Five dots to light up.', first: 'lights the first one', full: 'Every dot is lit.' },
  stars: { one: 'star', zero: 'Five stars to light up.', first: 'lights the first one', full: 'The whole sky is lit.' },
  windows: { one: 'light', zero: 'Five lights to switch on.', first: 'switches on the first one', full: 'Every light is on.' },
  books: { one: 'book', zero: 'Five books to shelve.', first: 'shelves the first one', full: 'The shelf is full.' },
  flowers: { one: 'flower', zero: 'Five flowers to grow.', first: 'grows the first one', full: 'Everything is in bloom.' },
};

const HEIGHT = 200;
const BRIGHT = ['#c8432b', '#ffc13d', '#1f2a8f', '#e98a5b', '#2a5a41', '#7fb2d6', '#08143d'];
const FLOWERS = ['#ffc13d', '#f28f79', '#fff4dc', '#e2543a', '#a9cdea'];
const STAR = 'M0,-1 L.26,-.34 L.95,-.31 L.41,.13 L.59,.81 L0,.42 L-.59,.81 L-.41,.13 L-.95,-.31 L-.26,-.34Z';

/** Five across. One row is drawn big, five rows small, so the card is never mostly empty. */
function place(index: number, total: number) {
  const rows = total / 5;
  const row = Math.floor(index / 5);
  const column = index % 5;
  const space = rows === 1 ? 150 : rows === 2 ? 92 : HEIGHT / 5;
  return { row, column, x: 25 + column * 50, space, floor: HEIGHT - (rows - 1 - row) * space };
}

/** Dots and stars wander a little and snake back, so a line can run through them. */
function wander(index: number, total: number, loose: boolean) {
  const { row, column, x, space, floor } = place(index, total);
  const wave = total === 5 ? [30, -30, 14, -44, -8][column] : loose ? ((index * 53) % 19) - 9 : 0;
  const across = row % 2 && loose ? 250 - x : x;
  return { x: across + (loose ? ((index * 37) % 17) - 8 : 0), y: floor - space / 2 + wave };
}

function Piece({ board, index, total, filled }: { board: BoardId; index: number; total: number; filled: boolean }) {
  const { column, x, space, floor } = place(index, total);
  if (board === 'dots') {
    const at = wander(index, total, false);
    return <circle className={filled ? styles.lit : styles.empty} cx={at.x} cy={at.y} r={total === 25 ? 15 : 20} />;
  }
  if (board === 'stars') {
    const at = wander(index, total, true);
    return (
      <g transform={`translate(${at.x} ${at.y}) scale(${total === 25 ? 12 : 19})`}>
        <path className={filled ? styles.lit : styles.empty} d={STAR} />
      </g>
    );
  }
  if (board === 'windows') {
    const tall = Math.min(space * 0.6, 58);
    return <rect className={filled ? styles.lit : styles.dark} x={x * 0.8 + 25 - 11} y={floor - space / 2 - tall / 2 - (total === 5 ? 10 : 0)} width={22} height={tall} rx={total === 25 ? 3 : 11} />;
  }
  if (board === 'books') {
    // Twenty-five stand side by side on two shelves; five across would squash them flat.
    const packed = total === 25;
    const shelf = Math.floor(index / 13);
    const x = packed ? 10 + (index % 13) * 19.2 : place(index, total).x;
    const bottom = packed ? HEIGHT - (1 - shelf) * 96 : floor;
    const tall = (packed ? 78 : space - 16) * [0.92, 0.74, 1, 0.82, 0.9][(index * 3) % 5];
    const wide = packed ? [17, 15, 18, 16, 18][(index * 2) % 5] : [34, 28, 38, 30, 36][(index * 2) % 5];
    const top = bottom - 5 - tall;
    return filled ? (
      <g>
        <rect x={x - wide / 2} y={top} width={wide} height={tall} rx="2.5" fill={BRIGHT[(index * 3) % BRIGHT.length]} />
        <path d={`M${x - wide / 2},${top + tall * 0.2}h${wide}M${x - wide / 2},${top + tall * 0.8}h${wide}`} stroke="#fff4dc" strokeWidth="2" opacity="0.75" />
      </g>
    ) : <rect className={styles.gap} x={x - wide / 2 + 1} y={top} width={wide - 2} height={tall - 1} rx="2.5" />;
  }
  const tall = (space - (total === 25 ? 12 : 30)) * [0.86, 1, 0.74, 0.94, 0.8][(index * 3) % 5];
  const size = total === 25 ? 4.6 : 9;
  const head = floor - (filled ? tall : tall * 0.4);
  return (
    <g>
      <path className={styles.stem} d={`M${x},${floor}V${head}M${x},${floor - tall * 0.14}q${size * 1.6},${-size * 0.2} ${size * 1.8},${-size * 1.6}q${-size * 1.8},0 ${-size * 1.8},${size * 1.6}`} />
      {filled ? (
        <g fill={FLOWERS[(index + column) % FLOWERS.length]}>
          {[0, 72, 144, 216, 288].map((turn) => <circle key={turn} cx={x} cy={head - size} r={size * 0.86} transform={`rotate(${turn} ${x} ${head})`} />)}
          <circle cx={x} cy={head} r={size * 0.7} fill="#6b3f1d" />
        </g>
      ) : <circle className={styles.bud} cx={x} cy={head} r={size * 0.6} />}
    </g>
  );
}

function Setting({ board, total, filled }: { board: BoardId; total: number; filled: number }) {
  const rows = total / 5;
  const { space } = place(0, total);
  const top = HEIGHT - rows * space;
  if (board === 'stars' || board === 'dots') {
    if (board === 'dots' && total !== 5) return null;
    const line = Array.from({ length: board === 'stars' ? filled : total }, (_, index) => {
      const { x, y } = wander(index, total, board === 'stars');
      return `${x},${y}`;
    }).join(' ');
    return <polyline className={board === 'stars' ? styles.joined : styles.route} points={line} pathLength={1} />;
  }
  if (board === 'windows') {
    return (
      <>
        <path className={styles.roof} d={rows === 5 ? `M18,${top + 4}V${top - 4}H232V${top + 4}Z` : `M12,${top + 8}L125,${top - 34}L238,${top + 8}Z`} />
        <path className={styles.wall} d={`M25,${top + 3}H225V${HEIGHT}H25Z`} />
      </>
    );
  }
  const [levels, apart] = board === 'books' && rows === 5 ? [2, 96] : [rows, space];
  return Array.from({ length: levels }, (_, row) => (
    <path key={row} className={board === 'books' ? styles.shelf : styles.soil} d={`M0,${HEIGHT - row * apart - 2}H250`} />
  ));
}

export function MilestoneBoard({ board, count, noun }: { board: BoardId; count: number; noun: string }) {
  const { target, dots, filled, left } = getMilestone(count);
  const words = WORDS[board];
  return (
    <section className={styles.card} data-board={board} data-full={left === 0 || undefined} aria-label="Next milestone">
      <svg className={styles.board} viewBox={`-2 ${dots === 25 ? -6 : 0} 254 ${dots === 25 ? 208 : 202}`} aria-hidden="true">
        <Setting board={board} total={dots} filled={filled} />
        {Array.from({ length: dots }, (_, index) => (
          <g
            key={index}
            className={index === filled ? styles.next : styles.piece}
            data-filled={index < filled || undefined}
            style={{ '--i': index } as CSSProperties}
          >
            <Piece board={board} index={index} total={dots} filled={index < filled} />
          </g>
        ))}
      </svg>
      <div>
        <h2>{count === 0 ? words.zero : left === 0 ? `That’s ${target}!` : `${left} more and you’re at ${target}.`}</h2>
        <p>
          {count === 0 ? `Your first finished piece ${words.first}.`
            : left === 0 ? `${words.full} Your next ${noun} starts a new board.`
            : `Every ${words.one} is a ${noun} you finished.`}
        </p>
      </div>
    </section>
  );
}
