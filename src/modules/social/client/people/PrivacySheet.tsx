'use client';

import { useState } from 'react';
import { PaperSheet } from '@/src/client/components/ui/PaperSheet/PaperSheet';
import { PaperToggle } from '@/src/client/components/ui/PaperToggle';
import {
  AUDIENCES,
  AUDIENCE_LABELS,
  maySee,
  PARTS,
  PART_LABELS,
  type Audience,
  type MyProfilePatch,
  type MyProfileSettings,
  type SeenAs,
  type Tie,
} from '@/src/modules/social/shared/people';
import button from '@/src/modules/social/shared/people-ui/Button.module.css';
import { type MessageAudience, type NudgeFrequency } from '@/src/shared/preferences/contracts';
import { useUserPreferences } from '@/src/shared/preferences/useUserPreferences';
import { EYES } from './eyes';
import styles from './Sheets.module.css';
import privacyStyles from './PrivacySheet.module.css';

const PREVIEW_TIES: ReadonlyArray<{ id: 'stranger' | 'follower' | 'friend'; label: string; tie: Tie }> = [
  { id: 'stranger', label: 'Stranger', tie: 'none' },
  { id: 'follower', label: 'Follower', tie: 'follower' },
  { id: 'friend', label: 'Friend', tie: 'friends' },
];

const DOT_PATTERN: Array<'blue' | 'gold' | 'off'> = [
  'blue', 'blue', 'off', 'gold', 'blue', 'blue', 'off', 'blue', 'gold', 'blue', 'off', 'blue', 'blue', 'gold',
  'blue', 'off', 'blue', 'blue', 'gold', 'off', 'blue', 'blue', 'blue', 'gold', 'blue', 'off', 'blue', 'gold',
];

/** Two switches, six parts, audience/nudge controls, and a live preview stage. */
export function PrivacySheet({ settings, onChange, onLook, onClose }: { settings: MyProfileSettings; onChange: (patch: Pick<MyProfilePatch, 'open' | 'findable' | 'privacy'>) => void; onLook: (as: SeenAs) => void; onClose: () => void }) {
  const { prefs, update } = useUserPreferences();
  const [previewAs, setPreviewAs] = useState<'stranger' | 'follower' | 'friend'>('follower');

  const activePreview = PREVIEW_TIES.find((p) => p.id === previewAs) ?? PREVIEW_TIES[1];
  const canSeeHere = maySee(activePreview.tie, settings.privacy.here);
  const canSeeAbout = maySee(activePreview.tie, settings.privacy.about);
  const canSeeDays = maySee(activePreview.tie, settings.privacy.days);
  const canSeeBadges = maySee(activePreview.tie, settings.privacy.badges);
  const canSeePhotos = maySee(activePreview.tie, settings.privacy.photos);

  return (
    <PaperSheet title="Who sees what" wide onClose={onClose}>
      <div className={privacyStyles.split}>
        <div className={privacyStyles.stage}>
          <div className={privacyStyles.seg} role="group" aria-label="Preview profile as">
            {PREVIEW_TIES.map((opt) => (
              <button
                key={opt.id}
                type="button"
                aria-pressed={previewAs === opt.id}
                onClick={() => setPreviewAs(opt.id)}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <div className={privacyStyles.card}>
            <div className={privacyStyles.top}>
              <div className={privacyStyles.avatar}>M</div>
              <div>
                <b style={{ display: 'block', fontSize: 14.5 }}>Your profile</b>
                <small style={{ display: 'block', color: 'rgba(8,20,61,0.58)', fontSize: 12 }}>Viewing as {activePreview.label}</small>
              </div>
              <span className={privacyStyles.here} data-hidden={!canSeeHere || undefined}>
                {canSeeHere ? 'Here now' : 'Hidden'}
              </span>
            </div>

            <div className={privacyStyles.tags} data-hidden={!canSeeAbout || undefined}>
              <span className={privacyStyles.tag}>Ask me about: Neural nets</span>
              <span className={privacyStyles.tag}>Stargazing</span>
            </div>

            <p className={privacyStyles.whisper}>“Asking better questions about minds, stars, and slow-fermented bread.”</p>

            <div className={privacyStyles.dotsWrap}>
              <div className={privacyStyles.dotsHead}>
                <span>My last four weeks</span>
                <span>{canSeeDays ? 'Visible · 18 days' : 'Hidden'}</span>
              </div>
              <div className={privacyStyles.dots} data-veiled={!canSeeDays || undefined}>
                {DOT_PATTERN.map((tone, idx) => (
                  <i key={idx} data-on={tone === 'off' ? undefined : tone} />
                ))}
              </div>
            </div>

            <div className={privacyStyles.bottom}>
              <div className={privacyStyles.badges} data-hidden={!canSeeBadges || undefined}>
                <div className={privacyStyles.badge}><img src="/images/people/badges/still-here.webp" alt="" /><small>Still here</small></div>
                <div className={privacyStyles.badge}><img src="/images/people/badges/should-be-asleep.webp" alt="" /><small>Night owl</small></div>
                <div className={privacyStyles.badge}><img src="/images/people/badges/pull-up-a-chair.webp" alt="" /><small>Pull up a chair</small></div>
              </div>

              <div className={privacyStyles.polaroid} data-veiled={!canSeePhotos || undefined}>
                <img className={privacyStyles.tape} src="/images/creation/pieces/g-tape-mustard.webp" alt="" />
                <img className={privacyStyles.pic} src="/images/studyrooms/scenes/cozy-fireplace.webp" alt="" />
                <span>{canSeePhotos ? 'Late-night room' : 'Friends only'}</span>
              </div>
            </div>
          </div>
        </div>

        <div className={privacyStyles.controls}>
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
            <li>
              <span id="part-message"><b>Who can message me</b><small>Who can start a direct chat</small></span>
              <select
                value={prefs.social.messageAudience}
                aria-labelledby="part-message"
                onChange={(event) => void update({ social: { messageAudience: event.target.value as MessageAudience } })}
              >
                <option value="everyone">Everyone</option>
                <option value="followers">People who follow me</option>
                <option value="friends">Friends</option>
                <option value="nobody">Nobody</option>
              </select>
            </li>
            <li>
              <span id="part-nudges"><b>Nudge frequency</b><small>How often friends can nudge you</small></span>
              <select
                value={prefs.social.nudgeFrequency}
                aria-labelledby="part-nudges"
                onChange={(event) => void update({ social: { nudgeFrequency: event.target.value as NudgeFrequency } })}
              >
                <option value="normal">Normal</option>
                <option value="gentle">Gentle (1/day)</option>
                <option value="off">Off</option>
              </select>
            </li>
          </ul>
          <hr className={styles.rule} />
          <div className={styles.eyes}>
            <b>See it as</b>
            {(Object.keys(EYES) as (SeenAs)[]).map((as) => <button key={as} type="button" className={button.button} data-kind="white" data-size="small" onClick={() => onLook(as)}>{EYES[as].button}</button>)}
          </div>
        </div>
      </div>
    </PaperSheet>
  );
}
