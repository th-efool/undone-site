'use client';

import { PaperSheet } from '@/src/client/components/ui/PaperSheet/PaperSheet';
import { PaperToggle } from '@/src/client/components/ui/PaperToggle';
import { AUDIENCES, AUDIENCE_LABELS, PARTS, PART_LABELS, type Audience, type MyProfilePatch, type MyProfileSettings, type SeenAs } from '@/src/modules/social/shared/people';
import button from '@/src/modules/social/shared/people-ui/Button.module.css';
import { EYES } from './eyes';
import styles from './Sheets.module.css';

/** Two switches and six parts. Every change counts at once. */
export function PrivacySheet({ settings, onChange, onLook, onClose }: { settings: MyProfileSettings; onChange: (patch: Pick<MyProfilePatch, 'open' | 'findable' | 'privacy'>) => void; onLook: (as: SeenAs) => void; onClose: () => void }) {
  return (
    <PaperSheet title="Who sees what" onClose={onClose}>
      <PaperToggle label="Anyone can follow me" line={settings.open ? 'They follow you right away' : 'You say yes first'} on={settings.open} onChange={(open) => onChange({ open })} />
      <PaperToggle label="People can find me by name" line={settings.findable ? 'In search, and under “You might know”' : 'Only friends, or with your exact username'} on={settings.findable} onChange={(findable) => onChange({ findable })} />
      <hr className={styles.rule} />
      <ul className={styles.parts}>
        {PARTS.map((part) => (
          <li key={part}>
            <span id={`part-${part}`}><b>{PART_LABELS[part].title}</b><small>{PART_LABELS[part].line}</small></span>
            <select value={settings.privacy[part]} aria-labelledby={`part-${part}`} onChange={(event) => onChange({ privacy: { [part]: event.target.value as Audience } })}>
              {AUDIENCES.map((audience) => <option key={audience} value={audience}>{AUDIENCE_LABELS[audience]}</option>)}
            </select>
          </li>
        ))}
      </ul>
      <hr className={styles.rule} />
      <div className={styles.eyes}>
        <b>See it as</b>
        {(Object.keys(EYES) as (SeenAs)[]).map((as) => <button key={as} type="button" className={button.button} data-kind="white" data-size="small" onClick={() => onLook(as)}>{EYES[as].button}</button>)}
      </div>
    </PaperSheet>
  );
}
