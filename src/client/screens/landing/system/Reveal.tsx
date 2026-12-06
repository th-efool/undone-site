'use client';

import React, { useRef, type CSSProperties, type ElementType, type ReactNode } from 'react';
import { useInViewOnce } from './hooks';

export interface RevealProps {
  as?: ElementType;
  /** Stagger index: each step delays the reveal by 70ms. */
  index?: number;
  className?: string;
  style?: CSSProperties;
  children: ReactNode;
  id?: string;
}

/** Fades and lifts its content in once it enters the viewport. */
export function Reveal({ as: Tag = 'div', index = 0, className, style, children, id }: RevealProps) {
  const ref = useRef<HTMLElement>(null);
  const inView = useInViewOnce(ref);
  return (
    <Tag
      ref={ref}
      id={id}
      className={className}
      data-reveal=""
      data-in={inView ? 'true' : 'false'}
      style={{ ...style, ['--lx-i' as string]: index }}
    >
      {children}
    </Tag>
  );
}
