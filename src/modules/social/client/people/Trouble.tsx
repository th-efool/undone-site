'use client';

import { useState } from 'react';
import { PaperSheet, paper } from '@/src/client/components/ui/PaperSheet/PaperSheet';
import { useToast } from '@/src/client/hooks/useToast';
import { REPORT_REASONS, type ReportReason } from '@/src/modules/social/shared/people';
import { peopleApi } from '@/src/modules/social/shared/people-ui/api';
import type { TieState } from '@/src/modules/social/shared/people-ui/ties';
import styles from './Sheets.module.css';

export function BlockSheet({ name, onBlock, onClose }: { name: string; onBlock: () => void; onClose: () => void }) {
  return (
    <PaperSheet
      title={`Block ${name}?`} size="medium" onClose={onClose}
      footer={<><button type="button" className={paper.soft} onClick={onClose}>Not now</button><button type="button" className={paper.danger} onClick={() => { onClose(); onBlock(); }}>Block</button></>}
    >
      <p className={paper.lead}>{name} can’t find you, see your page or write to you any more, and you stop following each other. In groups you share you still see each other. We don’t tell them.</p>
    </PaperSheet>
  );
}

export function ReportSheet({ person, onDone, onClose }: { person: { id: string; name: string }; onDone: (next: TieState) => void; onClose: () => void }) {
  const toast = useToast();
  const [reason, setReason] = useState<ReportReason>();
  const [details, setDetails] = useState('');
  const [block, setBlock] = useState(true);
  const [busy, setBusy] = useState(false);
  const send = async () => {
    if (!reason || busy) return;
    setBusy(true);
    try {
      onDone(await peopleApi.act({ action: 'report', userId: person.id, reason, details: details.trim() || undefined, block }));
      toast.success(block ? `Your report is saved, and ${person.name} is blocked.` : 'Your report is saved.');
      onClose();
    } catch (problem) {
      toast.error((problem as Error).message);
      setBusy(false);
    }
  };
  return (
    <PaperSheet
      title={`Report ${person.name}`} size="medium" onClose={onClose} onSubmit={() => void send()}
      footer={<><button type="button" className={paper.soft} onClick={onClose}>Cancel</button><button type="submit" className={paper.main} disabled={!reason || busy}>Send</button></>}
    >
      <fieldset className={styles.reasons} aria-label="Reason">
        {Object.entries(REPORT_REASONS).map(([key, label]) => <label key={key}><input type="radio" name="reason" checked={reason === key} onChange={() => setReason(key as ReportReason)} />{label}</label>)}
      </fieldset>
      <label className={styles.field}>Anything else<textarea rows={3} maxLength={1000} value={details} onChange={(event) => setDetails(event.target.value)} /></label>
      <label className={styles.check}><input type="checkbox" checked={block} onChange={(event) => setBlock(event.target.checked)} />Block {person.name} too</label>
    </PaperSheet>
  );
}
