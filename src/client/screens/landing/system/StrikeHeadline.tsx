'use client';

import React, { useRef, type ElementType, type ReactNode } from 'react';
import clsx from 'clsx';
import { useInViewOnce } from './hooks';

export interface StrikeHeadlineProps {
  as?: ElementType;
  /** The old assumption. Rendered as one text node, then struck through in ink. */
  problem: string;
  /** The answer that writes in after the strike. */
  answer: ReactNode;
  className?: string;
  id?: string;
}

/**
 * The landing's signature device: the problem statement is crossed out ("undone"),
 * then the answer wipes in. Both strings stay real, readable text; the ink is decorative.
 */
export function StrikeHeadline({ as: Tag = 'h2', problem, answer, className, id }: StrikeHeadlineProps) {
  const ref = useRef<HTMLElement>(null);
  const inView = useInViewOnce(ref, { threshold: 0.4 });

  return (
    <Tag ref={ref} id={id} className={clsx('lx-h2 lx-strike', className)} data-in={inView ? 'true' : 'false'}>
      {/* The ink is a background stroke cloned onto every line box, so wrapped lines are all struck. */}
      <span className="lx-strike__problem">{problem}</span>{' '}
      <span className="lx-strike__answer">{answer}</span>
    </Tag>
  );
}
