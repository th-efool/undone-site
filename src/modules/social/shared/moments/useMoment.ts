'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import type { FeedItem, Today } from '../cards';
import { canAskForPush } from '../today/PushOffer';
import { after, pick, type Moment } from './engine';
import { recall, remember } from './store';

const LOOK_MS = 1500;
/** Whoever was away for this long comes back to a new visit. */
const AWAY_MS = 30 * 60_000;
const TYPING = 'input, textarea, select, [contenteditable="true"]';
/** Kept while this tab lives, so that going to a chat and back is still the same visit. */
let visit = { full: false, banner: false, since: 0, left: 0 };

/** Their attention is somewhere else: typing, another paper, a menu, something in their hand. */
const elsewhere = () => document.visibilityState === 'hidden' || !!document.activeElement?.matches(TYPING) || document.documentElement.hasAttribute('data-carrying') || !!document.querySelector('[role=dialog], [role=menu], [role=alertdialog]');

/**
 * Looks every now and then whether there is something to say, and says one thing at a time. All of it happens here: showing one, sending it away
 * and learning from that ask no server for anything. `busy`: the page itself has something going on.
 */
export function useMoment(data: Today, feed: FeedItem[] | undefined, busy: boolean) {
  const [moment, setMoment] = useState<Moment | null>(null);
  const now = useRef({ data, feed, busy, moment });
  useEffect(() => { now.current = { data, feed, busy, moment }; });
  const { id } = data.me;

  useEffect(() => { recall(id, data.me.memory); }, [id, data.me.memory]);
  useEffect(() => {
    const at = Date.now();
    if (!visit.since || (visit.left && at - visit.left > AWAY_MS)) visit = { full: false, banner: false, since: at, left: 0 };
    let touched = 0;
    const touch = () => { touched = Date.now(); };
    const hide = () => {
      if (document.visibilityState === 'hidden') visit.left = Date.now();
      else { if (visit.left && Date.now() - visit.left > AWAY_MS) visit = { full: false, banner: false, since: Date.now(), left: 0 }; visit.left = 0; }
    };
    const look = window.setInterval(() => {
      const { data: today, feed: items, busy: taken, moment: shown } = now.current;
      if (shown?.slot === 'full' || taken || (visit.full && visit.banner) || Date.now() - touched < LOOK_MS || elsewhere()) return;
      const clock = new Date();
      const day = clock.toLocaleDateString('en-CA');
      const memory = recall(id, today.me.memory);
      const rank = today.people[0].rank?.grade ?? 1;
      // Somebody new starts at the first grade, and hears of the second.
      if (!memory.grade && rank === 1 && !today.me.guest) remember(id, (known) => ({ ...known, grade: 1 }));
      const next = pick({ data: today, feed: items ?? [], memory, now: clock.getTime(), today: day, hour: clock.getHours(), monday: clock.getDay() === 1, canPush: canAskForPush(), visit: { full: visit.full, banner: visit.banner || !!shown, for: clock.getTime() - visit.since } });
      if (!next) return;
      visit[next.slot] = true;
      remember(id, (known) => after(known, next, 'shown', clock.getTime(), day));
      setMoment(next);
    }, LOOK_MS);
    window.addEventListener('pointerdown', touch, true);
    window.addEventListener('keydown', touch, true);
    document.addEventListener('visibilitychange', hide);
    return () => {
      visit.left = Date.now();
      window.clearInterval(look);
      window.removeEventListener('pointerdown', touch, true);
      window.removeEventListener('keydown', touch, true);
      document.removeEventListener('visibilitychange', hide);
    };
  }, [id]);

  /** It goes, and how they took it is remembered. */
  const end = useCallback((how: 'took' | 'closed') => {
    const gone = now.current.moment;
    if (!gone) return;
    remember(id, (known) => after(known, gone, how, Date.now(), new Date().toLocaleDateString('en-CA')));
    now.current.moment = null;
    setMoment(null);
  }, [id]);
  return { moment, end };
}
