'use client';

import { useEffect, useRef, useState } from 'react';
import { Check, ChevronRight, CircleHelp, Expand, Pause, Play, Volume2 } from 'lucide-react';
import { hop, squash, wobble } from '@/src/client/feel/bursts';
import { flickThrough } from '@/src/client/feel/flickThrough';
import { sparks } from '@undone/notes-board/feel';
import styles from './StoryScene.module.css';

/* The scene is drawn on a fixed 960×440 board and scaled to its column, so every part keeps its place. */
const W = 960;

type Art = 'peaks' | 'code' | 'net' | 'bars' | 'bulb';

function ThumbArt({ art }: { art: Art }) {
  switch (art) {
    case 'peaks':
      return (
        <svg viewBox="0 0 160 90" preserveAspectRatio="xMidYMid slice">
          <rect width="160" height="90" fill="#b9cdf3" />
          <ellipse cx="44" cy="26" rx="16" ry="6" fill="#fff" />
          <ellipse cx="56" cy="22" rx="10" ry="6" fill="#fff" />
          <path d="M0 78 L46 34 L72 58 L104 22 L160 74 L160 90 L0 90Z" fill="#4c5fc7" />
          <path d="M104 22 L118 36 L108 40 L100 30Z" fill="#dfe6fb" />
          <path d="M0 84 Q60 66 160 82 L160 90 L0 90Z" fill="#2c3e9e" />
        </svg>
      );
    case 'code':
      return (
        <svg viewBox="0 0 160 90" preserveAspectRatio="xMidYMid slice">
          <rect width="160" height="90" fill="#16245f" />
          {[18, 30, 42, 54, 66].map((y, i) => (
            <rect key={y} x={16 + (i % 2) * 10} y={y} width={[70, 48, 80, 40, 62][i]} height="4" rx="2" fill="#5f7be0" opacity=".85" />
          ))}
          <path d="M112 36 l-8 9 8 9 M132 36 l8 9 -8 9 M126 32 l-8 26" stroke="#cfdaff" strokeWidth="3" fill="none" strokeLinecap="round" />
        </svg>
      );
    case 'net':
      return (
        <svg viewBox="0 0 160 90" preserveAspectRatio="xMidYMid slice">
          <rect width="160" height="90" fill="#2d4fc9" />
          <path d="M50 22 L80 45 L50 68 M80 45 L110 22 M80 45 L110 68 M50 22 L50 68 M110 22 L110 68 M50 22 L110 22 M50 68 L110 68 M30 45 L50 22 M30 45 L50 68 M130 45 L110 22 M130 45 L110 68" stroke="#cfdaff" strokeWidth="1.6" fill="none" />
          {[[50, 22], [110, 22], [80, 45], [50, 68], [110, 68], [30, 45], [130, 45]].map(([x, y]) => (
            <circle key={`${x}-${y}`} cx={x} cy={y} r="6" fill="#fff" />
          ))}
        </svg>
      );
    case 'bars':
      return (
        <svg viewBox="0 0 160 90" preserveAspectRatio="xMidYMid slice">
          <rect width="160" height="90" fill="#2a47b8" />
          {[[40, 52], [62, 40], [84, 30], [106, 18]].map(([x, y]) => (
            <rect key={x} x={x} y={y} width="14" height={80 - y} fill="#a8bdf8" />
          ))}
          <rect x="30" y="80" width="100" height="2" fill="#dfe6fb" />
        </svg>
      );
    case 'bulb':
      return (
        <svg viewBox="0 0 160 90" preserveAspectRatio="xMidYMid slice">
          <rect width="160" height="90" fill="#1b2a6b" />
          <g stroke="#fff" strokeWidth="2.6" fill="none" strokeLinecap="round">
            <path d="M80 22 a16 16 0 0 1 10 28 v8 h-20 v-8 a16 16 0 0 1 10 -28Z" />
            <path d="M72 64 h16 M74 69 h12" />
            <path d="M80 10 v5 M58 18 l4 4 M102 18 l-4 4 M50 38 h6 M104 38 h6" />
          </g>
        </svg>
      );
  }
}

const PLAYLIST: { title: string; meta: string; time: string; art: Art }[] = [
  { title: 'Intro to Machine Learning', meta: '1.2M views • 1 year ago', time: '12:34', art: 'peaks' },
  { title: 'Python for Beginners', meta: '842K views • 1 year ago', time: '18:27', art: 'code' },
  { title: 'Neural Networks Explained', meta: '567K views • 10 months ago', time: '14:02', art: 'net' },
  { title: 'Data Visualization Basics', meta: '421K views • 9 months ago', time: '16:45', art: 'bars' },
  { title: 'Build Your First ML Model', meta: '312K views • 8 months ago', time: '11:20', art: 'bulb' },
];

/** The /play feed: one 2-minute moment centre stage, the previous and next peeking at the sides. */
const FEED: { title: string; art: Art }[] = [
  { title: 'What is Machine Learning?', art: 'peaks' },
  { title: 'Python Basics', art: 'code' },
  { title: 'Neural Networks', art: 'net' },
  { title: 'Data Visualization', art: 'bars' },
  { title: 'Your First Model', art: 'bulb' },
];

type Person = { bg: string; skin: string; hair: string; shirt: string; style: 'bob' | 'bun' | 'long' | 'curly' };
const FRIENDS: Person[] = [
  { bg: '#3f63d8', skin: '#f3c8a8', hair: '#1d1b2e', shirt: '#9fc0f2', style: 'bob' },
  { bg: '#2f8f83', skin: '#c98f6b', hair: '#1d1b2e', shirt: '#e9a62b', style: 'bun' },
  { bg: '#f0c23c', skin: '#f1c3a1', hair: '#d4532b', shirt: '#2a3f9e', style: 'long' },
  { bg: '#6a4fd0', skin: '#8a5a3c', hair: '#1d1b2e', shirt: '#9fc0f2', style: 'curly' },
];

function Friend({ p }: { p: Person }) {
  return (
    <svg viewBox="0 0 100 100">
      <circle cx="50" cy="50" r="50" fill={p.bg} />
      {p.style === 'long' && <path d="M26 46 Q24 18 50 16 Q78 18 74 50 L78 80 L22 80Z" fill={p.hair} />}
      {p.style === 'curly' && (
        <g fill={p.hair}>
          {[[34, 26], [50, 18], [66, 26], [28, 42], [72, 42], [30, 58], [70, 58]].map(([x, y]) => <circle key={`${x}-${y}`} cx={x} cy={y} r="12" />)}
        </g>
      )}
      <path d="M16 100 Q18 70 50 68 Q82 70 84 100Z" fill={p.shirt} />
      <rect x="43" y="56" width="14" height="14" rx="4" fill={p.skin} />
      <ellipse cx="50" cy="44" rx="16" ry="19" fill={p.skin} />
      {p.style === 'bob' && <path d="M31 50 Q28 20 50 22 Q72 20 69 50 L66 34 Q50 34 38 28 L34 50Z" fill={p.hair} />}
      {p.style === 'bun' && (
        <g fill={p.hair}>
          <circle cx="50" cy="16" r="9" />
          <path d="M33 42 Q32 22 50 23 Q68 22 67 42 Q60 30 50 31 Q40 30 33 42Z" />
        </g>
      )}
      {p.style === 'long' && <path d="M33 40 Q36 24 50 25 Q64 24 67 40 Q56 31 42 34Z" fill={p.hair} />}
      {p.style === 'curly' && <path d="M34 40 Q36 26 50 27 Q64 26 66 40 Q50 32 34 40Z" fill={p.hair} />}
    </svg>
  );
}

const Arrow = ({ left }: { left: number }) => (
  <svg className={styles.arrow} style={{ left }} viewBox="0 0 60 30">
    <path d="M2 18 Q28 8 54 14 M44 6 L56 14 L44 22" fill="none" stroke="#0b1a52" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

const SPEEDS = ['1x', '1.25x', '1.5x', '2x'] as const;

export function StoryScene() {
  const box = useRef<HTMLDivElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(1);
  const [at, setAt] = useState(2);
  const [paused, setPaused] = useState(false);
  const [speedIdx, setSpeedIdx] = useState(0);
  const [day, setDay] = useState(12);
  const manualTimer = useRef(0);
  const manualPaused = useRef(false);

  const selectEpisode = (next: number) => {
    window.clearTimeout(manualTimer.current);
    manualPaused.current = true;
    manualTimer.current = window.setTimeout(() => { manualPaused.current = false; }, 8000);
    setAt(((next % FEED.length) + FEED.length) % FEED.length);
  };

  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setScale(e.contentRect.width / W));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const t = window.setInterval(() => {
      if (paused || manualPaused.current) return;
      setAt((v) => (v + 1) % FEED.length);
    }, 3200);
    return () => {
      window.clearInterval(t);
      window.clearTimeout(manualTimer.current);
    };
  }, [paused]);

  return (
    <div ref={box} className={styles.frame} style={{ height: 440 * scale }} aria-hidden="true">
      <div className={styles.board} style={{ transform: `scale(${scale})` }}>
        {/* 1 · Anything you already have */}
        <span className={styles.playlistNote}>8 h playlist</span>
        <svg className={styles.noteArrow} viewBox="0 0 60 90">
          <path d="M14 4 Q4 46 44 78" fill="none" stroke="#0b1a52" strokeWidth="2.2" strokeLinecap="round" />
          <path d="M32 78 L45 79 L42 66" fill="none" stroke="#0b1a52" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
        <span className={styles.dashes} style={{ left: 108, top: 8, transform: 'rotate(-24deg)' }} />

        <div className={styles.book} onClick={(e) => wobble(e.currentTarget)}>
          <b>Atomic Hobbits</b>
          <i>tiny changes, second breakfasts</i>
          <small>James Clearly</small>
        </div>
        <div className={styles.podcast} onClick={(e) => wobble(e.currentTarget)}>
          <svg className={styles.podArt} viewBox="0 0 40 40"><rect width="40" height="40" rx="7" fill="#1c1c22" /><circle cx="20" cy="16" r="7" fill="none" stroke="#f0c23c" strokeWidth="2.6" /><path d="M20 23 v8 M14 31 h12" stroke="#f0c23c" strokeWidth="2.6" strokeLinecap="round" /></svg>
          <span><b>The Huberman Flab</b><small>Podcast · 3 h 10 min</small></span>
        </div>

        <span className={styles.bluePaper} />
        <span className={styles.bluePaper2} />
        <div className={styles.sheetBack} />
        <div className={styles.playlist}>
          <span className={styles.tape} />
          <div className={styles.ytBrand}><span className={styles.ytLogo} />YouTube</div>
          {PLAYLIST.map((v, idx) => (
            <div
              key={v.title}
              className={styles.row}
              data-active={idx === at || undefined}
              onClick={(e) => {
                squash(e.currentTarget);
                selectEpisode(idx);
              }}
            >
              <span className={styles.rowThumb}><ThumbArt art={v.art} /><em>{v.time}</em></span>
              <span className={styles.rowText}><b>{v.title}</b><small>{v.meta}</small></span>
            </div>
          ))}
        </div>

        <Arrow left={352} />

        {/* 2 · The real Undone feed, on a phone turned sideways */}
        <span className={styles.dashes} style={{ left: 420, top: 104, transform: 'rotate(-50deg)' }} />
        <span className={styles.dashes} style={{ left: 652, top: 96, transform: 'rotate(40deg)' }} />
        <div className={styles.phone}>
          <span className={styles.phoneTape} />
          <span className={styles.notch} />
          <div className={styles.screen}>
            <div className={styles.pills}>
              {FEED.map((m, k) => <i key={m.title} data-state={k === at ? 'now' : k < at ? 'done' : undefined} onClick={() => selectEpisode(k)} />)}
            </div>
            <div className={styles.feedHead}>
              <span className={styles.feedTitle}>
                <b>{FEED[at].title}</b>
                <small><span className={styles.ytMini} />YouTube <em>•</em> 2:10 moment</small>
              </span>
              <span className={styles.ep}>
                <svg viewBox="0 0 20 20"><circle cx="10" cy="10" r="8" fill="none" stroke="rgba(255,255,255,.18)" strokeWidth="2.4" /><circle cx="10" cy="10" r="8" fill="none" stroke="#5430FF" strokeWidth="2.4" strokeDasharray={`${((at + 1) / FEED.length) * 50.3} 60`} transform="rotate(-90 10 10)" /></svg>
                <b>S1 E{at + 1}</b>
              </span>
            </div>
            <div
              ref={stageRef}
              className={styles.stage}
              onPointerDown={(e) => flickThrough(e, stageRef.current, (by) => selectEpisode(at + by))}
            >
              {FEED.map((m, k) => {
                const off = k - at;
                if (Math.abs(off) > 1) return null;
                return (
                  <div
                    key={m.title}
                    className={styles.node}
                    data-off={off}
                    onClick={() => {
                      if (off === 0) setPaused((p) => !p);
                      else selectEpisode(k);
                    }}
                  >
                    <ThumbArt art={m.art} />
                    {off === 0 ? (
                      <>
                        <span className={styles.playBtn}>{paused ? <Play size={10} fill="currentColor" /> : <Pause size={9} fill="currentColor" />}</span>
                        <span className={styles.scrub} data-paused={paused || undefined}><i /></span>
                      </>
                    ) : (
                      <span className={styles.peekBadge}><Play size={5} fill="currentColor" />{off < 0 ? 'Previous' : 'Up next'}</span>
                    )}
                  </div>
                );
              })}
            </div>
            <div className={styles.dock}>
              <i><Expand size={7} /></i>
              <i><Volume2 size={7} /></i>
              <i data-done=""><Check size={7} strokeWidth={3} /></i>
              <i onClick={(e) => { hop(e.currentTarget); selectEpisode(at + 1); }}><ChevronRight size={8} /></i>
              <i className={styles.speed} onClick={(e) => { hop(e.currentTarget); setSpeedIdx((s) => (s + 1) % SPEEDS.length); }}>{SPEEDS[speedIdx]}</i>
              <i><CircleHelp size={7} /></i>
            </div>
          </div>
        </div>

        <Arrow left={690} />

        {/* 3 · Finished together */}
        <span className={styles.togetherNote}>Finish together</span>
        <span className={styles.dashes} style={{ left: 900, top: 52, transform: 'rotate(60deg)' }} />
        <span className={styles.dashes} style={{ left: 736, top: 108, transform: 'rotate(-62deg)' }} />
        <div className={styles.circle}>
          {FRIENDS.map((p, k) => (
            <span key={p.bg} className={styles.friend} data-k={k} onClick={(e) => hop(e.currentTarget)}><Friend p={p} /></span>
          ))}
          <svg
            className={styles.flame}
            viewBox="0 0 80 80"
            onClick={(e) => {
              const r = e.currentTarget.getBoundingClientRect();
              sparks(r.left + r.width / 2, r.top + r.height / 2, ['#f0c23c', '#f2672a']);
              setDay((d) => (d === 12 ? 13 : 12));
            }}
          >
            <path d="M40 4 v8 M14 16 l6 6 M66 16 l-6 6 M4 44 h8 M68 44 h8 M14 70 l6 -5 M66 70 l-6 -5" stroke="#f0c23c" strokeWidth="2.4" strokeLinecap="round" />
            <path d="M40 18 C52 32 60 40 58 54 C56 66 48 72 40 72 C30 72 22 64 22 54 C22 44 30 40 32 30 C36 38 38 40 40 42 C42 34 42 26 40 18Z" fill="#f2672a" />
            <path d="M40 44 C46 52 50 56 48 62 C46 68 42 70 40 70 C36 70 32 66 32 61 C32 55 36 52 38 48 C39 51 40 50 40 44Z" fill="#f7b33c" />
          </svg>
        </div>
        <span
          className={styles.day}
          onClick={(e) => {
            const r = e.currentTarget.getBoundingClientRect();
            sparks(r.left + r.width / 2, r.top + r.height / 2, ['#f0c23c', '#4a6fd3']);
            setDay((d) => (d === 12 ? 13 : 12));
          }}
        >Day {day}</span>
        <svg className={styles.heart} viewBox="0 0 30 26"><path d="M15 24 C4 16 2 10 4 6 C7 1 13 2 15 8 C17 2 23 1 26 6 C28 10 26 16 15 24Z" fill="none" stroke="#1f2a8f" strokeWidth="2" strokeLinejoin="round" /></svg>
      </div>
    </div>
  );
}
