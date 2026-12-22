'use client';

import { useEffect, useRef, useState } from 'react';
import Image from 'next/image';
import Link, { useLinkStatus } from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useQueryClient } from '@tanstack/react-query';
import clsx from 'clsx';
import { ArrowLeft, Bookmark, ChevronLeft, ChevronRight, Share, Share2 } from 'lucide-react';

import { useToast } from '@/src/client/hooks/useToast';
import { JoinCohortButton } from '@/src/modules/cohort/client/cohort/components/JoinCohortButton';
import { useCohortProgress, type CohortProgress } from '@/src/modules/cohort/client/cohort/hooks/useCohortProgress';
import type { Cohort, NavigationItem } from '@/src/modules/cohort/client/cohort/models';

import { CohortMobileContext } from './cohortMobileContext';
import { plural, titleCase } from './format';
import styles from './CohortMobile.module.css';

const LONG_TITLE = 48;

interface CohortMobileProps {
  cohort: Cohort;
  navigationItems: NavigationItem[];
  isEnrolled: boolean;
  isLoggedIn: boolean;
  isViewerLoading: boolean;
  children: React.ReactNode;
}

export function CohortMobile({
  cohort,
  navigationItems,
  isEnrolled,
  isLoggedIn,
  isViewerLoading,
  children,
}: CohortMobileProps) {
  const pathname = usePathname();
  const queryClient = useQueryClient();
  const { progress, isLoading: isProgressLoading } = useCohortProgress(cohort, isEnrolled);
  const isOverview = pathname.endsWith('/overview');

  return (
    <CohortMobileContext.Provider value={{ isEnrolled, progress }}>
      <main className={styles.cohort}>
        <CohortHeader cohort={cohort} isLoggedIn={isLoggedIn} isOverview={isOverview}>
          {isEnrolled && (isProgressLoading || progress?.percent !== undefined) ? (
            <JourneyProgress cohort={cohort} progress={progress} />
          ) : (
            <p className={styles.facts}>
              {[
                titleCase(cohort.difficulty),
                plural(cohort.questline.seasons.length, 'season'),
                plural(cohort.progress.totalQuests, 'lesson'),
              ].join(' · ')}
            </p>
          )}
        </CohortHeader>

        <CohortTabs items={navigationItems} pathname={pathname} />

        <div className={styles.content}>{children}</div>

        <div className={styles.action}>
          {isViewerLoading || isProgressLoading ? (
            <span className={clsx(styles.primary, styles.primaryLoading)} role="status" aria-label="Loading" />
          ) : isEnrolled ? (
            <ContinueLink cohort={cohort} progress={progress} />
          ) : (
            <JoinCohortButton
              cohortId={cohort.id}
              isLoggedIn={isLoggedIn}
              className={styles.primary}
              onJoined={() => void queryClient.invalidateQueries({ queryKey: ['cohort-viewer', cohort.id] })}
            />
          )}
        </div>
      </main>
    </CohortMobileContext.Provider>
  );
}

function CohortHeader({
  cohort,
  isLoggedIn,
  isOverview,
  children,
}: {
  cohort: Cohort;
  isLoggedIn: boolean;
  isOverview: boolean;
  children: React.ReactNode;
}) {
  const router = useRouter();
  const toast = useToast();
  const learners = cohort.stats.explorerCount;

  const goBack = () => {
    if (window.history.length > 1) router.back();
    else router.push(isLoggedIn ? '/home' : '/');
  };

  const share = async () => {
    const url = `${window.location.origin}/cohort/${cohort.id}/overview`;
    try {
      if (navigator.share) await navigator.share({ title: cohort.title, url });
      else {
        await navigator.clipboard.writeText(url);
        toast.success('Link copied');
      }
    } catch (error) {
      if ((error as Error).name !== 'AbortError') toast.error('Could not share this cohort. Try again.');
    }
  };

  const BackIcon = isOverview ? ArrowLeft : ChevronLeft;
  const ShareIcon = isOverview ? Share2 : Share;

  return (
    <header className={clsx(styles.header, isOverview && styles.hero)}>
      <div className={styles.bar}>
        <button type="button" className={styles.iconButton} aria-label="Back" onClick={goBack}>
          <BackIcon size={isOverview ? 20 : 26} strokeWidth={1.75} aria-hidden="true" />
        </button>
        <p className={styles.brand}>
          Undone
          {isOverview && <span>Cohort</span>}
        </p>
        <div className={styles.barActions}>
          {isOverview && <BookmarkButton cohortId={cohort.id} />}
          <button type="button" className={styles.iconButton} aria-label="Share cohort" onClick={share}>
            <ShareIcon size={isOverview ? 20 : 24} strokeWidth={1.75} aria-hidden="true" />
          </button>
        </div>
      </div>

      {isOverview && (
        <div className={styles.cover}>
          <CoverImage src={cohort.coverImage} />
        </div>
      )}

      <h1 className={clsx(styles.title, cohort.title.length > LONG_TITLE && styles.longTitle)}>{cohort.title}</h1>

      {isOverview && (
        <>
          <p className={styles.byline}>
            by {cohort.creator.name}
            {learners > 0 && ` · ${plural(learners, 'learner')}`}
          </p>
          {children}
        </>
      )}
    </header>
  );
}

const FALLBACK_COVER = '/images/home/galaxy.webp';
const MIN_COVER_WIDTH = 320;

/** Missing covers, and thumbnails too small to fill the header, give way to the house engraving. */
function CoverImage({ src }: { src: string }) {
  const [failedSrc, setFailedSrc] = useState<string>();
  const isFallback = failedSrc === src;
  const reject = () => setFailedSrc(src);

  return (
    <Image
      className={clsx(isFallback && styles.engraving)}
      src={isFallback ? FALLBACK_COVER : src.replace('/hqdefault.jpg', '/mqdefault.jpg')}
      alt=""
      fill
      sizes="100vw"
      priority
      unoptimized
      onError={reject}
      onLoad={({ currentTarget }) => currentTarget.naturalWidth < MIN_COVER_WIDTH && reject()}
    />
  );
}

/** Saved on this device, the same way the player keeps lesson bookmarks. */
function BookmarkButton({ cohortId }: { cohortId: string }) {
  const key = `sidequest_bookmark_cohort_${cohortId}`;
  const toast = useToast();
  const [saved, setSaved] = useState(() => {
    try {
      return localStorage.getItem(key) === 'true';
    } catch {
      return false;
    }
  });

  const toggle = () => {
    try {
      localStorage.setItem(key, String(!saved));
      setSaved(!saved);
      toast.info(saved ? 'Bookmark removed' : 'Bookmarked on this device', 2000);
    } catch {
      toast.error('This browser does not allow saving bookmarks.');
    }
  };

  return (
    <button type="button" className={styles.iconButton} aria-label="Bookmark cohort" aria-pressed={saved} onClick={toggle}>
      <Bookmark size={20} strokeWidth={1.75} fill={saved ? 'currentColor' : 'none'} aria-hidden="true" />
    </button>
  );
}

function JourneyProgress({ cohort, progress }: { cohort: Cohort; progress?: CohortProgress }) {
  const { seasons } = cohort.questline;
  const seasonNumber = progress?.next ? seasons.indexOf(progress.next.season) + 1 : seasons.length;
  const percent = progress?.percent;

  return (
    <div className={styles.progress} aria-busy={percent === undefined}>
      <p>
        <span>{progress ? `Season ${seasonNumber} of ${seasons.length}` : plural(seasons.length, 'season')}</span>
        {percent !== undefined && <span>{percent}%</span>}
      </p>
      <div
        className={styles.track}
        role="progressbar"
        aria-label="Cohort progress"
        aria-valuenow={percent}
        aria-valuemin={0}
        aria-valuemax={100}
      >
        <span style={{ width: `${percent ?? 0}%` }} />
      </div>
    </div>
  );
}

function CohortTabs({ items, pathname }: { items: NavigationItem[]; pathname: string }) {
  const navRef = useRef<HTMLElement>(null);

  useEffect(() => {
    const nav = navRef.current;
    const tab = nav?.querySelector<HTMLElement>('[aria-current="page"]');
    if (!nav || !tab) return;
    nav.scrollTo?.({ left: tab.offsetLeft - (nav.clientWidth - tab.offsetWidth) / 2, behavior: 'smooth' });
  }, [pathname]);

  return (
    <nav ref={navRef} className={styles.tabs} aria-label="Cohort navigation">
      {items.map((item) => (
        // Replacing keeps the back button leaving the cohort instead of replaying tabs.
        <Link
          key={item.id}
          href={item.href}
          replace
          className={styles.tab}
          aria-current={pathname === item.href ? 'page' : undefined}
        >
          <TabLabel>{item.label}</TabLabel>
        </Link>
      ))}
    </nav>
  );
}

function TabLabel({ children }: { children: React.ReactNode }) {
  const { pending } = useLinkStatus();
  return <span className={clsx(pending && styles.tabPending)}>{children}</span>;
}

function ContinueLink({ cohort, progress }: { cohort: Cohort; progress?: CohortProgress }) {
  if (cohort.progress.totalQuests === 0) return null;

  const { next } = progress ?? {};
  const isFinished = progress?.percent === 100;
  const href = next
    ? `/play?cohort=${cohort.id}&lessonId=${next.lesson.id}&chunk=${next.chunkId}`
    : `/play?cohort=${cohort.id}`;

  return (
    <Link
      href={isFinished ? '/explore' : href}
      className={styles.primary}
      aria-label={next && `Continue with lesson ${next.lesson.order}, ${next.lesson.title}`}
    >
      {isFinished ? 'Find your next cohort' : next ? `Continue · Lesson ${next.lesson.order}` : 'Continue'}
      <ChevronRight size={22} strokeWidth={1.75} aria-hidden="true" />
    </Link>
  );
}
