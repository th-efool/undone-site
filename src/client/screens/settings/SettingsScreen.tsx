'use client';

import { useEffect, useRef, useState } from 'react';
import { Armchair, Bell, CreditCard, House, NotebookPen, Plug, SlidersHorizontal, UserRound, Users, UsersRound, type LucideIcon } from 'lucide-react';
import Link from 'next/link';
import { useSession } from 'next-auth/react';
import {
  DEFAULT_NOTIFICATION_CHANNELS,
  DEFAULT_QUIET_HOURS,
  FEED_PRESETS,
  type DailyGoalMinutes,
  type DailyGoalPieces,
  type DigestCadence,
  type FeedPresetId,
  type HomeTab,
  type MessageAudience,
  type NotificationChannels,
  type NotificationEventKey,
  type NudgeFrequency,
  type QuietHours,
  type ReadingThemeChoice,
  type SceneStyle,
  type StudyRoomRhythm,
} from '@/src/shared/preferences/contracts';
import { useUserPreferences } from '@/src/shared/preferences/useUserPreferences';
import type { ChannelId } from '@/src/modules/feed-home/shared/feed/channelPreferences';
import { FeedSettingsDialog } from '@/src/modules/feed-home/shared/feed/FeedSettingsDialog';
import { HomeCustomiseSheet } from '@/src/modules/feed-home/client/home/components/HomeCustomiseSheet/HomeCustomiseSheet';
import { PlanSettings } from '@/src/modules/auth-user/client/settings/PlanSettings';
import { isSharedGuestAccount } from '@/src/server/infrastructure/auth/guestAccount';
import type { SettingsSectionId } from './sections';
import styles from './SettingsScreen.module.css';

const NAV_GROUPS: ReadonlyArray<{ title: string; items: ReadonlyArray<{ id: SettingsSectionId; label: string; icon: LucideIcon; tint: string }> }> = [
  { title: 'You', items: [
    { id: 'account', label: 'Account', icon: UserRound, tint: '#4f5a78' },
    { id: 'plans', label: 'Plan', icon: CreditCard, tint: '#1f2a8f' },
    { id: 'family', label: 'Family', icon: UsersRound, tint: '#b93822' },
    { id: 'mcp', label: 'AI tools', icon: Plug, tint: '#a8590c' },
  ] },
  { title: 'Undone', items: [
    { id: 'feed', label: 'Feed & channels', icon: SlidersHorizontal, tint: '#96650a' },
    { id: 'home', label: 'Home', icon: House, tint: '#1f2a8f' },
    { id: 'social', label: 'Social & privacy', icon: Users, tint: '#2a5a41' },
    { id: 'notifications', label: 'Notifications', icon: Bell, tint: '#b93822' },
    { id: 'notes', label: 'Notes', icon: NotebookPen, tint: '#6d5a38' },
    { id: 'rooms', label: 'Study rooms', icon: Armchair, tint: '#2a5a41' },
  ] },
];

const NOTIF_EVENTS: ReadonlyArray<{ key: NotificationEventKey; group: 'people' | 'rhythm'; title: string; hint: string }> = [
  { key: 'nudges', group: 'people', title: 'Friend nudges & cheers', hint: 'When someone nudges you to start' },
  { key: 'messages', group: 'people', title: 'Direct messages & requests', hint: 'New messages and follow requests' },
  { key: 'rooms', group: 'people', title: 'Study room invites', hint: 'When a friend opens a room' },
  { key: 'streak', group: 'rhythm', title: 'Streak rescue reminder', hint: 'Evening check-in before your day resets' },
  { key: 'cohort', group: 'rhythm', title: 'Cohort & lesson updates', hint: 'New lessons and weekly progress digest' },
];

function useSafeSession() {
  try {
    return useSession();
  } catch {
    return { data: null, status: 'unauthenticated' as const };
  }
}

export function SettingsScreen({ initialSection = 'account' }: { initialSection?: SettingsSectionId }) {
  const { data: session } = useSafeSession();
  const { prefs, saving, update } = useUserPreferences();
  const [section, setSection] = useState<SettingsSectionId>(initialSection);
  const nav = useRef<HTMLElement>(null);
  /** Every section has an address, so a reload or a copied link opens the same one. */
  const goTo = (id: SettingsSectionId) => {
    setSection(id);
    window.history.replaceState(null, '', `/settings/${id}`);
  };
  // On phones the sections are one row that scrolls sideways.
  useEffect(() => {
    const row = nav.current;
    const now = row?.querySelector<HTMLElement>('[aria-current]');
    if (row && now && row.scrollWidth > row.clientWidth) row.scrollLeft = now.offsetLeft - row.offsetLeft - (row.clientWidth - now.offsetWidth) / 2;
  }, [section]);
  const [channels, setChannels] = useState<NotificationChannels>(DEFAULT_NOTIFICATION_CHANNELS);
  const [quietHours, setQuietHours] = useState<QuietHours>(DEFAULT_QUIET_HOURS);
  const [digest, setDigest] = useState<DigestCadence>('weekly');
  const [deleteConfirm, setDeleteConfirm] = useState(false);
  const [feedModalOpen, setFeedModalOpen] = useState(false);
  const [homeModalOpen, setHomeModalOpen] = useState(false);

  useEffect(() => {
    if (!session?.user?.id) return;
    let active = true;
    fetch('/api/notifications/preferences', { cache: 'no-store' })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!active || !data) return;
        if (data.channels && typeof data.channels === 'object') {
          setChannels((prev) => ({ ...prev, ...data.channels }));
        }
        if (data.quietHours && typeof data.quietHours === 'object') {
          setQuietHours((prev) => ({ ...prev, ...data.quietHours }));
        }
        if (data.digest === 'off' || data.digest === 'daily' || data.digest === 'weekly') {
          setDigest(data.digest);
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [session?.user?.id]);

  const saveNotifications = async (
    nextChannels: NotificationChannels,
    nextQuiet: QuietHours,
    nextDigest: DigestCadence
  ) => {
    setChannels(nextChannels);
    setQuietHours(nextQuiet);
    setDigest(nextDigest);
    if (!session?.user?.id) return;
    await fetch('/api/notifications/preferences', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        channels: nextChannels,
        quietHours: nextQuiet,
        digest: nextDigest,
        emailNotifications: Object.values(nextChannels).some((c) => c.email),
        pushNotifications: Object.values(nextChannels).some((c) => c.push),
      }),
    }).catch(() => {});
  };

  const navSubtitle = (id: SettingsSectionId) => {
    switch (id) {
      case 'feed':
        return `${prefs.feed.preset === 'deep' ? 'Deep dive' : prefs.feed.preset === 'quick' ? 'Quick sampler' : prefs.feed.preset === 'custom' ? 'Custom' : 'Steady'} · ${prefs.feed.dailyGoalMinutes} min/day`;
      case 'home':
        return `${prefs.home.sceneStyle} · ${prefs.home.dailyGoalPieces} pieces/day`;
      case 'social':
        return `${prefs.social.messageAudience} · ${prefs.social.nudgeFrequency} nudges`;
      case 'notifications':
        return quietHours.enabled ? `Quiet ${quietHours.start}–${quietHours.end}` : 'Quiet hours off';
      case 'notes':
        return 'Sort & capture rules';
      case 'rooms':
        return `${prefs.studyroom.rhythm} min`;
      case 'account':
        return 'Sign-in, motion, your data';
      case 'plans':
        return 'What you have, and more';
      case 'family':
        return 'Share one plan';
      case 'mcp':
        return 'Your notes in other tools';
    }
  };

  const displayName = session?.user?.name || 'Explorer';
  const titleBySection: Record<SettingsSectionId, [string, string]> = {
    feed: ['Your space, ', 'tuned.'],
    home: ['Make Home ', 'yours.'],
    social: ['Who sees ', 'what.'],
    notifications: ['When Undone ', 'reaches you.'],
    notes: ['How notes are ', 'sorted.'],
    rooms: ['Your study ', 'rhythm.'],
    account: ['Your ', 'account.'],
    plans: ['Your ', 'plan.'],
    family: ['Share it with ', 'family.'],
    mcp: ['Connect ', 'your AI.'],
  };
  const [titlePlain, titleItalic] = titleBySection[section];
  const nudgesActive = channels.nudges.app || channels.nudges.push || channels.nudges.email;
  const streakActive = channels.streak.app || channels.streak.push || channels.streak.email;

  return (
    <main className={styles.page}>
      <div className={styles.hub}>
        <nav ref={nav} className={styles.nav} aria-label="Settings sections">
          <div className={styles.me}>
            <div className={styles.meArt}>
              <img src="/images/explore/world/o-balloon.webp" alt="" />
            </div>
            <div>
              <b>{displayName}</b>
              <small>{prefs.feed.activeChannel} channel · {prefs.home.dailyGoalPieces} pieces/day</small>
            </div>
          </div>

          {NAV_GROUPS.map(({ title, items }) => (
            <div key={title} className={styles.navGroup} role="group" aria-label={title}>
              <h2 aria-hidden="true">{title}</h2>
              {items.map(({ id, label, icon: Icon, tint }) => (
                <button
                  key={id}
                  type="button"
                  className={styles.navBtn}
                  aria-current={section === id ? 'page' : undefined}
                  onClick={() => goTo(id)}
                >
                  <Icon style={{ color: tint }} aria-hidden="true" />
                  <span>
                    {label}
                    <small>{navSubtitle(id)}</small>
                  </span>
                </button>
              ))}
            </div>
          ))}
        </nav>

        <section className={styles.body} aria-live="polite">
          <header className={styles.head}>
            <div>
              <h1 className={styles.title}>
                {titlePlain}
                <em>{titleItalic}</em>
              </h1>
              <p>
                {section === 'feed' && 'How your daily learning feed picks, paces, and orders pieces.'}
                {section === 'home' && 'Choose what appears on /home and which companion climbs with you.'}
                {section === 'social' && 'Decide who sees your rhythm, badges, and group photos.'}
                {section === 'notifications' && 'Choose when and how Undone reaches you.'}
                {section === 'notes' && 'Control how lesson captures settle into your notebooks.'}
                {section === 'rooms' && 'How study rooms start for you.'}
                {section === 'account' && 'How you sign in, how much moves, and your data.'}
                {section === 'plans' && 'What you have now, and what more there is.'}
                {section === 'family' && 'One plan for up to six people.'}
                {section === 'mcp' && 'Let Claude, Codex, Antigravity, Cursor and other AI tools work with your notes and cohorts.'}
              </p>
            </div>
            <Link href="/home" className={`${styles.pill} ${styles.pillSoft} ${styles.home}`}>
              Back to Home
            </Link>
          </header>

          {section === 'feed' && (
            <>
              <div className={styles.banner}>
                <div className={styles.bannerThumb}>
                  <img src="/images/studyrooms/scenes/night-sky.webp" alt="" />
                </div>
                <div>
                  <b>Up next in {prefs.feed.activeChannel} · ~{prefs.feed.dailyGoalMinutes} min lined up</b>
                  <small style={{ color: '#ffd477', opacity: 1 }}>“What makes a neural net learn” + 2 more</small>
                </div>
                <button type="button" className={`${styles.pill} ${styles.pillAmber}`} style={{ marginLeft: 'auto' }} onClick={() => setFeedModalOpen(true)}>
                  Tune visually
                </button>
              </div>
              <div className={styles.rows}>
                <div className={styles.row}>
                  <div className={styles.label}><b>Active channel</b><small>Shapes curiosity vs depth across your feed</small></div>
                  <select
                    aria-label="Active channel"
                    className={styles.select}
                    value={prefs.feed.activeChannel}
                    onChange={(e) => void update({ feed: { activeChannel: e.target.value as ChannelId } })}
                  >
                    <option value="spark">Spark</option>
                    <option value="explore">Explore</option>
                    <option value="build">Build</option>
                    <option value="listen">Listen</option>
                    <option value="deep_dive">Deep Dive</option>
                    <option value="quick">Quick</option>
                    <option value="default">Default</option>
                  </select>
                </div>
                <div className={styles.row}>
                  <div className={styles.label}><b>Flow preset</b><small>How fast topics change inside a session</small></div>
                  <select
                    aria-label="Flow preset"
                    className={styles.select}
                    value={prefs.feed.preset}
                    onChange={(e) => {
                      const next = e.target.value as FeedPresetId;
                      const found = FEED_PRESETS.find((p) => p.id === next);
                      void update({ feed: found ? found.patch : { preset: 'custom' } });
                    }}
                  >
                    <option value="steady">Steady</option>
                    <option value="deep">Deep dive</option>
                    <option value="quick">Quick sampler</option>
                    <option value="custom">My own way</option>
                  </select>
                </div>
                <div className={styles.row}>
                  <div className={styles.label}><b>Daily goal</b><small>Gentle target for your hill climb</small></div>
                  <select
                    aria-label="Daily goal"
                    className={styles.select}
                    value={prefs.feed.dailyGoalMinutes}
                    onChange={(e) => void update({ feed: { dailyGoalMinutes: Number(e.target.value) as DailyGoalMinutes } })}
                  >
                    <option value={10}>10 min / day</option>
                    <option value={25}>25 min / day</option>
                    <option value={45}>45 min / day</option>
                    <option value={60}>60 min / day</option>
                  </select>
                </div>
                <label className={styles.switch}>
                  <span className={styles.label}><b>Mix in readings &amp; audio</b><small>Pair essays and audio reflections with video</small></span>
                  <input type="checkbox" checked={prefs.feed.mixReadings} onChange={(e) => void update({ feed: { mixReadings: e.target.checked } })} />
                  <i aria-hidden="true" />
                </label>
                <label className={styles.switch}>
                  <span className={styles.label}><b>Show “Why this?” whispers</b><small>One-line reason on every queued piece</small></span>
                  <input type="checkbox" checked={prefs.feed.showWhy} onChange={(e) => void update({ feed: { showWhy: e.target.checked } })} />
                  <i aria-hidden="true" />
                </label>
              </div>
            </>
          )}

          {section === 'home' && (
            <>
              <div className={`${styles.banner} ${styles.paperBanner}`}>
                <div className={styles.meArt} style={{ background: '#fff' }}>
                  <img src="/images/explore/world/o-balloon.webp" alt="" />
                </div>
                <div>
                  <b>Scene: {prefs.home.sceneStyle} · {prefs.home.dailyGoalPieces} pieces/day</b>
                  <small>Preview how your progress hill &amp; cohorts arrange.</small>
                </div>
                <button type="button" className={`${styles.pill} ${styles.pillMain}`} style={{ marginLeft: 'auto' }} onClick={() => setHomeModalOpen(true)}>
                  Customise visually
                </button>
              </div>
              <div className={styles.rows}>
                <div className={styles.row}>
                  <div className={styles.label}><b>Scene companion</b><small>Who climbs the hill with you</small></div>
                  <select
                    aria-label="Scene companion"
                    className={styles.select}
                    value={prefs.home.sceneStyle}
                    onChange={(e) => void update({ home: { sceneStyle: e.target.value as SceneStyle } })}
                  >
                    <option value="seasonal">Seasonal rotation</option>
                    <option value="balloon">Hot-air balloon</option>
                    <option value="fox">Sleeping fox</option>
                    <option value="lighthouse">Night lighthouse</option>
                    <option value="rocket">Rocket</option>
                    <option value="minimal">Minimal</option>
                  </select>
                </div>
                <div className={styles.row}>
                  <div className={styles.label}><b>Default cohorts tab</b></div>
                  <select
                    aria-label="Default cohorts tab"
                    className={styles.select}
                    value={prefs.home.defaultTab}
                    onChange={(e) => void update({ home: { defaultTab: e.target.value as HomeTab } })}
                  >
                    <option value="active">Active</option>
                    <option value="paused">Paused</option>
                    <option value="finished">Finished</option>
                  </select>
                </div>
                <div className={styles.row}>
                  <div className={styles.label}><b>Daily goal</b><small>Pieces that make a day count</small></div>
                  <select
                    aria-label="Daily pieces goal"
                    className={styles.select}
                    value={prefs.home.dailyGoalPieces}
                    onChange={(e) => void update({ home: { dailyGoalPieces: Number(e.target.value) as DailyGoalPieces } })}
                  >
                    <option value={1}>1 piece</option>
                    <option value={3}>3 pieces</option>
                    <option value={5}>5 pieces</option>
                  </select>
                </div>
                <label className={styles.switch}>
                  <span className={styles.label}><b>Progress hill &amp; scene</b><small>Animated hill and milestone board</small></span>
                  <input type="checkbox" checked={prefs.home.showProgressHero} onChange={(e) => void update({ home: { showProgressHero: e.target.checked } })} />
                  <i aria-hidden="true" />
                </label>
                <label className={styles.switch}>
                  <span className={styles.label}><b>Study rooms rail</b><small>Quiet rooms on the right</small></span>
                  <input type="checkbox" checked={prefs.home.showStudyRooms} onChange={(e) => void update({ home: { showStudyRooms: e.target.checked } })} />
                  <i aria-hidden="true" />
                </label>
                <label className={styles.switch}>
                  <span className={styles.label}><b>Compact card density</b><small>Fit more cohorts above the fold</small></span>
                  <input type="checkbox" checked={prefs.home.compactCards} onChange={(e) => void update({ home: { compactCards: e.target.checked } })} />
                  <i aria-hidden="true" />
                </label>
              </div>
            </>
          )}

          {section === 'social' && (
            <>
              <div className={`${styles.banner} ${styles.paperBanner}`}>
                <div className={styles.bannerBadges}>
                  <img src="/images/people/badges/still-here.webp" alt="" />
                  <img src="/images/people/badges/should-be-asleep.webp" alt="" />
                  <img src="/images/people/badges/pull-up-a-chair.webp" alt="" />
                </div>
                <div>
                  <b>Profile privacy &amp; audience</b>
                  <small>Open “Who sees what” on /u to preview Stranger / Follower / Friend views.</small>
                </div>
                <Link href="/u" className={`${styles.pill} ${styles.pillMain}`} style={{ marginLeft: 'auto' }}>
                  Open /u
                </Link>
              </div>
              <div className={styles.rows}>
                <div className={styles.row}>
                  <div className={styles.label}><b>Who can message me</b></div>
                  <select
                    aria-label="Who can message me"
                    className={styles.select}
                    value={prefs.social.messageAudience}
                    onChange={(e) => void update({ social: { messageAudience: e.target.value as MessageAudience } })}
                  >
                    <option value="everyone">Everyone</option>
                    <option value="followers">Followers</option>
                    <option value="friends">Friends</option>
                    <option value="nobody">Nobody</option>
                  </select>
                </div>
                <div className={styles.row}>
                  <div className={styles.label}><b>Nudge frequency</b><small>How often friends can nudge you</small></div>
                  <select
                    aria-label="Nudge frequency"
                    className={styles.select}
                    value={prefs.social.nudgeFrequency}
                    onChange={(e) => void update({ social: { nudgeFrequency: e.target.value as NudgeFrequency } })}
                  >
                    <option value="normal">Normal</option>
                    <option value="gentle">Gentle (1/day)</option>
                    <option value="off">Off</option>
                  </select>
                </div>
                <label className={styles.switch}>
                  <span className={styles.label}><b>Join friends’ daily photo automatically</b><small>Appear beside friends when studying together</small></span>
                  <input type="checkbox" checked={prefs.social.autoJoinPhoto} onChange={(e) => void update({ social: { autoJoinPhoto: e.target.checked } })} />
                  <i aria-hidden="true" />
                </label>
              </div>
            </>
          )}

          {section === 'notifications' && (
            <div className={styles.notifSplit}>
              <div className={styles.notifStage}>
                <div className={styles.horizonCard}>
                  <div className={styles.horizon}>
                    <div className={styles.horizonDay}>
                      <i className={styles.horizonSun} aria-hidden="true" />
                      <span>07:00 – 22:00 · Gentle nudges</span>
                    </div>
                    <div className={styles.horizonNight}>
                      <span style={{ color: '#ffd477' }}>{quietHours.enabled ? `${quietHours.start} – ${quietHours.end}` : 'Quiet off'}</span>
                      <span style={{ fontFamily: 'var(--font-playfair-display), serif', fontStyle: 'italic', color: '#dbe2ff' }}>Quiet after ten</span>
                      <img src="/images/people/badges/should-be-asleep.webp" alt="" />
                    </div>
                  </div>
                  <div className={styles.horizonCap}>
                    <span>Nothing wakes you during quiet hours</span>
                    <span>Local time</span>
                  </div>
                </div>

                <div className={`${styles.notifPreview} ${!nudgesActive ? styles.dimmed : ''}`}>
                  <img src="/images/people/badges/worth-a-nudge.webp" alt="" />
                  <div>
                    <b>Arjun cheered your Astronomy piece</b>
                    <small>14m ago · Arrives via {[channels.nudges.push && 'Push', channels.nudges.app && 'In-app'].filter(Boolean).join(' & ') || 'Muted'}</small>
                  </div>
                </div>

                <div className={`${styles.notifPreview} ${styles.postcard} ${!streakActive ? styles.dimmed : ''}`}>
                  <img src="/images/people/badges/pen-pals.webp" alt="" />
                  <div>
                    <b>One quiet piece before midnight</b>
                    <small>Evening rescue · Keeps your climb warm</small>
                  </div>
                </div>

                <div className={`${styles.notifPreview} ${digest === 'off' ? styles.dimmed : ''}`}>
                  <img src="/images/people/badges/same-frame.webp" alt="" />
                  <div>
                    <b>Sunday postcard: 5 pieces this week</b>
                    <small>{digest === 'off' ? 'Digest paused' : `${digest === 'daily' ? 'Daily' : 'Weekly'} email digest`}</small>
                  </div>
                </div>
              </div>

              <div className={styles.rows}>
                <span className={styles.eyebrow}>People</span>
                {NOTIF_EVENTS.filter((e) => e.group === 'people').map((ev) => {
                  const row = channels[ev.key];
                  return (
                    <div key={ev.key} className={styles.row}>
                      <div className={styles.label}>
                        <b>{ev.title}</b>
                        <small>{ev.hint}</small>
                      </div>
                      <div className={styles.nPills}>
                        {(['app', 'push', 'email'] as const).map((ch) => (
                          <button
                            key={ch}
                            type="button"
                            className={styles.nPill}
                            aria-pressed={row[ch]}
                            onClick={() => {
                              const next = { ...channels, [ev.key]: { ...row, [ch]: !row[ch] } };
                              void saveNotifications(next, quietHours, digest);
                            }}
                          >
                            {ch === 'app' ? 'App' : ch === 'push' ? 'Push' : 'Email'}
                          </button>
                        ))}
                      </div>
                    </div>
                  );
                })}

                <span className={styles.eyebrow}>Your rhythm</span>
                {NOTIF_EVENTS.filter((e) => e.group === 'rhythm').map((ev) => {
                  const row = channels[ev.key];
                  return (
                    <div key={ev.key} className={styles.row}>
                      <div className={styles.label}>
                        <b>{ev.title}</b>
                      </div>
                      <div className={styles.nPills}>
                        {(['app', 'push', 'email'] as const).map((ch) => (
                          <button
                            key={ch}
                            type="button"
                            className={styles.nPill}
                            aria-pressed={row[ch]}
                            onClick={() => {
                              const next = { ...channels, [ev.key]: { ...row, [ch]: !row[ch] } };
                              void saveNotifications(next, quietHours, digest);
                            }}
                          >
                            {ch === 'app' ? 'App' : ch === 'push' ? 'Push' : 'Email'}
                          </button>
                        ))}
                      </div>
                    </div>
                  );
                })}

                <div className={styles.row}>
                  <div className={styles.label}><b>Quiet hours</b></div>
                  <select
                    aria-label="Quiet hours"
                    className={styles.select}
                    value={quietHours.enabled ? `${quietHours.start}-${quietHours.end}` : 'off'}
                    onChange={(e) => {
                      const val = e.target.value;
                      const nextQ = val === 'off' ? { ...quietHours, enabled: false } : { enabled: true, start: val.split('-')[0], end: val.split('-')[1] };
                      void saveNotifications(channels, nextQ, digest);
                    }}
                  >
                    <option value="22:00-07:00">22:00 – 07:00</option>
                    <option value="23:00-08:00">23:00 – 08:00</option>
                    <option value="off">Off</option>
                  </select>
                </div>
                <div className={styles.row}>
                  <div className={styles.label}><b>Email digest</b></div>
                  <select
                    aria-label="Email digest"
                    className={styles.select}
                    value={digest}
                    onChange={(e) => void saveNotifications(channels, quietHours, e.target.value as DigestCadence)}
                  >
                    <option value="weekly">Weekly postcard</option>
                    <option value="daily">Daily</option>
                    <option value="off">Off</option>
                  </select>
                </div>
              </div>
            </div>
          )}

          {section === 'notes' && (
            <div className={styles.rows}>
              <div className={`${styles.banner} ${styles.paperBanner}`}>
                <div>
                  <b>How notes are sorted</b>
                  <small>Arrange per-lesson, per-cohort, diary, or by capture kind inside /notes.</small>
                </div>
                <Link href="/notes" className={`${styles.pill} ${styles.pillMain}`} style={{ marginLeft: 'auto' }}>
                  Open /notes
                </Link>
              </div>
              <div className={styles.row}>
                <div className={styles.label}><b>Reading theme</b><small>Used inside long-form readings and note sheets</small></div>
                <select
                  aria-label="Reading theme"
                  className={styles.select}
                  value={prefs.a11y.readingTheme}
                  onChange={(e) => void update({ a11y: { readingTheme: e.target.value as ReadingThemeChoice } })}
                >
                  <option value="dark">Cinema dark</option>
                  <option value="paper">Warm paper</option>
                  <option value="light">Crisp light</option>
                </select>
              </div>
            </div>
          )}

          {(section === 'plans' || section === 'family' || section === 'mcp') && <PlanSettings part={section} onPart={goTo} />}

          {section === 'rooms' && (
            <div className={styles.rows}>
              <div className={styles.row}>
                <div className={styles.label}><b>Default study room rhythm</b><small>Focus / break timer preset</small></div>
                <select
                  aria-label="Default study room rhythm"
                  className={styles.select}
                  value={prefs.studyroom.rhythm}
                  onChange={(e) => void update({ studyroom: { rhythm: e.target.value as StudyRoomRhythm } })}
                >
                  <option value="25/5">25 / 5 min</option>
                  <option value="50/10">50 / 10 min</option>
                  <option value="90/15">90 / 15 min</option>
                </select>
              </div>
              <label className={styles.switch}>
                <span className={styles.label}><b>Auto-start next timer</b><small>Move smoothly between focus and break</small></span>
                <input type="checkbox" checked={prefs.studyroom.autoStartNext} onChange={(e) => void update({ studyroom: { autoStartNext: e.target.checked } })} />
                <i aria-hidden="true" />
              </label>
            </div>
          )}

          {section === 'account' && (
            <div className={styles.rows}>
              {session?.user?.email && !isSharedGuestAccount(session.user) && (
                <div className={styles.row}>
                  <div className={styles.label}><b>Signed in as</b><small className={styles.email}>{session.user.email}</small></div>
                </div>
              )}
              <label className={styles.switch}>
                <span className={styles.label}><b>Reduce motion</b><small>Tone down transitions across Undone</small></span>
                <input type="checkbox" checked={prefs.a11y.reduceMotion} onChange={(e) => void update({ a11y: { reduceMotion: e.target.checked } })} />
                <i aria-hidden="true" />
              </label>
              <div className={styles.row}>
                <div className={styles.label}><b>Export my data</b><small>Download your profile, preferences, and cohorts as JSON</small></div>
                <button
                  type="button"
                  className={`${styles.pill} ${styles.pillSoft}`}
                  onClick={() => window.location.assign('/api/user/export')}
                >
                  Export JSON
                </button>
              </div>
              <div className={styles.row}>
                <div className={styles.label}>
                  <b>Account removal</b>
                  <small>{deleteConfirm ? 'Contact support or confirm account deletion in your workspace admin.' : 'Permanently remove your Undone account'}</small>
                </div>
                <button type="button" className={`${styles.pill} ${styles.pillDanger}`} onClick={() => setDeleteConfirm((v) => !v)}>
                  {deleteConfirm ? 'Cancel' : 'Delete account'}
                </button>
              </div>
            </div>
          )}

          <footer className={styles.foot}>
            <span>{saving ? 'Saving…' : 'Saves gently as you change things'}</span>
            <span>Synced across your devices</span>
          </footer>
        </section>
      </div>

      {feedModalOpen && (
        <FeedSettingsDialog
          initial={prefs.feed}
          onSave={(nextFeed) => void update({ feed: nextFeed })}
          onClose={() => setFeedModalOpen(false)}
        />
      )}
      {homeModalOpen && (
        <HomeCustomiseSheet
          initial={prefs.home}
          userName={displayName}
          onSave={(nextHome) => void update({ home: nextHome })}
          onClose={() => setHomeModalOpen(false)}
        />
      )}
    </main>
  );
}
