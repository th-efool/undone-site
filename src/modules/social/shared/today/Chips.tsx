import { Award, Check, CalendarDays, CircleDashed, Eye, Flame, GraduationCap, Hand, HandHeart, Heart, Play, Pointer, Shield, Shirt, Users, type LucideIcon } from 'lucide-react';
import styles from './Chips.module.css';

const ICONS = { check: Check, day: CalendarDays, eye: Eye, flame: Flame, bead: CircleDashed, course: GraduationCap, hand: Hand, promise: HandHeart, heart: Heart, play: Play, shield: Shield, wear: Shirt, frame: Award, nudge: Pointer, side: Users } satisfies Record<string, LucideIcon>;
/** A fact in a word or two. `figure` is the part to see first. */
export interface Chip { icon: keyof typeof ICONS; figure?: string; text: string }

/** What a sentence would say, to be taken in at a glance. */
export function Chips({ chips }: { chips: readonly Chip[] }) {
  return <ul className={styles.chips} data-tiles={(chips.length > 2 && chips.length < 5 && chips.every(({ text }) => text.length < 18)) || undefined}>{chips.map(({ icon, figure, text }) => { const Icon = ICONS[icon]; return <li key={text}><Icon aria-hidden="true" /><span>{figure && <b>{figure}</b>} {text}</span></li>; })}</ul>;
}

/** What partners get out of it: the same three things wherever it is offered. */
export const PARTNER_CHIPS: readonly Chip[] = [{ icon: 'eye', text: 'See their day' }, { icon: 'nudge', text: 'Nudge' }, { icon: 'bead', text: 'Bracelet' }];
