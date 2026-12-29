'use client';
import { Fragment, memo, type ReactNode } from 'react';
import type { Card } from './board';
import type { DropTarget } from './useCardDrag';

const SIZE = 20;

interface GroupProps {
  cards: Card[];
  start: number;
  /** The state of each card here (held, picked, open, timed), as one text to compare. */
  marks: string;
  /** The card in this group that the held card would land in front of. */
  before: string | null;
  slot: ReactNode;
  /** Everything else `render` reads. */
  look: readonly unknown[];
  render: (card: Card, index: number) => ReactNode;
}

const CardGroup = memo(
  function CardGroup({ cards, start, before, slot, render }: GroupProps) {
    return cards.map((card, at) => (
      <Fragment key={card.id}>
        {before === String(card.id) && slot}
        {render(card, start + at)}
      </Fragment>
    ));
  },
  (was, now) =>
    was.start === now.start &&
    was.marks === now.marks &&
    was.before === now.before &&
    was.cards.length === now.cards.length &&
    was.cards.every((card, at) => card === now.cards[at]) &&
    was.look.length === now.look.length &&
    was.look.every((value, at) => value === now.look[at]),
);

/** A column's cards in small groups, so dragging over a board of 1,000 cards only redraws the groups it passes. */
export function CardGroups({
  cards,
  drop,
  slot,
  mark,
  look,
  render,
}: {
  cards: Card[];
  /** Where the held card would land, when that is in this column. */
  drop: DropTarget | null;
  slot: ReactNode;
  mark: (card: Card) => string;
  look: readonly unknown[];
  render: (card: Card, index: number) => ReactNode;
}) {
  const groups: ReactNode[] = [];
  for (let start = 0; start < cards.length; start += SIZE) {
    const group = cards.slice(start, start + SIZE);
    const before = drop?.before ?? null;
    groups.push(
      <CardGroup
        key={start}
        cards={group}
        start={start}
        marks={group.map(mark).join()}
        before={before !== null && group.some(({ id }) => String(id) === before) ? before : null}
        slot={slot}
        look={look}
        render={render}
      />,
    );
  }
  return (
    <>
      {groups}
      {drop && drop.before === null && slot}
    </>
  );
}
