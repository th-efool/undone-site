import type { Shape, Wear as Kind } from '../look';

const INK = '#0b1445';
/** Where a hat sits (`head`: x, y of the brim, scale), how wide the neck is, and where a band over the head begins. */
export const ANCHORS: Readonly<Record<Shape, { head: readonly [number, number, number]; half: number; band: number }>> = {
  round: { head: [60, 18, 1.1], half: 53, band: 0 }, bean: { head: [56, 14, 1], half: 56, band: 0 }, box: { head: [56, 12, 1.05], half: 56, band: 0 }, tall: { head: [46, 18, 0.95], half: 46, band: 0 },
  hill: { head: [68, 14, 1], half: 60, band: 0 }, ear: { head: [56, 30, 0.82], half: 52, band: 24 }, drop: { head: [56, 42, 0.95], half: 53, band: 26 },
};
const LEAVES = [[-36, 2, -95], [-27, -7, -5], [-15, -13, -55], [0, -15, 35], [15, -13, -15], [27, -7, 75], [36, 2, 25]] as const;

const HEAD: Partial<Record<Kind, React.ReactNode>> = {
  bobble: <><circle cy="-36" r="8" fill="#fff" /><path d="M-29-2C-29-40 29-40 29-2z" fill="#d9503f" /><rect x="-34" y="-9" width="68" height="14" rx="7" fill="#fff" /></>,
  cap: <><path d="M-30 0C-30-36 28-36 28 0z" fill="#2f5fa8" /><path d="M14 0h30q8 0 8 7H-30V0z" fill="#244a86" /></>,
  straw: <><path d="M-24-4C-24-36 24-36 24-4z" fill="#f2d48a" /><path d="M-24-10h48v8h-48z" fill="#d9503f" stroke="none" /><ellipse cy="1" rx="48" ry="8" fill="#f2d48a" /></>,
  crown: <path d="M-28 2V-26L-14-13L0-30L14-13L28-26V2z" fill="#f3c33d" />,
  wreath: <>{LEAVES.map(([x, y, turn], index) => <ellipse key={x} rx="9" ry="5.5" strokeWidth="2.5" transform={`translate(${x} ${y}) rotate(${turn})`} fill={index % 2 ? '#3f7d4e' : '#5fa06a'} />)}<g fill="#d9503f" stroke="none"><circle cx="-21" cy="-9" r="4" /><circle cy="-7" r="4" /><circle cx="21" cy="-9" r="4" /></g></>,
};
const SIDE: Partial<Record<Kind, React.ReactNode>> = {
  ribbon: <><path d="M0 0C-8-14-24-14-22 0s14 14 22 0z" fill="#fff" /><path d="M0 0C8-14 24-14 22 0S8 14 0 0z" fill="#fff" /><circle r="5" fill="#d9503f" /></>,
  daisy: <g strokeWidth="2.5">{[0, 60, 120, 180, 240, 300].map((turn) => <circle key={turn} cy="-10" r="7" fill="#fff" transform={`rotate(${turn})`} />)}<circle r="7" fill="#f3c33d" /></g>,
};

/** One thing on a creature, drawn over its body. `eyes`: how far down they are. */
export function Wear({ kind, shape, middle, eyes }: { kind: Kind; shape: Shape; middle: number; eyes: number }) {
  const { head: [x, y, scale], half, band } = ANCHORS[shape];
  const about = { stroke: INK, strokeWidth: 4, strokeLinejoin: 'round', strokeLinecap: 'round' } as const;
  if (HEAD[kind]) return <g {...about} data-wear="head" transform={`translate(${x} ${y}) scale(${scale})`}><g>{HEAD[kind]}</g></g>;
  if (SIDE[kind]) return <g {...about} transform={`translate(${x + 24 * scale} ${y + 2}) rotate(18) scale(${Math.max(0.8, scale)})`}>{SIDE[kind]}</g>;
  if (kind === 'glasses') return <g {...about} data-wear="eyes" strokeWidth={3.5} fill="none" transform={`translate(${middle} ${eyes})`}><g><circle cx="-19" r="11" /><circle cx="19" r="11" /><path d="M-8-2q8-5 16 0" /></g></g>;
  if (kind === 'phones') return (
    <g {...about}>
      <path d={`M${middle - half} ${eyes}C${middle - half} ${band - 14} ${middle + half} ${band - 14} ${middle + half} ${eyes}`} fill="none" strokeWidth="7" />
      {[middle - half - 9, middle + half - 7].map((left) => <rect key={left} x={left} y={eyes - 14} width="16" height="30" rx="8" fill="#fff" />)}
    </g>
  );
  return <g {...about} fill="#d9503f" transform={`translate(${middle} ${eyes + 30})`}><path d="M16 8l3 18h15l-3-20z" /><path d={`M${-half}-8Q0 8 ${half}-8V6Q0 22${-half} 6z`} /></g>;
}
