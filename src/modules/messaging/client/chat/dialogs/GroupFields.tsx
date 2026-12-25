'use client';

import { useRef, useState } from 'react';
import { Camera, LoaderCircle } from 'lucide-react';
import { PaperToggle } from '@/src/client/components/ui/PaperToggle';
import type { GroupRules } from '../../../shared/chat';
import { groupPhoto } from '../does';
import { useTell } from '../useTell';
import { shrink } from './shrink';
import parts from './parts.module.css';
import styles from './popups.module.css';

/** The group's picture; a tap picks another. */
export function GroupPicture({ url, onChange, disabled }: { url: string | null; onChange: (url: string | null) => void; disabled?: boolean }) {
  const input = useRef<HTMLInputElement>(null);
  const tell = useTell();
  const [busy, setBusy] = useState(false);
  const take = async (file: File | undefined) => {
    if (!file) return;
    setBusy(true);
    const url = await tell(shrink(file, 1024).then((small) => groupPhoto(small.file)));
    if (url) onChange(url);
    setBusy(false);
  };
  return (
    <div className={styles.picture}>
      <button type="button" disabled={disabled || busy} aria-label={url ? 'Change the picture' : 'Add a picture'} onClick={() => input.current?.click()}>
        {/* eslint-disable-next-line @next/next/no-img-element -- served by our own photo route */}
        {url && <img src={url} alt="" />}
        {busy ? <LoaderCircle className={parts.spin} aria-hidden="true" /> : <Camera aria-hidden="true" />}
      </button>
      {url && !disabled && <button type="button" className={styles.without} onClick={() => onChange(null)}>Remove</button>}
      <input ref={input} type="file" accept="image/*" hidden onChange={(event) => { void take(event.target.files?.[0]); event.target.value = ''; }} />
    </div>
  );
}

const RULES: [keyof GroupRules, string][] = [['write', 'Write'], ['media', 'Send photos and files'], ['add', 'Add people'], ['pin', 'Pin messages'], ['change', 'Change name and picture']];
/** What plain members may do. */
export function Rules({ rules, onChange }: { rules: GroupRules; onChange: (rules: GroupRules) => void }) {
  return <div className={styles.rules}>{RULES.map(([key, label]) => <PaperToggle key={key} label={label} on={rules[key]} disabled={key === 'media' && !rules.write} onChange={(on) => onChange({ ...rules, [key]: on })} />)}</div>;
}
