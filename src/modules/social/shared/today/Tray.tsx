'use client';

import Link from 'next/link';
import { Check, RefreshCw } from 'lucide-react';
import { listOf } from '../stage';
import button from '../people-ui/Button.module.css';
import { LATER_MS } from './useLater';
import styles from './Tray.module.css';

export type TrayState = { kind: 'nudge'; ids: string[]; turn: number } | { kind: 'off'; id: string; name: string } | { kind: 'said'; text: string } | null;

/**
 * The line under the stage. It always has the same height, so nothing jumps. Usually it holds the one thing to do now; after a tap it says what is
 * about to happen, for as long as it can be taken back.
 */
export function Tray({ tray, names, line, more, go, day, onMore, onUndo }: {
  tray: TrayState; names: string[]; line: string | null; more: boolean; go: { label: string; href: string } | null; /** How far my day is. */ day: { minutes: number; /** 0 to 1. */ share: number }; onMore: () => void; onUndo: () => void;
}) {
  const waits = tray?.kind === 'nudge' || tray?.kind === 'off';
  return (
    <div className={styles.tray} data-kind={tray?.kind}>
      {!tray && <div className={styles.day} data-done={!day.minutes || undefined}>
        {day.minutes > 0 ? <><i className={styles.bar} aria-hidden="true"><i style={{ width: `${day.share * 100}%` }} /></i><b>{day.minutes} min <span>left to learn</span></b></> : <><i className={styles.tick} aria-hidden="true"><Check /></i><b>Done for today</b></>}
      </div>}
      <p role="status" hidden={!tray}>
        {tray?.kind === 'nudge' ? <><b>Nudging {listOf(names)}</b>{line && <span>“{line}”</span>}</> : tray?.kind === 'off' ? <><b>{tray.name} is off the stage</b><span>Your bracelet stays</span></> : tray?.kind === 'said' ? tray.text : null}
      </p>
      {tray?.kind === 'nudge' && more && <button type="button" className={button.button} data-size="small" data-kind="white" aria-label="Another line" title="Another line" onClick={onMore}><RefreshCw aria-hidden="true" /><span>Another line</span></button>}
      {waits && <button type="button" className={button.button} data-size="small" onClick={onUndo}>Undo</button>}
      {!waits && go && <Link href={go.href} className={button.button} data-kind="blue">{go.label}</Link>}
      {waits && <i key={tray.kind === 'nudge' ? tray.ids.join() + tray.turn : tray.id} className={styles.time} style={{ animationDuration: `${LATER_MS}ms` }} aria-hidden="true" />}
    </div>
  );
}
