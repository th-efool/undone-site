import React, { useEffect, useRef } from 'react';

/** Does it once when pressed. Held down, it goes on until it is let go. */
export function HoldButton({ onStep, ...rest }: { onStep: () => void } & Omit<React.ButtonHTMLAttributes<HTMLButtonElement>, 'type' | 'onClick'>) {
  const step = useRef(onStep);
  const timer = useRef(0);
  const ran = useRef(false);
  useEffect(() => { step.current = onStep; });
  useEffect(() => () => window.clearTimeout(timer.current), []);
  const again = (wait: number) => { timer.current = window.setTimeout(() => { ran.current = true; step.current(); again(110); }, wait); };
  const stop = () => window.clearTimeout(timer.current);
  return (
    <button
      {...rest} type="button"
      onPointerDown={(event) => { if (event.button) return; stop(); ran.current = false; again(420); }}
      onPointerUp={stop} onPointerLeave={stop} onPointerCancel={stop} onContextMenu={(event) => event.preventDefault()}
      onClick={() => { if (ran.current) ran.current = false; else onStep(); }}
    />
  );
}
