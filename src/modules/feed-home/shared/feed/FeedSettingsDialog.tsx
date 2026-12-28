'use client';

import { useEffect, useRef, useState } from 'react';
import {
  FEED_PRESETS,
  type DailyGoalMinutes,
  type FeedDifficulty,
  type FeedPreferences,
  type FeedPresetId,
  type FormatMix,
} from '@/src/shared/preferences/contracts';
import type { ChannelId } from './channelPreferences';
import styles from './FeedSettingsDialog.module.css';

const CHANNELS: ReadonlyArray<{ id: ChannelId; label: string }> = [
  { id: 'spark', label: 'Spark' },
  { id: 'explore', label: 'Explore' },
  { id: 'build', label: 'Build' },
  { id: 'listen', label: 'Listen' },
  { id: 'deep_dive', label: 'Deep Dive' },
  { id: 'quick', label: 'Quick' },
];

const TOPICS = ['Neural nets', 'Astronomy', 'Design', 'History', 'Physics'] as const;
const WAVE_BARS = [8, 16, 20, 11, 18, 9, 15, 21, 12, 7, 14, 17, 10, 6];

export function FeedSettingsDialog({
  initial,
  onSave,
  onClose,
}: {
  initial: FeedPreferences;
  onSave: (next: FeedPreferences) => void;
  onClose: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const [draft, setDraft] = useState<FeedPreferences>(initial);

  useEffect(() => {
    const dialog = ref.current;
    dialog?.showModal();
    return () => dialog?.close();
  }, []);

  const choosePreset = (id: FeedPresetId) => {
    if (id === 'custom') {
      setDraft({ ...draft, preset: 'custom' });
      return;
    }
    const found = FEED_PRESETS.find((p) => p.id === id);
    if (found) setDraft({ ...draft, ...found.patch });
  };

  const cycleTopic = (topic: string) => {
    const muted = new Set(draft.mutedTopics);
    const weight = draft.topicWeights[topic] ?? 1;
    if (muted.has(topic)) {
      muted.delete(topic);
      const nextW = { ...draft.topicWeights };
      delete nextW[topic];
      setDraft({ ...draft, mutedTopics: [...muted], topicWeights: nextW });
    } else if (weight > 1) {
      muted.add(topic);
      const nextW = { ...draft.topicWeights };
      delete nextW[topic];
      setDraft({ ...draft, mutedTopics: [...muted], topicWeights: nextW });
    } else {
      setDraft({ ...draft, topicWeights: { ...draft.topicWeights, [topic]: 1.5 } });
    }
  };

  const vidPct = draft.formatMix === 'video_only' ? 100 : draft.formatMix === 'audio_listen' ? 20 : 55;
  const readPct = draft.formatMix === 'video_only' ? 0 : draft.formatMix === 'audio_listen' ? 25 : 27;
  const audPct = 100 - vidPct - readPct;
  const heroTitle =
    draft.preset === 'deep'
      ? 'Backpropagation in plain geometry'
      : draft.preset === 'quick'
        ? 'How Cepheids measure cosmic distance'
        : 'What makes a neural net learn';
  const heroImg =
    draft.preset === 'deep'
      ? '/images/studyrooms/scenes/lantern-bridge.webp'
      : '/images/studyrooms/scenes/night-sky.webp';

  return (
    <dialog
      ref={ref}
      className={styles.dialog}
      aria-labelledby="feed-settings-title"
      onCancel={(e) => { e.preventDefault(); onClose(); }}
      onPointerDown={(e) => { if (e.target === e.currentTarget) onClose(); }}
    >
      <div className={styles.shell}>
        <div className={styles.stage}>
          <div className={styles.stageTop}>
            <span><i className={styles.dot} aria-hidden="true" />Up next in {draft.activeChannel} · ~{draft.dailyGoalMinutes} min</span>
            <div className={styles.rhythm} aria-label="Session format mix">
              {vidPct > 0 && <span className={styles.seg} style={{ width: `${vidPct}%`, background: '#ffd477' }}>Video</span>}
              {readPct > 0 && <span className={styles.seg} style={{ width: `${readPct}%`, background: '#e8dcc8' }}>Read</span>}
              {audPct > 0 && <span className={styles.seg} style={{ width: `${audPct}%`, background: '#9cc2e6' }}>Listen</span>}
            </div>
          </div>

          <div className={styles.deck}>
            <article className={styles.heroCard}>
              <img src={heroImg} alt="" />
              <div className={styles.heroBody}>
                <span style={{ display: 'inline-block', padding: '3px 9px', borderRadius: 999, background: 'rgba(255,212,119,0.2)', color: '#ffd477', fontSize: 11.5, fontWeight: 700 }}>
                  #1 · 4m · {draft.difficulty} pace
                </span>
                <h3>{heroTitle}</h3>
                {draft.showWhy && <p className={styles.whisper}>“Because you lingered on Astronomy last night — a visual bridge.”</p>}
              </div>
            </article>

            <div className={styles.pair}>
              <article className={styles.parchment}>
                <small style={{ color: '#e8dcc8', opacity: 0.72, fontWeight: 700, letterSpacing: '0.05em' }}>READING · 6 MIN</small>
                <p className={styles.whisper} style={{ color: '#efe7da' }}>“Every gradient points uphill, yet small patient steps find the valley…”</p>
                <div>
                  <b style={{ display: 'block', fontSize: 13 }}>Backpropagation in plain geometry</b>
                  <small style={{ color: '#a5a199', fontSize: 11.5 }}>Linear Algebra · Next in your cohort</small>
                </div>
              </article>

              <article className={styles.audioCard}>
                <div className={styles.audioTop}>
                  <div className={styles.audioThumb}><img src="/images/studyrooms/scenes/rainy-window.webp" alt="" /></div>
                  <div>
                    <b style={{ display: 'block', fontSize: 13 }}>Why attention replaced recurrence</b>
                    <small style={{ color: '#a5a199', fontSize: 11.5 }}>Transformers · 5m listen</small>
                  </div>
                </div>
                <div className={styles.wave} aria-hidden="true">
                  {WAVE_BARS.map((h, idx) => <i key={idx} style={{ height: h }} data-hi={idx % 3 === 1 || undefined} />)}
                </div>
                <p className={styles.whisper}>{draft.mixReadings ? '“Spark curiosity pick · audio mode ready”' : '“Video focus mode”'}</p>
              </article>
            </div>
          </div>

          <div className={styles.stageFoot}>
            <span>3 pieces lined up · ~15 min total</span>
            <span>{draft.mutedTopics.length > 0 ? `${draft.mutedTopics.length} muted` : 'Adapts gently as you finish'}</span>
          </div>
        </div>

        <form
          className={styles.controls}
          onSubmit={(e) => {
            e.preventDefault();
            onSave(draft);
            onClose();
          }}
        >
          <h2 id="feed-settings-title" className={styles.title}>How your feed <em>flows.</em></h2>

          <div className={styles.choices} role="radiogroup" aria-labelledby="feed-settings-title">
            {FEED_PRESETS.map((p) => (
              <button
                key={p.id}
                type="button"
                role="radio"
                aria-checked={draft.preset === p.id}
                className={styles.choice}
                onClick={() => choosePreset(p.id)}
              >
                <span className={styles.radio} aria-hidden="true" />
                <span><b>{p.name}</b><small>{p.hint}</small></span>
              </button>
            ))}
            <button
              type="button"
              role="radio"
              aria-checked={draft.preset === 'custom'}
              className={styles.choice}
              onClick={() => choosePreset('custom')}
            >
              <span className={styles.radio} aria-hidden="true" />
              <span><b>My own way</b><small>Tune channels, topic weights &amp; formats</small></span>
            </button>

            {draft.preset === 'custom' && (
              <div className={styles.customBox}>
                <div className={styles.chips}>
                  {CHANNELS.map((ch) => (
                    <button
                      key={ch.id}
                      type="button"
                      className={styles.chip}
                      aria-pressed={draft.activeChannel === ch.id}
                      onClick={() => setDraft({ ...draft, activeChannel: ch.id })}
                    >
                      {ch.label}
                    </button>
                  ))}
                </div>
                <div className={styles.chips}>
                  {TOPICS.map((topic) => {
                    const isMuted = draft.mutedTopics.includes(topic);
                    const isBoosted = (draft.topicWeights[topic] ?? 1) > 1;
                    return (
                      <button
                        key={topic}
                        type="button"
                        className={styles.chip}
                        aria-pressed={isBoosted}
                        data-muted={isMuted || undefined}
                        onClick={() => cycleTopic(topic)}
                      >
                        {topic}{isBoosted ? ' +' : isMuted ? ' ×' : ''}
                      </button>
                    );
                  })}
                </div>
                <div className={styles.customRow}>
                  <span>Daily goal</span>
                  <select value={draft.dailyGoalMinutes} onChange={(e) => setDraft({ ...draft, dailyGoalMinutes: Number(e.target.value) as DailyGoalMinutes })}>
                    <option value={10}>10 min / day</option>
                    <option value={25}>25 min / day</option>
                    <option value={45}>45 min / day</option>
                    <option value={60}>60 min / day</option>
                  </select>
                </div>
                <div className={styles.customRow}>
                  <span>Format mix</span>
                  <select value={draft.formatMix} onChange={(e) => setDraft({ ...draft, formatMix: e.target.value as FormatMix })}>
                    <option value="video_reading">Video + Reading</option>
                    <option value="video_only">Video only</option>
                    <option value="audio_listen">Audio / Listen</option>
                  </select>
                </div>
                <div className={styles.customRow}>
                  <span>Difficulty</span>
                  <select value={draft.difficulty} onChange={(e) => setDraft({ ...draft, difficulty: e.target.value as FeedDifficulty })}>
                    <option value="gentle">Gentle</option>
                    <option value="balanced">Balanced</option>
                    <option value="rigorous">Rigorous</option>
                  </select>
                </div>
              </div>
            )}
          </div>

          <label className={styles.switch}>
            <span>Mix in readings &amp; audio</span>
            <input type="checkbox" checked={draft.mixReadings} onChange={(e) => setDraft({ ...draft, mixReadings: e.target.checked })} />
            <i aria-hidden="true" />
          </label>
          <label className={styles.switch}>
            <span>Show “Why this?” whispers</span>
            <input type="checkbox" checked={draft.showWhy} onChange={(e) => setDraft({ ...draft, showWhy: e.target.checked })} />
            <i aria-hidden="true" />
          </label>

          <div className={styles.foot}>
            <button type="button" className={`${styles.pill} ${styles.bare}`} onClick={onClose}>Cancel</button>
            <button type="submit" className={`${styles.pill} ${styles.amber}`}>Save</button>
          </div>
        </form>
      </div>
    </dialog>
  );
}
