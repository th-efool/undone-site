'use client';

import { useState } from 'react';
import { useSpin } from '@/src/client/feel/useSpin';
import { ArrowLeft } from 'lucide-react';
import { PaperSheet, paper } from '@/src/client/components/ui/PaperSheet/PaperSheet';
import { BADGES, badgeOf, nextStep, type BadgeKind } from '@/src/modules/social/shared/badges';
import { LIMITS, type PersonProfile } from '@/src/modules/social/shared/people';
import { BadgePicture } from '@/src/modules/social/shared/people-ui/BadgePicture';
import { wonFor } from './ProfileParts';
import styles from './Sheets.module.css';

type Badges = NonNullable<PersonProfile['badges']>;

/** Every badge there is: theirs in colour, the rest in pencil. `onPin` only for my own: it picks what stands first on my page. */
export function Collection({ badges, name, start, onPin, onClose }: {
  badges: Badges; name: string; start?: string; onPin?: (keys: string[]) => void; onClose: () => void;
}) {
  const [open, setOpen] = useState(start);
  const step = (key: string) => (badges.counts ? nextStep(badgeOf(key)!, badges.counts[key] ?? 0) : null);
  if (open) return <Large badge={open} badges={badges} step={step(open)} onPin={onPin} onBack={() => setOpen(undefined)} onClose={onClose} />;
  const got = new Map(badges.got.map((one) => [one.key, one]));
  // What they have comes first, in the order it stands on the page.
  const all: BadgeKind[] = [...badges.got.map(({ key }) => badgeOf(key)!).filter(Boolean), ...BADGES.filter(({ key }) => !got.has(key))];
  return (
    <PaperSheet title={onPin ? 'Your badges' : `${name}’s badges`} wide onClose={onClose}>
      <p className={paper.quiet}>{badges.got.length} of {BADGES.length}. {onPin ? 'Tap one to keep it at the front of your page.' : ''}</p>
      <ul className={styles.all}>
        {all.map(({ key, name: title, surprise }) => {
          const won = got.get(key);
          const next = won || surprise ? null : step(key);
          return (
            <li key={key}>
              <button type="button" onClick={() => setOpen(key)}>
                <BadgePicture badge={key} got={!!won} /><b>{surprise && !won ? 'A surprise' : title}</b>
                {next && next.share > 0 && <Bar share={next.share} />}
                <small>{won ? wonFor(key, won.tier) : surprise ? 'Nobody will tell you' : next && next.share > 0 ? next.text : wonFor(key, 1)}</small>
              </button>
            </li>
          );
        })}
      </ul>
    </PaperSheet>
  );
}

const Bar = ({ share }: { share: number }) => <span className={styles.bar}><i style={{ width: `${Math.round(share * 100)}%` }} /></span>;

function Large({ badge: key, badges, step, onPin, onBack, onClose }: { badge: string; badges: Badges; step: ReturnType<typeof nextStep>; onPin?: (keys: string[]) => void; onBack: () => void; onClose: () => void }) {
  const badge = badgeOf(key)!;
  const won = badges.got.find((one) => one.key === key);
  const secret = badge.surprise && !won;
  const pinned = badges.pinned.includes(key);
  const full = badges.pinned.length >= LIMITS.pinned;
  const coin = useSpin();
  return (
    <PaperSheet
      title={secret ? 'A surprise' : badge.name} size="medium" onClose={onClose}
      footer={(
        <>
          <button type="button" className={paper.soft} onClick={onBack}><ArrowLeft aria-hidden="true" />All badges</button>
          {won && onPin && <button type="button" className={paper.main} disabled={full && !pinned} onClick={() => onPin(pinned ? badges.pinned.filter((one) => one !== key) : [...badges.pinned, key])}>{pinned ? 'Take it off the front' : full ? 'Three are at the front' : 'Put it at the front'}</button>}
        </>
      )}
    >
      <div className={styles.large}>
        <span ref={coin} className={styles.coin}><BadgePicture badge={key} got={!!won} /></span>
        <p>{secret ? 'Nobody will tell you what this one is for. You’ll know when you get there.' : won ? badge.tiers[won.tier - 1]?.[1] : `It takes ${wonFor(key, 1)}.`}</p>
        {badge.tiers.length > 1 && <ul className={styles.tiers} aria-label="How many it takes">{badge.tiers.map(([count], index) => <li key={count} data-got={(won && index < won.tier) || undefined}>{count}</li>)}</ul>}
        {step && !secret && <><Bar share={step.share} /><small>{step.text}</small></>}
        {won && <small>{new Date(won.earnedAt).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' })}</small>}
      </div>
    </PaperSheet>
  );
}
