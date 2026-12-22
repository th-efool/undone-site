'use client';

import type { CSSProperties, UIEvent } from 'react';
import { CohortCard } from '@/src/client/components/global/CohortCard';
import { prefillGoal } from '@/src/client/components/global/LearningPromptBar/prefillGoal';
import { SIDEQUESTS } from '@/src/modules/feed-home/shared/explore/sidequests';
import { TornEdge } from './TornEdge';
import styles from './SideQuests.module.css';

const SPOKES = Array.from({ length: 12 }, (_, i) => i * 30);
const LAMPS = Array.from({ length: 48 }, (_, i) => i * 7.5);
/** The zigzag ironwork between the two rims. */
const TRUSS = `M${Array.from({ length: 96 }, (_, i) => {
  const angle = (i / 96) * 2 * Math.PI;
  const radius = i % 2 ? 296 : 326;
  return `${(radius * Math.sin(angle)).toFixed(1)} ${(-radius * Math.cos(angle)).toFixed(1)}`;
}).join('L')}Z`;

/** On phones the swipe turns the wheel: --p is the card in the middle, fractions included. */
function turn(event: UIEvent<HTMLUListElement>) {
  const row = event.currentTarget;
  const cards = row.children as HTMLCollectionOf<HTMLElement>;
  const step = cards[1].offsetLeft - cards[0].offsetLeft;
  if (step) row.parentElement!.style.setProperty('--p', String(row.scrollLeft / step));
}

/** Undone's own campaigns, riding a Ferris wheel. On phones, swiping turns it. */
export function SideQuests() {
  return (
    <section className={styles.section} aria-labelledby="sidequests-heading">
      <div className={styles.hills} aria-hidden="true" />
      <div className={styles.ride}>
        <div className={styles.copy}>
          <h2 id="sidequests-heading">Hop on a <em>side quest</em></h2>
          <p>Small challenges, ready to start. Pick one and make it yours.</p>
        </div>
        <div className={styles.wheel}>
          <svg className={styles.legs} viewBox="0 0 700 1200" aria-hidden="true">
            <path d="M350 350L90 1200M350 350L610 1200" stroke="#08143d" strokeWidth="15" />
            <path d="M350 350L122 1200M350 350L578 1200" stroke="#c39a45" strokeWidth="2.5" />
            <path d="M270 612H430M227 752H473" stroke="#08143d" strokeWidth="7" />
          </svg>
          <svg className={styles.rim} viewBox="-350 -350 700 700" aria-hidden="true">
            {SPOKES.map((angle) => (
              <g key={angle} transform={`rotate(${angle})`}>
                <path d="M-9 -30L-2 -296M9 -30L2 -296" stroke="#08143d" strokeWidth={angle % 60 ? 1.2 : 2.6} />
                <circle cy="-150" r="5" fill="#c39a45" />
              </g>
            ))}
            <path d={TRUSS} fill="none" stroke="#08143d" strokeWidth="2" />
            <circle r="326" fill="none" stroke="#08143d" strokeWidth="7" />
            <circle r="332" fill="none" stroke="#c39a45" strokeWidth="2.5" />
            <circle r="296" fill="none" stroke="#08143d" strokeWidth="4" />
            <circle r="150" fill="none" stroke="#c39a45" strokeWidth="2.5" />
            <circle r="144" fill="none" stroke="#08143d" strokeWidth="1.2" />
            {LAMPS.map((angle) => <circle key={angle} cy="-326" r="3.4" fill="#f7dc98" transform={`rotate(${angle})`} />)}
            <circle r="42" fill="#08143d" />
            <circle r="35" fill="none" stroke="#c39a45" strokeWidth="2.5" />
            {SPOKES.map((angle) => <path key={angle} d="M-4 -12L0 -30L4 -12Z" fill="#c39a45" transform={`rotate(${angle})`} />)}
            <circle r="11" fill="#c39a45" />
          </svg>
          <ul className={styles.gondolas} onScroll={turn}>
            {SIDEQUESTS.map((quest, index) => (
              <li key={quest.id} style={{ '--i': index, '--a': `${(360 / SIDEQUESTS.length) * index}deg` } as CSSProperties}>
                <div className={styles.gondola} onClickCapture={() => prefillGoal(quest.goal)}>
                  <CohortCard
                    size="compact"
                    item={{ id: quest.id, title: quest.title, subtitle: quest.subtitle, dailyGoal: quest.pace, thumbnail: quest.art, featuredParticipants: [], participantCount: 'Start this quest', href: '/' }}
                  />
                </div>
              </li>
            ))}
          </ul>
        </div>
      </div>
      <div className={styles.fair} aria-hidden="true" />
      <TornEdge side="bottom" seed={23} />
    </section>
  );
}
