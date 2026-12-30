'use client';

import Link from 'next/link';
import { RefreshCw } from 'lucide-react';
import { listOf } from '../stage';
import button from '../people-ui/Button.module.css';
import { LATER_MS } from './useLater';
import styles from './Tray.module.css';

export type TrayState = { kind: 'nudge'; ids: string[]; turn: number } | { kind: 'off'; id: string; name: string } | { kind: 'said'; text: string } | null;

/**
 * The line under the stage. It always has the same height, so nothing jumps. Usually it holds the one thing to do now; after a tap it says what is
 * about to happen, for as long as it can be taken back.
 */
export function Tray({ tray, names, line, more, go, hint, onMore, onUndo }: {
  tray: TrayState; names: string[]; line: string | null; more: boolean; go: { label: string; href: string } | null; hint: string; onMore: () => void; onUndo: () => void;
}) {
  const waits = tray?.kind === 'nudge' || tray?.kind === 'off';
  return (
    <div className={styles.tray} data-kind={tray?.kind}>
      <p role="status">
        {tray?.kind === 'nudge' ? <><b>Nudging {listOf(names)}.</b> {line ? `“${line}”` : 'Each gets a line of their own.'}</> : tray?.kind === 'off' ? <><b>{tray.name} goes back to your friends.</b> Your bracelet stays, and nobody is told.</> : tray?.kind === 'said' ? tray.text : hint}
      </p>
      {tray?.kind === 'nudge' && more && <button type="button" className={button.button} data-size="small" data-kind="white" aria-label="Another line" title="Another line" onClick={onMore}><RefreshCw aria-hidden="true" /><span>Another line</span></button>}
      {waits && <button type="button" className={button.button} data-size="small" onClick={onUndo}>Undo</button>}
      {!waits && go && <Link href={go.href} className={button.button} data-kind="blue">{go.label}</Link>}
      {waits && <i key={tray.kind === 'nudge' ? tray.ids.join() + tray.turn : tray.id} className={styles.time} style={{ animationDuration: `${LATER_MS}ms` }} aria-hidden="true" />}
    </div>
  );
}
