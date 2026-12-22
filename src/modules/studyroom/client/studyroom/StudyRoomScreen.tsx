'use client';

import { reportSiteFailure } from '@/src/client/feedback/site-failures';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Armchair, Plus, Search, X } from 'lucide-react';
import type { StudyRoomCardDTO, DiscoveryTab } from '@/src/modules/studyroom/shared/studyroom/contracts';
import { RoomCard, isRoomFull } from './components/RoomCard';
import { CreateRoomModal } from './components/CreateRoomModal';
import { LANGUAGES } from './data/languages';
import { openSoloRoom } from './utils/openSoloRoom';
import ui from './components/ui.module.css';
import card from './components/RoomCard.module.css';
import styles from './StudyRoomScreen.module.css';

export interface StudyRoomScreenProps {
  initialRooms?: StudyRoomCardDTO[];
}

const TABS: readonly { id: DiscoveryTab; label: string; empty: string }[] = [
  { id: 'discover', label: 'Discover', empty: 'No open rooms yet. The next one could be yours.' },
  { id: 'cohorts', label: 'My cohorts', empty: 'None of your cohorts has an open room.' },
  { id: 'my-rooms', label: 'My rooms', empty: 'Rooms you create or help run will be here.' },
  { id: 'recent', label: 'Recent', empty: 'Rooms you visit will be here, so you can find your way back.' },
];

/** The busiest room anyone can still walk into. */
function pickFeatured(rooms: StudyRoomCardDTO[]): StudyRoomCardDTO | null {
  return rooms
    .filter((room) => room.status === 'OPEN' && room.onlineCount > 0 && !isRoomFull(room))
    .reduce<StudyRoomCardDTO | null>((best, room) => (best && best.onlineCount >= room.onlineCount ? best : room), null);
}

export function StudyRoomScreen({ initialRooms }: StudyRoomScreenProps) {
  const router = useRouter();
  const [activeTab, setActiveTab] = useState<DiscoveryTab>('discover');
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [debouncedQuery, setDebouncedQuery] = useState('');
  const [language, setLanguage] = useState('');
  const [availableOnly, setAvailableOnly] = useState(false);

  const [rooms, setRooms] = useState<StudyRoomCardDTO[]>(initialRooms ?? []);
  /** The unfiltered directory. The headline room comes from here, so it stays put while someone browses. */
  const [directory, setDirectory] = useState<StudyRoomCardDTO[] | null>(initialRooms ?? null);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(!initialRooms);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const [isCreateModalOpen, setIsCreateModalOpen] = useState(false);
  const [isOpeningSolo, setIsOpeningSolo] = useState(false);
  const [soloError, setSoloError] = useState<string | null>(null);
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
        if (activeTab === 'discover' && !isFiltered) setDirectory(page.rooms);
      } catch (err: unknown) {
        if (!ignore) setErrorMessage(err instanceof Error ? err.message : 'Unable to fetch study rooms.');
      } finally {
        if (!ignore) setIsLoading(false);
      }
    });

    return () => {
      ignore = true;
    };
  }, [fetchRooms, activeTab, isFiltered, refreshTrigger]);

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

  const handleFocusAlone = async () => {
    setSoloError(null);
    setIsOpeningSolo(true);
    try {
      router.push(`/studyroom/${await openSoloRoom()}`);
    } catch (err: unknown) {
      setSoloError(err instanceof Error ? err.message : 'Could not open your room.');
      setIsOpeningSolo(false);
    }
  };

  const selectTab = (tab: DiscoveryTab) => {
    if (tab === activeTab) return;
    setRooms([]);
    setNextCursor(null);
    setIsLoading(true);
    setActiveTab(tab);
  };

  const toggleSearch = () => {
    if (searchOpen) {
      setSearchQuery('');
      setLanguage('');
      setAvailableOnly(false);
    }
    setSearchOpen(!searchOpen);
  };

  const featured = useMemo(() => pickFeatured(directory ?? []), [directory]);
  const hidesFeatured = activeTab === 'discover' && !isFiltered;
  // Rooms with people in them first; the server's order within each group.
  const listed = useMemo(
    () =>
      rooms
        .filter((room) => !hidesFeatured || room.id !== featured?.id)
        .sort((a, b) => Number(b.onlineCount > 0) - Number(a.onlineCount > 0)),
    [rooms, hidesFeatured, featured]
  );

  const createButton = (
    <button
      type="button"
      className={featured ? styles.tile : ui.secondary}
      onClick={() => setIsCreateModalOpen(true)}
      data-testid="create-room-btn"
    >
      <Plus size={20} strokeWidth={1.75} aria-hidden="true" />
      <span>Create a room</span>
    </button>
  );

  return (
    <div className={styles.container}>
      <header className={styles.header}>
        <span className={styles.wordmark} aria-hidden="true">
          Undone
        </span>
        <h1 className={styles.title}>Study Rooms</h1>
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
      </header>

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

      {!isFiltered && directory && (
        <section className={styles.lead} aria-label="Start here">
          {featured ? (
            <>
              <RoomCard room={featured} featured />
              <div className={styles.tiles}>
                <button type="button" className={styles.tile} onClick={() => void handleFocusAlone()} disabled={isOpeningSolo}>
                  <Armchair size={20} strokeWidth={1.75} aria-hidden="true" />
                  <span>{isOpeningSolo ? 'Opening your room' : 'Focus alone'}</span>
                </button>
                {createButton}
              </div>
            </>
          ) : (
            <div className={`${card.card} ${card.featured}`}>
              <div className={card.art}>
                <Image src="/images/studyrooms/scenes/library.webp" alt="" fill priority sizes="(max-width: 768px) 100vw, 1120px" />
              </div>
              <div className={card.text}>
                <h2 className={card.title}>The desk is yours.</h2>
                <p className={card.description}>
                  Nobody is in right now. Start on your own, or open a room and bring someone along.
                </p>
              </div>
              <div className={styles.soloActions}>
                <button type="button" className={ui.primary} onClick={() => void handleFocusAlone()} disabled={isOpeningSolo}>
                  {isOpeningSolo ? 'Opening your room' : 'Start focusing'}
                </button>
                {createButton}
              </div>
            </div>
          )}
          {soloError && (
            <p className={ui.error} role="alert">
              {soloError}{' '}
              {/guest/i.test(soloError) && (
                <Link href="/auth" className={styles.inlineLink}>
                  Create a free account
                </Link>
              )}
            </p>
          )}
        </section>
      )}

      <div className={styles.tabs} role="tablist" aria-label="Study room categories">
        {TABS.map(({ id, label }) => (
          <button key={id} type="button" role="tab" aria-selected={activeTab === id} onClick={() => selectTab(id)}>
            {label}
          </button>
        ))}
      </div>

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
            : featured && hidesFeatured
            ? 'That is the only open room right now.'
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
