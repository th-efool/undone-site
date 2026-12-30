'use client';

import { reportSiteFailure } from '@/src/client/feedback/site-failures';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useSession } from 'next-auth/react';
import { Search, X } from 'lucide-react';
import type { StudyRoomCardDTO, DiscoveryTab } from '@/src/modules/studyroom/shared/studyroom/contracts';
import { OPEN_ROOMS } from '@/src/modules/studyroom/shared/studyroom/openRooms';
import { Island } from './components/Island';
import { RoomCard } from './components/RoomCard';
import { CreateRoomModal } from './components/CreateRoomModal';
import { LANGUAGES } from './data/languages';
import { useNow } from './hooks/useNow';
import { useOpenRooms } from '@/src/modules/studyroom/shared/studyroom/useOpenRooms';
import { startOwnRoom } from './utils/createRoom';
import { tug } from './utils/tug';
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
/** Torn paper over the night, drawn the same way on server and client. */
const TORN = (() => {
  let seed = 41;
  let y = 22;
  let d = 'M0 -8';
  for (let x = 0; x <= 1440; x += 9) {
    seed = (seed * 16807) % 2147483647;
    y = Math.max(8, Math.min(38, y + (seed / 2147483647 - 0.5) * 9));
    d += `L${x} ${y.toFixed(1)}`;
  }
  return `${d}L1440 -8Z`;
})();

export function StudyRoomScreen({ initialRooms }: StudyRoomScreenProps) {
  const router = useRouter();
  const { data: session } = useSession();
  const now = useNow(5000);
  const openRooms = useOpenRooms();
  const [activeTab, setActiveTab] = useState<DiscoveryTab>('discover');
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

  const toggleSearch = () => {
    if (searchOpen) {
      setSearchQuery('');
      setLanguage('');
      setAvailableOnly(false);
    }
    setSearchOpen(!searchOpen);
  };

  // Rooms with people in them first; the server's order within each group.
  const listed = useMemo(() => [...rooms].sort((a, b) => Number(b.onlineCount > 0) - Number(a.onlineCount > 0)), [rooms]);

  return (
    <div className={styles.container}>
      <header className={styles.header}>
        <h1 className={styles.title}>
          Find your{' '}
          <em>
            quiet corner.
            <svg viewBox="0 0 400 16" preserveAspectRatio="none" aria-hidden="true"><path d="M4 8C120 1 280 1 396 6M50 14C160 8 250 8 350 12" /></svg>
          </em>
        </h1>
        <button type="button" className={styles.start} onClick={() => void handleStart()} disabled={isStarting}>
          {isStarting ? 'Opening your room' : 'Start your own room'}
        </button>
        {startError && (
          <p className={styles.startError} role="alert">
            {startError}{' '}
            {/guest|account/i.test(startError) && <Link href="/auth">Create a free account</Link>}
          </p>
        )}
      </header>

      <section className={styles.open} aria-label="Always open">
        {[styles.cloud, `${styles.cloud} ${styles.small}`].map((name) => <span key={name} className={name} onPointerDown={(event) => tug(event, event.currentTarget)} aria-hidden="true" />)}
        {OPEN_ROOMS.map((room) => (
          <Island key={room.slug} room={room} people={openRooms.find(({ slug }) => slug === room.slug)} now={now} />
        ))}
      </section>

      <section className={styles.night} aria-labelledby="other-rooms">
      <svg className={styles.torn} viewBox="0 0 1440 46" preserveAspectRatio="none" aria-hidden="true"><path d={TORN} /></svg>
      <h2 id="other-rooms">Whose <em>light is on?</em></h2>

      <div className={styles.browse}>
        <div ref={tabs} className={styles.tabs} role="tablist" aria-label="Study room categories">
          {TABS.map(({ id, label }) => (
            <button key={id} type="button" role="tab" aria-selected={activeTab === id} onClick={() => selectTab(id)}>
              {label}
            </button>
          ))}
        </div>
        <button
          type="button"
          className={styles.searchToggle}
          onClick={toggleSearch}
          aria-expanded={searchOpen}
          aria-label={searchOpen ? 'Close search' : 'Search and filter rooms'}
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

      <div className={styles.windows} {...swipe}><div ref={windows} data-slide>
      {isLoading && rooms.length === 0 ? (
        <p className={styles.message} aria-busy="true">
          Looking for open rooms
        </p>
      ) : errorMessage && rooms.length === 0 ? (
        <div className={styles.message} role="alert">
          <p>{errorMessage}</p>
          <button type="button" className={ui.secondary} onClick={() => setRefreshTrigger((prev) => prev + 1)}>
            Try again
          </button>
        </div>
      ) : listed.length === 0 ? (
        <p className={styles.message}>
          {isFiltered
            ? 'No rooms match. Try another word or fewer filters.'
            : TABS.find((tab) => tab.id === activeTab)?.empty}
        </p>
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
