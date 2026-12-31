'use client';

import { reportSiteFailure } from '@/src/client/feedback/site-failures';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useSession } from 'next-auth/react';
import { Moon, Search, Sun, X } from 'lucide-react';
import { useTheme } from '@/src/client/hooks/useTheme';
import type { StudyRoomCardDTO, DiscoveryTab } from '@/src/modules/studyroom/shared/studyroom/contracts';
import { Rounds } from './components/Rounds';
import { RoomCard } from './components/RoomCard';
import { CreateRoomModal } from './components/CreateRoomModal';
import { LANGUAGES } from './data/languages';
import { useNow } from './hooks/useNow';
import { useOpenRooms } from '@/src/modules/studyroom/shared/studyroom/useOpenRooms';
import { startOwnRoom } from './utils/createRoom';
import type { RhythmFilter } from './utils/lobbyFilter';
import { useSideSwipe } from '@/src/client/feel/useSideSwipe';
import { play } from '@undone/notes-board/feel';
import ui from './components/ui.module.css';
import styles from './StudyRoomScreen.module.css';

export interface StudyRoomScreenProps {
  initialRooms?: StudyRoomCardDTO[];
}

const TABS: readonly { id: DiscoveryTab; label: string; empty: string }[] = [
  { id: 'discover', label: 'People’s rooms', empty: 'Nobody has a room open right now.' },
  { id: 'my-rooms', label: 'My rooms', empty: 'Rooms you start or help run will be here.' },
  { id: 'cohorts', label: 'My cohorts', empty: 'None of your cohorts has an open room.' },
  { id: 'recent', label: 'Recent', empty: 'Rooms you visit will be here, so you can find your way back.' },
];

export function StudyRoomScreen({ initialRooms }: StudyRoomScreenProps) {
  const router = useRouter();
  const { data: session } = useSession();
  const { isDark, toggleTheme, mounted } = useTheme();
  const now = useNow(5000);
  const openRooms = useOpenRooms();
  const [activeTab, setActiveTab] = useState<DiscoveryTab>('discover');
  const [rhythmFilter, setRhythmFilter] = useState<RhythmFilter>('all');
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [debouncedQuery, setDebouncedQuery] = useState('');
  const [language, setLanguage] = useState('');
  const [availableOnly, setAvailableOnly] = useState(false);

  const [rooms, setRooms] = useState<StudyRoomCardDTO[]>(initialRooms ?? []);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(!initialRooms);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const [isCreateModalOpen, setIsCreateModalOpen] = useState(false);
  const [isStarting, setIsStarting] = useState(false);
  const [startError, setStartError] = useState<string | null>(null);
  const [refreshTrigger, setRefreshTrigger] = useState(0);

  const query = debouncedQuery.trim();
  const isFiltered = Boolean(query || language || availableOnly);

  // The create sheet needs the whole phone screen, so the bottom tab bar steps aside.
  useEffect(() => {
    if (!isCreateModalOpen) return;
    document.body.dataset.mobileNav = 'hidden';
    return () => {
      delete document.body.dataset.mobileNav;
    };
  }, [isCreateModalOpen]);

  useEffect(() => {
    const handler = setTimeout(() => setDebouncedQuery(searchQuery), 300);
    return () => clearTimeout(handler);
  }, [searchQuery]);

  // Coming back to the tab is the moment a stale head count would mislead.
  useEffect(() => {
    const refresh = () => {
      if (!document.hidden) setRefreshTrigger((prev) => prev + 1);
    };
    document.addEventListener('visibilitychange', refresh);
    return () => document.removeEventListener('visibilitychange', refresh);
  }, []);

  const fetchRooms = useCallback(
    async (cursor?: string) => {
      const params = new URLSearchParams({ tab: activeTab, format: 'v2' });
      if (query) params.set('query', query);
      if (language) params.set('language', language);
      if (availableOnly) params.set('availableOnly', 'true');
      if (cursor) params.set('cursor', cursor);

      const res = await fetch(`/api/studyroom?${params.toString()}`);
      if (!res.ok) throw new Error(`Failed to load study rooms (${res.status})`);
      const data = await res.json();
      return {
        rooms: (Array.isArray(data) ? data : data.rooms || []) as StudyRoomCardDTO[],
        nextCursor: (data.nextCursor || null) as string | null,
      };
    },
    [activeTab, query, language, availableOnly]
  );

  useEffect(() => {
    let ignore = false;

    Promise.resolve().then(async () => {
      if (ignore) return;
      setIsLoading(true);
      setErrorMessage(null);
      try {
        const page = await fetchRooms();
        if (ignore) return;
        setRooms(page.rooms);
        setNextCursor(page.nextCursor);
      } catch (err: unknown) {
        if (!ignore) setErrorMessage(err instanceof Error ? err.message : 'Unable to fetch study rooms.');
      } finally {
        if (!ignore) setIsLoading(false);
      }
    });

    return () => {
      ignore = true;
    };
  }, [fetchRooms, refreshTrigger]);

  const handleLoadMore = async () => {
    if (!nextCursor || isLoading) return;
    setIsLoading(true);
    try {
      const page = await fetchRooms(nextCursor);
      setRooms((prev) => [...prev, ...page.rooms]);
      setNextCursor(page.nextCursor);
    } catch {
      reportSiteFailure('room');
    } finally {
      setIsLoading(false);
    }
  };

  const handleStart = async () => {
    setStartError(null);
    setIsStarting(true);
    try {
      router.push(`/studyroom/${await startOwnRoom(session?.user?.name)}`);
    } catch (err: unknown) {
      setStartError(err instanceof Error ? err.message : 'Could not open your room.');
      setIsStarting(false);
    }
  };

  const selectTab = (tab: DiscoveryTab) => {
    if (tab === activeTab) return;
    setRooms([]);
    setNextCursor(null);
    setIsLoading(true);
    setActiveTab(tab);
  };

  // On a phone the windows are pushed aside for the next kind of rooms.
  const windows = useRef<HTMLDivElement>(null);
  const at = TABS.findIndex(({ id }) => id === activeTab);
  const goTo = (by: number) => {
    selectTab(TABS[at + by].id);
    play(windows.current, [{ translate: `${by * 70}px 0`, opacity: 0 }, { translate: '0 0', opacity: 1 }], 300);
  };
  const swipe = useSideSwipe({ left: TABS[at + 1] && { run: () => goTo(1) }, right: TABS[at - 1] && { run: () => goTo(-1) } });
  const tabs = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const [row, tab] = [tabs.current, tabs.current?.children[at] as HTMLElement | undefined];
    row?.scrollTo?.({ left: tab!.offsetLeft - (row.clientWidth - tab!.offsetWidth) / 2, behavior: 'smooth' });
  }, [at]);

  const searchInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      const inInput = target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT' || target.isContentEditable);
      if (event.key === '/' && !inInput && !event.metaKey && !event.ctrlKey && !event.altKey) {
        event.preventDefault();
        setSearchOpen(true);
        requestAnimationFrame(() => searchInputRef.current?.focus());
      } else if (event.key === 'Escape' && searchOpen && !isCreateModalOpen) {
        setSearchOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [searchOpen, isCreateModalOpen]);

  const clearFilters = () => {
    setSearchQuery('');
    setDebouncedQuery('');
    setLanguage('');
    setAvailableOnly(false);
  };

  const toggleSearch = () => {
    if (searchOpen) {
      clearFilters();
    }
    setSearchOpen(!searchOpen);
  };

  const onTabKeyDown = (event: React.KeyboardEvent, index: number) => {
    let next = index;
    if (event.key === 'ArrowRight') next = (index + 1) % TABS.length;
    else if (event.key === 'ArrowLeft') next = (index - 1 + TABS.length) % TABS.length;
    else if (event.key === 'Home') next = 0;
    else if (event.key === 'End') next = TABS.length - 1;
    else return;
    event.preventDefault();
    selectTab(TABS[next].id);
    (tabs.current?.children[next] as HTMLElement | undefined)?.focus();
  };

  // Rooms with people in them first; the server's order within each group.
  const listed = useMemo(() => [...rooms].sort((a, b) => Number(b.onlineCount > 0) - Number(a.onlineCount > 0)), [rooms]);
  const totalInOpenRooms = useMemo(() => openRooms.reduce((sum, room) => sum + room.here, 0), [openRooms]);

  return (
    <div className={styles.container}>
      <header className={styles.header}>
        <h1 className={styles.title}>
          Walk in any time
        </h1>
        <div className={styles.headerActions}>
          <button
            type="button"
            className={styles.themeToggle}
            onClick={toggleTheme}
            aria-label={mounted && isDark ? 'Switch to light mode' : 'Switch to dark mode'}
            title={mounted && isDark ? 'Light mode' : 'Dark mode'}
          >
            {mounted && isDark ? (
              <Sun size={18} strokeWidth={1.9} aria-hidden="true" />
            ) : (
              <Moon size={18} strokeWidth={1.9} aria-hidden="true" />
            )}
          </button>
          {!isCreateModalOpen && (
            <button type="button" className={styles.start} onClick={() => void handleStart()} disabled={isStarting}>
              {isStarting ? 'Opening your room' : 'Start your own room'}
            </button>
          )}
        </div>
        {startError && (
          <p className={styles.startError} role="alert">
            {startError}{' '}
            {/guest|account/i.test(startError) && <Link href="/auth">Create a free account</Link>}
          </p>
        )}
      </header>

      <div className={styles.rhythmBar} role="group" aria-label="Filter always-open rooms">
        {(
          [
            { id: 'all', label: 'All' },
            { id: 'short', label: '25 min' },
            { id: 'long', label: '40–50 min' },
            { id: 'active', label: totalInOpenRooms > 0 ? `People here (${totalInOpenRooms})` : 'People here' },
          ] as const
        ).map(({ id, label }) => (
          <button
            key={id}
            type="button"
            className={styles.rhythmPill}
            aria-pressed={rhythmFilter === id}
            onClick={() => setRhythmFilter(id)}
          >
            {label}
          </button>
        ))}
      </div>

      <Rounds rooms={openRooms} now={now} filter={rhythmFilter} onResetFilter={() => setRhythmFilter('all')} />

      <section className={styles.others} aria-labelledby="other-rooms">
      <h2 id="other-rooms">Rooms people opened</h2>

      <div className={styles.browse}>
        <div ref={tabs} className={styles.tabs} role="tablist" aria-label="Study room categories">
          {TABS.map(({ id, label }, index) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={activeTab === id}
              tabIndex={activeTab === id ? 0 : -1}
              onClick={() => selectTab(id)}
              onKeyDown={(e) => onTabKeyDown(e, index)}
            >
              {label}
            </button>
          ))}
        </div>
        <button
          type="button"
          className={styles.searchToggle}
          data-active={isFiltered || undefined}
          onClick={toggleSearch}
          aria-expanded={searchOpen}
          aria-label={searchOpen ? 'Close search' : 'Search and filter rooms'}
          title="Search rooms (/)"
        >
          {searchOpen ? (
            <X size={20} strokeWidth={1.75} aria-hidden="true" />
          ) : (
            <Search size={20} strokeWidth={1.75} aria-hidden="true" />
          )}
        </button>
      </div>

      {searchOpen && (
        <div className={styles.filters} role="search">
          <input
            ref={searchInputRef}
            type="search"
            className={ui.input}
            placeholder="Search rooms"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            aria-label="Search study rooms"
            autoFocus
          />
          <select
            value={language}
            onChange={(e) => setLanguage(e.target.value)}
            className={ui.input}
            aria-label="Filter by language"
          >
            <option value="">Any language</option>
            {LANGUAGES.map(({ id, label }) => (
              <option key={id} value={id}>
                {label}
              </option>
            ))}
          </select>
          <label className={styles.seats}>
            <span>Free seats only</span>
            <input
              type="checkbox"
              checked={availableOnly}
              onChange={(e) => setAvailableOnly(e.target.checked)}
              className={ui.switch}
            />
          </label>
        </div>
      )}

      <div className={styles.windows} {...swipe}>
        {TABS[at - 1] && <span className={styles.swipeHintRight} aria-hidden="true">← {TABS[at - 1].label}</span>}
        {TABS[at + 1] && <span className={styles.swipeHintLeft} aria-hidden="true">{TABS[at + 1].label} →</span>}
        <div ref={windows} data-slide>
      {isLoading && rooms.length === 0 ? (
        <div aria-busy="true">
          <span className="sr-only">Looking for open rooms</span>
          <div className={styles.skeletonGrid} aria-hidden="true">
            <div className={styles.skeletonCard} />
            <div className={styles.skeletonCard} />
            <div className={styles.skeletonCard} />
          </div>
        </div>
      ) : errorMessage && rooms.length === 0 ? (
        <div className={styles.message} role="alert">
          <p>{errorMessage}</p>
          <button type="button" className={ui.secondary} onClick={() => setRefreshTrigger((prev) => prev + 1)}>
            Try again
          </button>
        </div>
      ) : listed.length === 0 ? (
        <div className={styles.message}>
          <p>
            {isFiltered
              ? 'No rooms match. Try another word or fewer filters.'
              : TABS.find((tab) => tab.id === activeTab)?.empty}
          </p>
          {isFiltered && (
            <button type="button" className={ui.secondary} onClick={clearFilters}>
              Clear filters
            </button>
          )}
        </div>
      ) : (
        <>
          <div className={styles.grid}>
            {listed.map((room) => (
              <RoomCard key={room.id || room.slug} room={room} />
            ))}
          </div>
          {nextCursor && (
            <button type="button" className={`${ui.secondary} ${styles.more}`} onClick={() => void handleLoadMore()} disabled={isLoading}>
              {isLoading ? 'Loading' : 'Show more rooms'}
            </button>
          )}
        </>
      )}

      {activeTab === 'cohorts' && (
        <button type="button" className={`${ui.secondary} ${styles.more}`} onClick={() => setIsCreateModalOpen(true)} data-testid="create-room-btn">
          Open a room for a cohort
        </button>
      )}
      </div></div>

      </section>

      {isCreateModalOpen && (
        <CreateRoomModal
          onClose={() => setIsCreateModalOpen(false)}
          onRoomCreated={() => setRefreshTrigger((prev) => prev + 1)}
        />
      )}
    </div>
  );
}

export default StudyRoomScreen;
