'use client';

import { useMemo, useState } from 'react';
import { AlertCircle, ArrowRight, Check, Globe2, Loader2, Lock, X } from 'lucide-react';
import type { CohortReleaseReceipt, CohortWorkspace } from '@/src/modules/cohort-builder/shared/cohort-builder/contracts';
import { validateCohortReadiness } from '@/src/modules/cohort-builder/shared/cohort-builder/readiness';
import { BuilderDialog } from '../BuilderDialog';
import { requestCohortRelease, type ReleaseMode } from './ReleasePanel';
import styles from './LaunchDialog.module.css';

export interface LaunchDialogProps {
  workspace: CohortWorkspace;
  workspaceId: string;
  revision?: number;
  title: string;
  coverImage: string;
  seasonCount: number;
  momentCount: number;
  onClose: () => void;
  onReleased?: (receipt: CohortReleaseReceipt) => void;
}

/** The launch popup: pick who sees the cohort, then release it. */
export function LaunchDialog({
  workspace, workspaceId, revision, title, coverImage, seasonCount, momentCount, onClose, onReleased,
}: LaunchDialogProps) {
  const [mode, setMode] = useState<ReleaseMode>('private_activation');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const readiness = useMemo(() => validateCohortReadiness(workspace, mode), [workspace, mode]);

  const launch = async () => {
    if (!readiness.ready || busy) return;
    setBusy(true); setError(null);
    const expected = revision ?? (workspace as { revision?: number }).revision;
    const outcome = await requestCohortRelease(workspaceId, mode, expected);
    setBusy(false);
    if (!outcome.ok) { setError(outcome.message); return; }
    onReleased?.(outcome.receipt);
  };

  const choices: { value: ReleaseMode; icon: typeof Lock; name: string; line: string }[] = [
    { value: 'private_activation', icon: Lock, name: 'Just me', line: 'Private, only you can see it' },
    { value: 'public_publish', icon: Globe2, name: 'Everyone', line: 'Listed in Explore, anyone can join' },
  ];
  const isPublic = mode === 'public_publish';

  return (
    <BuilderDialog label="Publish cohort" onClose={onClose} backdrop className={styles.card}>
      <span className={styles.tape} aria-hidden="true" />
      <button type="button" className={styles.close} aria-label="Close publish dialog" onClick={onClose}>
        <X size={18} />
      </button>
      <p className={styles.eyebrow}>Ready when you are</p>
      <h3 className={styles.title}>Launch your <em>cohort</em></h3>

      <div className={styles.summary}>
        <figure className={styles.polaroid}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={coverImage} alt="" />
          <figcaption>{title}</figcaption>
        </figure>
        <dl className={styles.stats}>
          <div><dt>{seasonCount === 1 ? 'season' : 'seasons'}</dt><dd>{seasonCount}</dd></div>
          <div><dt>{momentCount === 1 ? 'moment' : 'moments'}</dt><dd>{momentCount}</dd></div>
          <div><dt>each</dt><dd>60–240<small>s</small></dd></div>
        </dl>
      </div>

      <div className={styles.choices} role="radiogroup" aria-label="Who can see it">
        {choices.map(({ value, icon: Icon, name, line }) => (
          <button
            key={value}
            type="button"
            role="radio"
            aria-checked={mode === value}
            className={styles.choice}
            onClick={() => { setMode(value); setError(null); }}
          >
            <span className={styles.choiceIcon}><Icon size={20} aria-hidden="true" /></span>
            <span className={styles.choiceText}><strong>{name}</strong><span>{line}</span></span>
            {mode === value && <span className={styles.tick}><Check size={14} aria-hidden="true" /></span>}
          </button>
        ))}
      </div>
      <div className={styles.noteRow}>
        <p>Public cohorts can’t be made private again.</p>
        {!isPublic && <span className={styles.hand}>you can share it later</span>}
      </div>

      {readiness.blockers.length > 0 && (
        <div className={styles.alert} role="alert">
          <AlertCircle size={16} aria-hidden="true" />
          <div><strong>Before you can launch</strong><ul>{readiness.blockers.map((b, i) => <li key={i}>{b}</li>)}</ul></div>
        </div>
      )}
      {error && (
        <div className={styles.alert} role="alert"><AlertCircle size={16} aria-hidden="true" /><p>{error}</p></div>
      )}

      <footer className={styles.footer}>
        <button type="button" className={styles.ghost} onClick={onClose}>Not yet</button>
        <button type="button" className={styles.go} disabled={!readiness.ready || busy} onClick={() => void launch()}>
          {busy
            ? <><Loader2 size={16} className="animate-spin" aria-hidden="true" />{isPublic ? 'Publishing…' : 'Starting…'}</>
            : <>{isPublic ? 'Publish publicly' : 'Start learning'} <ArrowRight size={17} aria-hidden="true" /></>}
        </button>
      </footer>
    </BuilderDialog>
  );
}
