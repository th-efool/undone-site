'use client';

import { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { ArrowDown } from 'lucide-react';
import { bloom } from '@/src/client/feel/bursts';
import { carryFrom } from '@/src/client/feel/carry';
import { swallowClick } from '@/src/client/feel/still';
import { Face } from '@/src/modules/social/shared/face/Face';
import { pageOf } from '@/src/modules/social/shared/people-ui/api';
import { PersonCard } from '@/src/modules/social/shared/people-ui/PersonCard';
import { chatStore, useChats, type Room, type Shown } from '../store';
import { useLongPress } from '../useLongPress';
import { useChatUi } from '../ui';
import { dayName, messageInShort, serviceLine } from '../words';
import { useTell } from '../useTell';
import { useRoomActs } from './acts';
import { Bubble, type BubbleProps } from './Bubble';
import { firstNew, group, keyOf, type Run } from './runs';
import { useSwipe } from './useSwipe';
import styles from './Talk.module.css';

type Shared = Pick<BubbleProps, 'named' | 'alone' | 'me'>;
const RunView = memo(function RunView({ run: { messages, service }, named, alone, me }: { run: Run } & Shared) {
  if (service) return <p className={styles.note} data-key={keyOf(messages[0])} data-seq={messages[0].seq}><span>{messages[0].service && serviceLine(messages[0].service, me?.id)}</span></p>;
  const [{ author, mine }] = messages;
  return (
    <div className={styles.run}>
      {named && !mine && <span className={styles.face} data-low={messages[messages.length - 1].reactions.length > 0 || undefined}><PersonCard person={author}><Link href={pageOf(author)} aria-label={author.fullName}><Face person={author} /></Link></PersonCard></span>}
      <div className={styles.lines}>{messages.map((message, index) => <Bubble key={keyOf(message)} message={message} first={index === 0} last={index === messages.length - 1} named={named} alone={alone} me={me} />)}</div>
    </div>
  );
}, (a, b) => a.named === b.named && a.alone === b.alone && a.me === b.me && a.run.messages.length === b.run.messages.length && a.run.messages.every((message, index) => message === b.run.messages[index]));

/** Close enough to the end to follow what comes. */
const NEAR = 60;

/**
 * The messages. The box is a reversed column: its scroll position counts from the end, so older messages can come in above, pictures can load
 * and the writing line can grow without anything moving. What changes below while I read further up is made good by hand (`hold`). Memo: the room draws again with every letter I type.
 */
export const Talk = memo(function Talk({ id, room, named, alone, unread }: { id: string; room: Room; unread: number } & Omit<Shared, 'me'>) {
  const me = useChats((state) => state.me);
  const { picked, pick } = useChatUi();
  const acts = useRoomActs();
  const tell = useTell();
  const box = useRef<HTMLDivElement>(null);
  const inner = useRef<HTMLDivElement>(null);
  const hold = useRef<{ element: Element; top: number } | null>(null);
  const [away, setAway] = useState(false);
  const [line, setLine] = useState<number | null>(null);
  const [news, setNews] = useState('');
  const settled = useRef(false);
  const lastSeq = useRef(0);
  const { messages, loading, older, newer, jump, readSeq } = room;
  const days = useMemo(() => group(messages, line), [messages, line]);

  const atEnd = useCallback(() => Math.abs(box.current!.scrollTop) < NEAR, []);
  const find = (element: EventTarget | null) => {
    const key = (element as HTMLElement).closest?.<HTMLElement>('[data-key]')?.dataset.key;
    return messages.find((message) => keyOf(message) === key);
  };
  /** Remembers what is in the middle of the screen and where. */
  const look = useCallback(() => {
    const frame = box.current!.getBoundingClientRect();
    const element = atEnd() ? null : document.elementFromPoint(frame.left + frame.width / 2, frame.top + frame.height * 0.4)?.closest('[data-run]');
    hold.current = element && inner.current!.contains(element) ? { element, top: element.getBoundingClientRect().top } : null;
  }, [atEnd]);
  const keep = useCallback(() => {
    if (!hold.current?.element.isConnected) return;
    const moved = hold.current.element.getBoundingClientRect().top - hold.current.top;
    if (Math.abs(moved) > 0.5) box.current!.scrollTop += moved;
  }, []);
  const read = useCallback(() => { if (atEnd() && !chatStore.get().rooms[id]?.newer) chatStore.read(id); }, [atEnd, id]);

  // Whatever grows or arrives below keeps its hands off what I read.
  useLayoutEffect(keep, [days, keep]);
  useEffect(() => {
    const watch = new ResizeObserver(keep);
    watch.observe(inner.current!);
    return () => watch.disconnect();
  }, [keep]);

  // Once, when the first messages are here: the "New" line, at the top of the screen when there is much below it.
  useLayoutEffect(() => {
    if (loading || settled.current || !messages.length) return;
    settled.current = true;
    lastSeq.current = messages.findLast(({ state }) => !state)?.seq ?? 0;
    setLine(firstNew(messages, readSeq));
  }, [loading, messages, readSeq]);
  useLayoutEffect(() => {
    if (line && !jump) { inner.current!.querySelector('[data-line]')?.scrollIntoView({ block: 'start', behavior: 'instant' }); look(); setAway(!atEnd()); }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- where to stand is decided once per line
  }, [line]);

  // New messages: read when I am at the end and look at the page, a line above them when not.
  useEffect(() => {
    const newest = messages.findLast(({ state }) => !state);
    if (settled.current && newest && newest.seq > lastSeq.current) {
      const from = firstNew(messages, lastSeq.current);
      if (from) {
        const first = messages.find(({ seq }) => seq === from)!;
        setNews(`${first.author.name}: ${messageInShort(first, me?.id)}`);
        if (!atEnd() || document.visibilityState === 'hidden') setLine((now) => now ?? from);
      }
      lastSeq.current = newest.seq;
    }
    if (messages.at(-1)?.state === 'sending') { setLine(null); box.current!.scrollTop = 0; hold.current = null; }
    if (settled.current) read();
  }, [messages, me, atEnd, read]);
  useEffect(() => {
    document.addEventListener('visibilitychange', read);
    return () => document.removeEventListener('visibilitychange', read);
  }, [read]);

  // A jump lands on the message, or on the next one when it is gone, and lights it up.
  useLayoutEffect(() => {
    if (!jump) return;
    const goal = messages.find(({ seq }) => seq >= jump.seq);
    const element = goal && inner.current!.querySelector(`[data-key="${CSS.escape(keyOf(goal))}"]`);
    if (!element) return;
    const distance = Math.abs(element.getBoundingClientRect().top - box.current!.getBoundingClientRect().top);
    const smooth = distance < box.current!.clientHeight * 2 && !matchMedia('(prefers-reduced-motion: reduce)').matches;
    hold.current = null;
    element.scrollIntoView({ block: 'center', behavior: smooth ? 'smooth' : 'instant' });
    // Rows that were never drawn had guessed heights: look again once they are.
    const again = requestAnimationFrame(() => { if (!smooth) element.scrollIntoView({ block: 'center', behavior: 'instant' }); look(); });
    element.setAttribute('data-lit', '');
    const done = setTimeout(() => element.removeAttribute('data-lit'), 1800);
    return () => { cancelAnimationFrame(again); clearTimeout(done); element.removeAttribute('data-lit'); };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- each jump happens once
  }, [jump]);

  // Older ones load well before the top is reached, newer ones after a jump into the past.
  const top = useRef<HTMLDivElement>(null);
  const bottom = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const watch = new IntersectionObserver((entries) => {
      for (const { isIntersecting, target } of entries) if (isIntersecting) void (target === top.current ? chatStore.loadOlder(id) : chatStore.loadNewer(id));
    }, { root: box.current, rootMargin: '1200px 0px' });
    if (older && !loading) watch.observe(top.current!);
    if (newer && !loading) watch.observe(bottom.current!);
    return () => watch.disconnect();
  }, [id, older, newer, loading, messages.length]);

  const back = useRef<number | null>(null);
  const scroll = () => {
    look();
    const far = Math.abs(box.current!.scrollTop) > 300;
    if (far !== away) setAway(far);
    read();
  };
  const down = async () => {
    if (back.current) { const seq = back.current; back.current = null; void chatStore.jumpTo(seq); return; }
    const unreadLine = inner.current?.querySelector<HTMLElement>('[data-line]');
    if (unreadLine && unreadLine.getBoundingClientRect().top > box.current!.getBoundingClientRect().bottom) {
      unreadLine.scrollIntoView({ block: 'start', behavior: 'smooth' });
      return;
    }
    await chatStore.toEnd(id);
    hold.current = null;
    const far = Math.abs(box.current!.scrollTop) > box.current!.clientHeight * 3;
    box.current!.scrollTo({ top: 0, behavior: far ? 'instant' : 'smooth' });
  };

  const lift = (target: HTMLElement) => {
    const message = find(target);
    const bubble = target.closest('[role=article]')?.querySelector<HTMLElement>('[data-hold] > div');
    return message && bubble && message.kind !== 'SERVICE' && !picked ? acts.lift(message, bubble) : null;
  };
  const press = useLongPress((at, target) => { const message = find(target); if (message && message.kind !== 'SERVICE' && !picked) acts.menu(message, at); }, lift);
  /** Two clicks or two taps on a message: a heart, or it is taken back. */
  const love = (target: HTMLElement, x: number, y: number) => {
    const message = find(target);
    if (!message || message.state || message.gone || message.kind === 'SERVICE' || picked || chatStore.get().guest || target.closest('button, a, [role=slider], pre')) return;
    window.getSelection()?.removeAllRanges();
    const on = !message.reactions.some(({ emoji, mine }) => emoji === '❤️' && mine);
    if (on) bloom('❤️', x, y);
    acts.react(message, '❤️', on);
  };
  const tapped = useRef({ at: 0, x: 0, y: 0 });
  const doubled = useRef(-1000);
  const swipe = useSwipe((element) => { const message = find(element); if (message) acts.reply(message); });
  const toggle = (message: Shown) => pick(picked!.some((one) => one.id === message.id) ? picked!.filter((one) => one.id !== message.id) : [...picked!, message]);

  const keys = (event: React.KeyboardEvent) => {
    const now = (event.target as HTMLElement).closest<HTMLElement>('[role=article]');
    if (event.key === 'ArrowUp' || event.key === 'ArrowDown') {
      if (event.target !== now && event.target !== box.current) return;
      event.preventDefault();
      const all = [...inner.current!.querySelectorAll<HTMLElement>('[role=article]')];
      const next = now ? all[all.indexOf(now) + (event.key === 'ArrowUp' ? -1 : 1)] : all.at(-1);
      next?.focus({ preventScroll: true });
      next?.scrollIntoView({ block: 'nearest', behavior: 'instant' });
    } else if (event.key === 'Enter' && event.target === now && now) {
      const message = find(now);
      if (message && picked) toggle(message); else if (message) acts.menu(message, now);
    }
  };

  // Showing the button to the end must not draw them all again.
  const rows = useMemo(() => days.map(({ day, runs }) => (
    <section key={runs[0].key} aria-label={dayName(day)}>
      <p className={styles.day}><span>{dayName(day)}</span></p>
      {runs.map((run) => (
        <div key={run.key} data-run className={styles.block}>
          {run.line && <p className={styles.new} data-line><span>New</span></p>}
          <RunView run={run} named={named} alone={alone} me={me} />
        </div>
      ))}
    </section>
  )), [days, named, alone, me]);

  return (
    <div className={styles.talk}>
      <div
        ref={box} className={styles.scroll} role="log" aria-live="off" aria-label="Messages" aria-busy={loading} tabIndex={0} onScroll={scroll} onKeyDown={keys} {...press} {...swipe}
        onDragStart={(event) => { if ((event.target as HTMLElement).closest('[data-hold]')) event.preventDefault(); }}
        onPointerDown={(event) => {
          press.onPointerDown(event);
          const target = event.target as HTMLElement;
          // Words can still be selected: on them the mouse has to rest first.
          if (event.pointerType === 'mouse' && target.closest('[data-hold]') && !target.closest('[role=slider], pre, [data-tools]')) carryFrom(event, () => lift(target), { hold: !!target.closest('[data-text]') });
        }}
        onPointerUp={(event) => {
          press.onPointerUp();
          if (event.pointerType !== 'touch' || !(event.target as HTMLElement).closest('[data-hold]')) return;
          const [last, now] = [tapped.current, { at: event.timeStamp, x: event.clientX, y: event.clientY }];
          const twice = now.at - last.at < 320 && Math.hypot(now.x - last.x, now.y - last.y) < 24;
          tapped.current = twice ? { ...now, at: 0 } : now;
          if (!twice) return;
          doubled.current = now.at;
          // The heart moves things about under the finger.
          swallowClick();
          love(event.target as HTMLElement, now.x, now.y);
        }}
        onContextMenu={(event) => { if (find(event.target)) press.onContextMenu(event); }}
        onClickCapture={(event) => {
          press.onClickCapture(event);
          const message = picked && !event.defaultPrevented ? find(event.target) : null;
          if (message && message.kind !== 'SERVICE' && !message.state) { event.preventDefault(); event.stopPropagation(); toggle(message); }
        }}
        // Fingers were counted above: not every phone calls two taps a double click.
        onDoubleClick={(event) => { if (event.timeStamp - doubled.current > 600) love(event.target as HTMLElement, event.clientX, event.clientY); }}
      >
        <div ref={inner} className={styles.inner}>
          <div ref={top} />
          {older && <p className={styles.more} aria-hidden="true"><i /><i /><i /></p>}
          {rows}
          <div ref={bottom} />
        </div>
      </div>
      <button type="button" className={styles.down} data-on={away || newer || undefined} tabIndex={away || newer ? 0 : -1} aria-hidden={!(away || newer)} aria-label={unread ? `To the newest, ${unread} unread` : 'To the newest'} onClick={() => void tell(down())}><ArrowDown aria-hidden="true" />{unread > 0 && <b>{unread}</b>}</button>
      <p className={styles.live} aria-live="polite">{news}</p>
    </div>
  );
});
