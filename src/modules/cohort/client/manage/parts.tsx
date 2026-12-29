'use client';

import { useState } from 'react';
import clsx from 'clsx';
import { MoreHorizontal, Undo2 } from 'lucide-react';
import { PaperMenu, type MenuItem } from '@/src/client/components/ui/PaperMenu';
import { PaperSheet, paper } from '@/src/client/components/ui/PaperSheet/PaperSheet';
import { Face } from '@/src/modules/social/shared/face/Face';
import { ago } from '@/src/modules/social/shared/ago';
import type { HistoryLine, RequestLine } from '@/src/modules/cohort/shared/manage';
import { useChange, useHead } from './useManage';
import styles from './Manage.module.css';

/** A small burst, for whatever Claude does here. */
export function ClaudeMark(props: React.SVGProps<SVGSVGElement>) {
  return <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" {...props}>{[0, 30, 60, 90, 120, 150].map((turn) => <path key={turn} d="M12 3v18" transform={`rotate(${turn} 12 12)`} />)}</svg>;
}

/** The first picture that loads, else our painted one. */
export function Cover({ pictures, painted, className }: { pictures: string[]; painted: string; className?: string }) {
  const [bad, setBad] = useState<string[]>([]);
  const src = pictures.find((picture) => !bad.includes(picture)) ?? painted;
  const check = (image: HTMLImageElement) => { if (src !== painted && image.naturalWidth && image.naturalWidth < 200) setBad([...bad, src]); };
  // eslint-disable-next-line @next/next/no-img-element -- pictures live on whatever host the source had
  return <img key={src} className={clsx(styles.cover, className)} src={src} alt="" referrerPolicy="no-referrer" onLoad={(event) => check(event.currentTarget)} onError={() => { if (src !== painted) setBad([...bad, src]); }} />;
}

export function Top({ title, line, children }: { title: string; line?: string; children?: React.ReactNode }) {
  return <header className={styles.top}><div><h1>{title}</h1>{line && <p>{line}</p>}</div>{children && <div className={styles.acts}>{children}</div>}</header>;
}

/** Until a page is there: grey shapes, a sentence when it failed. */
export function Waiting({ of, tall }: { of: { isError: boolean; error: unknown; refetch: () => unknown }; tall?: boolean }) {
  if (!of.isError) return <div className={styles.waiting} data-tall={tall || undefined} role="status" aria-label="Loading"><i /><i /><i /></div>;
  return <div className={styles.empty} role="alert"><b>This didn’t load</b><p>{(of.error as Error).message}</p><button type="button" className={paper.soft} onClick={() => void of.refetch()}>Try again</button></div>;
}
export function Empty({ title, line, picture, children }: { title: string; line?: string; picture?: string; children?: React.ReactNode }) {
  return (
    <div className={styles.empty}>
      {/* eslint-disable-next-line @next/next/no-img-element -- our own small painting */}
      {picture && <img src={`/images/creation/thumbs/${picture}.webp`} alt="" width={132} height={132} />}
      <b>{title}</b>{line && <p>{line}</p>}{children}
    </div>
  );
}

/** Three dots with a menu. On phones it comes up from the bottom. */
export function Dots({ label, items }: { label: string; items: (MenuItem | false | null | undefined)[] }) {
  const [at, setAt] = useState<HTMLElement | null>(null);
  if (!items.some(Boolean)) return <span className={styles.nodots} />;
  return (
    <>
      <button type="button" className={styles.dots} aria-haspopup="menu" aria-label={`More for ${label}`} onClick={(event) => setAt(event.currentTarget)}><MoreHorizontal aria-hidden="true" /></button>
      {at && <PaperMenu at={at} label={label} items={items} onClose={() => setAt(null)} />}
    </>
  );
}

/** Tabs that are filters: one is always on. */
export function Pick<T extends string>({ label, all, on, onPick }: { label: string; all: { key: T; name: string; count?: number }[]; on: T; onPick: (key: T) => void }) {
  return <div className={styles.pick} role="group" aria-label={label}>{all.map(({ key, name, count }) => <button key={key} type="button" aria-pressed={on === key} onClick={() => onPick(key)}>{name}{count ? <span>{count.toLocaleString('en')}</span> : null}</button>)}</div>;
}

/** Asks once more before something bigger. `typed`: these words have to be written first. */
export function Sure({ title, yes, danger, typed, busy, onYes, onClose, children }: { title: string; yes: string; danger?: boolean; typed?: string; busy?: boolean; onYes: (typed: string) => void; onClose: () => void; children?: React.ReactNode }) {
  const [text, setText] = useState('');
  return (
    <PaperSheet title={title} size="medium" onClose={onClose} onSubmit={() => { if (typed === undefined || text.trim() === typed.trim()) onYes(text); }}
      footer={<><button type="button" className={paper.soft} onClick={onClose}>Not now</button><button type="submit" className={danger ? paper.danger : paper.main} disabled={busy || (typed !== undefined && text.trim() !== typed.trim())}>{yes}</button></>}>
      {children}
      {typed !== undefined && <label className={styles.field}><span>Type “{typed}” to go on</span><input value={text} onChange={(event) => setText(event.target.value)} autoComplete="off" autoCapitalize="off" spellCheck={false} /></label>}
    </PaperSheet>
  );
}

/** What Claude prepared, or an offer, with a yes and a no. */
export function Requests({ all }: { all: RequestLine[] }) {
  const { title } = useHead();
  const change = useChange<{ done: boolean }>();
  const [sure, setSure] = useState<RequestLine | null>(null);
  const answer = (one: RequestLine, yes: boolean, typed?: string) => change.mutate({ area: 'requests', body: { request: one.id, yes, title: typed }, said: yes ? 'Done.' : 'Fine, nothing happens.' }, { onSettled: () => setSure(null) });
  if (!all.length) return null;
  return (
    <ul className={styles.requests}>
      {all.map((one) => (
        <li key={one.id}>
          <i aria-hidden="true">{one.key ? <ClaudeMark /> : '🤝'}</i>
          <div>
            <b>{one.title}</b>
            <p>{one.line}</p>
            {one.note && <blockquote>{one.note}</blockquote>}
            <small>{one.key ? `Prepared by Claude (${one.key}) for ${one.by}` : `From ${one.by}`}, {ago(one.at)}</small>
          </div>
          <span>
            <button type="button" className={paper.soft} disabled={change.isPending} onClick={() => answer(one, false)}>No</button>
            <button type="button" className={paper.main} disabled={change.isPending} onClick={() => (one.kind === 'delete' ? setSure(one) : answer(one, true))}>{one.kind === 'own' ? 'Take it over' : 'Yes, do it'}</button>
          </span>
        </li>
      ))}
      {sure && <Sure title={sure.title} yes="Delete for good" danger typed={title} busy={change.isPending} onYes={(typed) => answer(sure, true, typed)} onClose={() => setSure(null)}><p className={paper.lead}>{sure.line}</p></Sure>}
    </ul>
  );
}

/** Changes, newest first. Each opens to show before and after. */
export function Changes({ lines, short }: { lines: HistoryLine[]; short?: boolean }) {
  const change = useChange();
  return (
    <ul className={styles.changes}>
      {lines.map((line) => {
        const text = <span><span><b>{line.via === 'claude' ? `Claude, for ${line.by.name}` : line.by.name}</b> {line.what}</span><small>{ago(line.at)}{line.undo === 'done' && ', taken back'}</small></span>;
        return (
          <li key={line.id} data-undone={line.undo === 'done' || undefined}>
            {line.via === 'claude' ? <i className={styles.burst}><ClaudeMark aria-hidden="true" /></i> : <Face person={line.by} />}
            {!short && line.items.length > 0 ? (
              <details>
                <summary>{text}</summary>
                <dl>{line.items.map((item, index) => <div key={index}><dt>{item.label}</dt>{(item.before || item.after) && <dd>{item.before && <del>{item.before}</del>}{item.after && <ins>{item.after}</ins>}</dd>}</div>)}</dl>
              </details>
            ) : text}
            {line.undo === 'can' && <button type="button" className={styles.small} disabled={change.isPending} aria-label={`Undo: ${line.what}`} onClick={() => change.mutate({ area: 'undo', body: { change: line.id }, said: 'Taken back.' })}><Undo2 aria-hidden="true" />Undo</button>}
          </li>
        );
      })}
    </ul>
  );
}

/** On a phone a row can be pushed aside for its quickest actions. The same ones are in its menu, so nothing depends on it. */
export function Swipe({ actions, children, className }: { actions: { label: string; danger?: boolean; onPick: () => void }[]; children: React.ReactNode; className?: string }) {
  return (
    <div className={clsx(styles.swipe, className)}>
      <div>{children}</div>
      {actions.length > 0 && <span aria-hidden="true">{actions.map(({ label, danger, onPick }) => <button key={label} type="button" tabIndex={-1} data-danger={danger || undefined} onClick={(event) => { event.currentTarget.closest(`.${styles.swipe}`)?.scrollTo({ left: 0, behavior: 'smooth' }); onPick(); }}>{label}</button>)}</span>}
    </div>
  );
}
