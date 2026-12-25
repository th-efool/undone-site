'use client';

import { useDeferredValue, useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Search } from 'lucide-react';
import type { MenuSpot } from '@/src/client/components/ui/PaperMenu';
import { EMOJI, findEmoji, recentEmoji, rememberEmoji, type Emoji } from './emoji';
import styles from './EmojiPicker.module.css';

const plain = (emoji: string): Emoji => ({ emoji, words: [] });

/** The one above or below, whatever group it is in. */
function neighbour(from: HTMLElement, all: HTMLElement[], down: boolean) {
  const now = from.getBoundingClientRect();
  const rows = all.map((one) => ({ one, box: one.getBoundingClientRect() })).filter(({ box }) => (down ? box.top > now.top + 4 : box.top < now.top - 4));
  const top = (down ? Math.min : Math.max)(...rows.map(({ box }) => box.top));
  return rows.filter(({ box }) => Math.abs(box.top - top) < 4).sort((a, b) => Math.abs(a.box.left - now.left) - Math.abs(b.box.left - now.left))[0]?.one;
}

/** Opens above (or under) `at` and stays open, so several can be picked; whoever opened it closes it. Search keeps the focus, the arrows move through the emoji. */
export function EmojiPicker({ at, onPick, onClose }: { at: MenuSpot; onPick: (emoji: string) => void; onClose: () => void }) {
  const id = useId();
  const box = useRef<HTMLDivElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const [query, setQuery] = useState('');
  const asked = useDeferredValue(query.trim());
  const [recent] = useState(recentEmoji);
  const [active, setActive] = useState<string | null>(null);
  const [seen, setSeen] = useState(0);
  const [spot, setSpot] = useState<{ left: number; top: number } | null>(null);
  const groups = asked ? [{ name: 'Found', icon: '', list: findEmoji(asked) }] : [{ name: 'Used lately', icon: '🕘', list: recent.map(plain) }, ...EMOJI];
  const found = asked ? groups[0].list : null;
  const chosen = active ?? (found?.length ? '0-0' : null);

  useLayoutEffect(() => {
    const { offsetWidth: w, offsetHeight: h } = box.current!;
    const anchor = at instanceof HTMLElement ? at.getBoundingClientRect() : { left: at.x, right: at.x, top: at.y, bottom: at.y };
    const top = anchor.top - h - 10 > 8 ? anchor.top - h - 10 : anchor.bottom + 10;
    setSpot({ left: Math.max(8, Math.min(anchor.right - w, innerWidth - w - 8)), top: Math.max(8, Math.min(top, innerHeight - h - 8)) });
  }, [at]);

  useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    const away = (event: PointerEvent) => {
      const target = event.target as Node;
      if (!box.current?.contains(target) && !(at instanceof HTMLElement && at.contains(target))) onClose();
    };
    document.addEventListener('pointerdown', away, true);
    return () => {
      document.removeEventListener('pointerdown', away, true);
      if (before?.isConnected && (document.activeElement === document.body || !document.activeElement)) before.focus({ preventScroll: true });
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once per opening
  }, []);
  const placed = !!spot;
  useEffect(() => {
    // Nothing hidden takes the focus, so not before it has its place. On a phone the keyboard would cover what somebody came for.
    if (placed) (window.matchMedia('(pointer: coarse)').matches ? box.current : box.current?.querySelector('input'))?.focus({ preventScroll: true });
  }, [placed]);

  const pick = (emoji: string) => { rememberEmoji(emoji); onPick(emoji); };
  const options = () => [...list.current!.querySelectorAll<HTMLElement>('[role=option]')];
  const keys = (event: React.KeyboardEvent) => {
    event.stopPropagation();
    if (event.key === 'Escape') { event.preventDefault(); if (query) { setQuery(''); setActive(null); } else onClose(); return; }
    const all = options();
    const now = all.find((one) => one.dataset.at === chosen);
    if (event.key === 'Enter') { event.preventDefault(); if (now) pick(now.dataset.emoji!); return; }
    const sideways = event.key === 'ArrowLeft' || event.key === 'ArrowRight';
    if ((sideways && !active) || !(sideways || event.key === 'ArrowUp' || event.key === 'ArrowDown') || !all.length) return;
    event.preventDefault();
    const next = !now ? all[0] : sideways ? all[all.indexOf(now) + (event.key === 'ArrowRight' ? 1 : -1)] : neighbour(now, all, event.key === 'ArrowDown');
    if (!next) return;
    setActive(next.dataset.at!);
    next.scrollIntoView({ block: 'nearest' });
  };
  const goTo = (index: number) => {
    const wanted = list.current!.querySelectorAll('section')[index];
    list.current!.scrollTo({ top: wanted.offsetTop });
    setSeen(index);
  };
  const scrolled = () => {
    const { scrollTop } = list.current!;
    setSeen([...list.current!.querySelectorAll('section')].findLastIndex((section) => section.offsetTop <= scrollTop + 24));
  };

  return createPortal(
    <>
      <div className={styles.shade} aria-hidden="true" />
      <div ref={box} role="dialog" aria-label="Emoji" tabIndex={-1} className={styles.box} style={spot ?? { visibility: 'hidden', left: 0, top: 0 }} onKeyDown={keys}>
        <label className={styles.search}>
          <Search aria-hidden="true" />
          <input
            data-bare-input
            value={query} placeholder="Find an emoji" autoComplete="off" spellCheck={false} role="combobox" aria-expanded="true" aria-controls={`${id}-list`} aria-activedescendant={chosen ? `${id}-${chosen}` : undefined}
            onChange={(event) => { setQuery(event.target.value); setActive(null); list.current?.scrollTo({ top: 0 }); }}
          />
        </label>
        <div ref={list} id={`${id}-list`} role="listbox" aria-label="Emoji" className={styles.list} onScroll={asked ? undefined : scrolled}>
          {groups.map((group, row) => group.list.length > 0 && (
            <section key={group.name} role="group" aria-label={group.name}>
              {!asked && <h3>{group.name}</h3>}
              <div className={styles.grid}>
                {group.list.map(({ emoji, words }, index) => {
                  const key = `${row}-${index}`;
                  return <button key={emoji} type="button" id={`${id}-${key}`} role="option" aria-selected={key === chosen} aria-label={words.join(' ') || emoji} title={words[0]} tabIndex={-1} data-at={key} data-emoji={emoji} onClick={() => pick(emoji)}>{emoji}</button>;
                })}
              </div>
            </section>
          ))}
          {found?.length === 0 && <p>No emoji for “{asked}”.</p>}
        </div>
        {!asked && (
          <nav className={styles.tabs} aria-label="Groups of emoji">
            {groups.map(({ name, icon }, index) => <button key={name} type="button" tabIndex={-1} aria-label={name} title={name} aria-current={seen === index || undefined} onClick={() => goTo(index)}>{icon}</button>)}
          </nav>
        )}
      </div>
    </>,
    document.body,
  );
}
