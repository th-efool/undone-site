'use client';

import { useEffect, useRef, useState } from 'react';
import type {
  DailyGoalPieces,
  HomePreferences,
  HomeTab,
  SceneStyle,
} from '@/src/shared/preferences/contracts';
import styles from './HomeCustomiseSheet.module.css';

const SCENE_OPTIONS: ReadonlyArray<{ id: SceneStyle; label: string; img: string; fill: string }> = [
  { id: 'seasonal', label: 'Seasonal', img: '/images/explore/world/o-balloon.webp', fill: '#1f2a8f' },
  { id: 'fox', label: 'Fox', img: '/images/explore/world/o-fox.webp', fill: '#2a5a41' },
  { id: 'lighthouse', label: 'Night', img: '/images/explore/world/l-lighthouse.webp', fill: '#0f1c52' },
  { id: 'rocket', label: 'Rocket', img: '/images/explore/world/l-rocket.webp', fill: '#b93822' },
  { id: 'minimal', label: 'Minimal', img: '/images/explore/world/o-telescope.webp', fill: '#e9e3d7' },
];

export function HomeCustomiseSheet({
  initial,
  userName,
  onSave,
  onClose,
}: {
  initial: HomePreferences;
  userName?: string;
  onSave: (next: HomePreferences) => void;
  onClose: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const [draft, setDraft] = useState<HomePreferences>(initial);

  useEffect(() => {
    const dialog = ref.current;
    dialog?.showModal();
    return () => dialog?.close();
  }, []);

  const activeScene = SCENE_OPTIONS.find((s) => s.id === draft.sceneStyle) ?? SCENE_OPTIONS[0];
  const heroCls = [
    styles.miniHero,
    draft.sceneStyle === 'lighthouse' || draft.sceneStyle === 'rocket' ? styles.night : '',
    draft.sceneStyle === 'fox' ? styles.fox : '',
    draft.sceneStyle === 'minimal' ? styles.minimal : '',
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <dialog
      ref={ref}
      className={styles.dialog}
      aria-labelledby="home-customise-title"
      onCancel={(e) => { e.preventDefault(); onClose(); }}
      onPointerDown={(e) => { if (e.target === e.currentTarget) onClose(); }}
    >
      <div className={styles.shell}>
        <div className={styles.stage}>
          <div className={styles.stageTop}>
            <h3>Good morning, <em>{userName?.split(' ')[0] || 'Explorer'}.</em></h3>
            <small>{draft.dailyGoalPieces} {draft.dailyGoalPieces === 1 ? 'piece' : 'pieces'} / day</small>
          </div>

          {draft.showProgressHero && (
            <div className={heroCls}>
              <img className={styles.cloud1} src="/images/explore/world/o-cloud1.webp" alt="" />
              <img className={styles.cloud2} src="/images/explore/world/o-cloud2.webp" alt="" />
              <svg viewBox="0 0 400 174" preserveAspectRatio="none">
                <path d="M0,156 C80,146 160,124 240,116 C295,110 330,94 365,96 L400,102 L400,174 L0,174 Z" fill={activeScene.fill} />
                <circle cx="312" cy="101" r="6" fill="#fff" stroke="#ffb31a" strokeWidth="3.5" />
              </svg>
              <img className={styles.miniChar} src={activeScene.img} alt="" />
              <div className={styles.miniText}>
                <h4>It’s quietly <em>adding up.</em></h4>
                <strong>12</strong>
                <small>pieces finished · 9 day climb</small>
              </div>
            </div>
          )}

          {draft.showCohorts && (
            <div className={styles.cohortsGrid}>
              <div className={styles.miniCard}>
                <img src="/images/cohorts/neuroscience.webp" alt="" />
                <div style={{ minWidth: 0, flex: 1 }}>
                  <b style={{ display: 'block', fontSize: 13 }}>Neural Networks</b>
                  <small style={{ color: 'rgba(8,20,61,0.58)', fontSize: 11.5 }}>4 of 12 · {draft.defaultTab}</small>
                  <div className={styles.bar}><i style={{ width: '36%' }} /></div>
                </div>
              </div>
              <div className={styles.miniCard}>
                <img src="/images/cohorts/ai-creators.webp" alt="" />
                <div style={{ minWidth: 0, flex: 1 }}>
                  <b style={{ display: 'block', fontSize: 13 }}>AI &amp; Makers</b>
                  <small style={{ color: 'rgba(8,20,61,0.58)', fontSize: 11.5 }}>{draft.compactCards ? 'Compact grid' : '2 of 8 lessons'}</small>
                  <div className={styles.bar}><i style={{ width: '25%' }} /></div>
                </div>
              </div>
            </div>
          )}

          {draft.showStudyRooms && (
            <div className={`${styles.miniCard} ${styles.roomsPreview}`}>
              <img src="/images/studyrooms/scenes/rainy-window.webp" alt="" style={{ height: 32, width: 44 }} />
              <b style={{ fontSize: 13 }}>Night Owls study room</b>
              <small style={{ marginLeft: 'auto', color: '#2a5a41', fontWeight: 700, fontSize: 11.5 }}>4 studying quietly</small>
            </div>
          )}
        </div>

        <form
          className={styles.controls}
          onSubmit={(e) => {
            e.preventDefault();
            onSave(draft);
            onClose();
          }}
        >
          <h2 id="home-customise-title" className={styles.title}>Make Home <em>yours.</em></h2>
          <small style={{ fontWeight: 700, color: 'rgba(8,20,61,0.58)', fontSize: 12 }}>Scene companion</small>
          <div className={styles.scenes} role="group" aria-label="Scene companion">
            {SCENE_OPTIONS.map((opt) => (
              <button
                key={opt.id}
                type="button"
                className={styles.sceneBtn}
                aria-pressed={draft.sceneStyle === opt.id}
                onClick={() => setDraft({ ...draft, sceneStyle: opt.id })}
              >
                <img src={opt.img} alt="" />
                <span>{opt.label}</span>
              </button>
            ))}
          </div>

          <label className={styles.switch}>
            <span><b>Progress hill &amp; scene</b><small>Animated hill and milestone board</small></span>
            <input type="checkbox" checked={draft.showProgressHero} onChange={(e) => setDraft({ ...draft, showProgressHero: e.target.checked })} />
            <i aria-hidden="true" />
          </label>
          <label className={styles.switch}>
            <span><b>Your cohorts</b><small>Active, paused &amp; finished cards</small></span>
            <input type="checkbox" checked={draft.showCohorts} onChange={(e) => setDraft({ ...draft, showCohorts: e.target.checked })} />
            <i aria-hidden="true" />
          </label>
          <label className={styles.switch}>
            <span><b>Study rooms rail</b><small>Quiet rooms on the right</small></span>
            <input type="checkbox" checked={draft.showStudyRooms} onChange={(e) => setDraft({ ...draft, showStudyRooms: e.target.checked })} />
            <i aria-hidden="true" />
          </label>
          <label className={styles.switch}>
            <span><b>Compact card density</b><small>Fit more cohorts above the fold</small></span>
            <input type="checkbox" checked={draft.compactCards} onChange={(e) => setDraft({ ...draft, compactCards: e.target.checked })} />
            <i aria-hidden="true" />
          </label>

          <div style={{ marginTop: 6 }}>
            <small style={{ fontWeight: 700, color: 'rgba(8,20,61,0.58)', fontSize: 12 }}>Default cohorts tab</small>
            <div className={styles.seg}>
              {(['active', 'paused', 'finished'] as HomeTab[]).map((tab) => (
                <button key={tab} type="button" aria-pressed={draft.defaultTab === tab} onClick={() => setDraft({ ...draft, defaultTab: tab })}>
                  {tab.charAt(0).toUpperCase() + tab.slice(1)}
                </button>
              ))}
            </div>
          </div>

          <div style={{ marginTop: 6 }}>
            <small style={{ fontWeight: 700, color: 'rgba(8,20,61,0.58)', fontSize: 12 }}>Daily goal</small>
            <div className={styles.seg}>
              {([1, 3, 5] as DailyGoalPieces[]).map((n) => (
                <button key={n} type="button" aria-pressed={draft.dailyGoalPieces === n} onClick={() => setDraft({ ...draft, dailyGoalPieces: n })}>
                  {n} {n === 1 ? 'piece' : 'pieces'}
                </button>
              ))}
            </div>
          </div>

          <div className={styles.foot}>
            <button type="button" className={`${styles.pill} ${styles.bare}`} onClick={onClose}>Cancel</button>
            <button type="submit" className={`${styles.pill} ${styles.main}`}>Save</button>
          </div>
        </form>
      </div>
    </dialog>
  );
}
