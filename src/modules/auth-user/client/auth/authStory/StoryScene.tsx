'use client';

import { useEffect, useState } from 'react';
import { ArrowRight, BookOpen, FileText, Flame, Heart, User } from 'lucide-react';
import styles from './StoryScene.module.css';

const PLAYLIST = [
  { title: 'Intro to Machine Learning', meta: '1.2M views', time: '12:34', tone: 'sky' },
  { title: 'Python for Beginners', meta: '842K views', time: '18:27', tone: 'ink' },
  { title: 'Neural Networks Explained', meta: '567K views', time: '14:02', tone: 'net' },
  { title: 'Data Visualization Basics', meta: '421K views', time: '16:45', tone: 'bars' },
  { title: 'Build Your First ML Model', meta: '312K views', time: '11:20', tone: 'idea' },
];

/** Real Undone moments: one idea per full-screen card, 60–240 s each, in seasons. */
const MOMENTS = [
  { season: 'Season 1', n: 3, title: 'A neuron is just a weighted vote', time: '2:10', art: 'net' },
  { season: 'Season 1', n: 4, title: 'Why we squash with a sigmoid', time: '1:40', art: 'curve' },
  { season: 'Season 2', n: 1, title: 'Your first model in 12 lines', time: '3:05', art: 'bars' },
];

const FRIENDS = ['#3b5bd6', '#2f8f83', '#e0a32e', '#6d4bd1'];

function Thumb({ tone }: { tone: string }) {
  return <span className={styles.thumb} data-tone={tone} aria-hidden="true" />;
}

export function StoryScene() {
  const [i, setI] = useState(0);
  useEffect(() => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const t = window.setInterval(() => setI(v => (v + 1) % MOMENTS.length), 2800);
    return () => window.clearInterval(t);
  }, []);

  return (
    <div className={styles.scene} aria-hidden="true">
      {/* 1 · Anything you already have */}
      <div className={styles.sources}>
        <span className={styles.note} style={{ top: -6, left: -18 }}>8 h playlist</span>
        <div className={styles.book}>
          <BookOpen size={18} />
          <b>Thinking, Fast &amp; Slowish</b>
          <i>Daniel Kahnemaybe</i>
        </div>
        <div className={styles.pdf}><FileText size={16} /> lecture-notes.pdf <small>42 pp</small></div>
        <div className={styles.playlist}>
          <span className={styles.tape} />
          <div className={styles.yt}><span className={styles.ytLogo} />YouTube</div>
          {PLAYLIST.map(v => (
            <div key={v.title} className={styles.row}>
              <span className={styles.rowThumb}><Thumb tone={v.tone} /><em>{v.time}</em></span>
              <span><b>{v.title}</b><small>{v.meta}</small></span>
            </div>
          ))}
        </div>
      </div>

      <ArrowRight className={styles.arrow} size={34} strokeWidth={2.2} />

      {/* 2 · The Undone feed: one moment at a time */}
      <div className={styles.phone}>
        <span className={styles.tape} />
        <div className={styles.screen}>
          <div className={styles.bars}>
            {MOMENTS.map((m, k) => <span key={m.title} data-on={k <= i || undefined} />)}
          </div>
          {MOMENTS.map((m, k) => (
            <article key={m.title} className={styles.moment} data-pos={k === i ? 'now' : k === (i + MOMENTS.length - 1) % MOMENTS.length ? 'past' : 'next'}>
              <Thumb tone={m.art} />
              <div className={styles.card}>
                <small>{m.season} · Moment {m.n}</small>
                <b>{m.title}</b>
                <span className={styles.pill}>{m.time}</span>
              </div>
            </article>
          ))}
          <span className={styles.swipe}>Swipe up for next</span>
        </div>
      </div>

      <ArrowRight className={styles.arrow} size={34} strokeWidth={2.2} />

      {/* 3 · Finished together */}
      <div className={styles.together}>
        <span className={styles.note} style={{ top: -34, left: 10 }}>Finish together</span>
        <div className={styles.circle}>
          {FRIENDS.map((c, k) => (
            <span key={c} className={styles.friend} style={{ background: c }} data-k={k}><User size={30} strokeWidth={1.6} /></span>
          ))}
          <Flame className={styles.flame} size={44} />
        </div>
        <span className={styles.day}>Day 12</span>
        <Heart className={styles.heart} size={18} />
      </div>
    </div>
  );
}
