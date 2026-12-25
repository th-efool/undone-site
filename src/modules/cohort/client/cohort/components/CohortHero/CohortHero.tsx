import Image from 'next/image';
import { Play, Share2, MessageCircle, Star, Users, Bookmark } from 'lucide-react';

import { isNativeApp } from '@/src/client/utils/isNative';
import { cohortChatPath } from '@/src/modules/messaging/shared/chat';
import type { Cohort } from '../../models';

import { InviteButton } from '../InviteButton';
import { JoinCohortButton } from '../JoinCohortButton';

import styles from './CohortHero.module.css';

interface CohortHeroProps {
  cohort: Cohort;
  isEnrolled?: boolean;
  isLoggedIn?: boolean;
}

export function CohortHero({ cohort, isEnrolled = true, isLoggedIn = true }: CohortHeroProps) {
  const isApp = isNativeApp();
  const currentQuest =
    cohort.questline.seasons
      .flatMap((season) => season.lessons)
      .find((lesson) => lesson.status === 'inStream') ?? cohort.questline.seasons[0]?.lessons[0];
  
  const coverImage = (cohort.coverImage && cohort.coverImage !== '/mock/thumbnails/docker.avif')
    ? cohort.coverImage
    : 'https://images.unsplash.com/photo-1517694712202-14dd9538aa97?q=80&w=1200&auto=format&fit=crop';

  return (
    <section
      className={styles.hero}
      style={{
        backgroundImage: `linear-gradient(90deg, rgb(8 20 16 / 94%) 0%, rgb(20 69 42 / 90%) 52%, rgb(62 158 89 / 82%) 100%), url(${coverImage})`,
      }}
    >
      <div className={styles.artCard}>
        <div className={styles.artTitle}>{cohort.title.split(' ').slice(0, 2).join(' ')}</div>
        <div className={styles.wave} />
        <Image
          src={coverImage}
          unoptimized
          alt=""
          width={210}
          height={150}
          className={styles.artImage}
          priority
          fetchPriority="high"
        />
      </div>

      <div className={styles.content}>
        <div className={styles.meta}>
          <span>{cohort.creator.name}</span>
          <span>{cohort.difficulty}</span>
          <span>{cohort.overview.journeySummary[0]?.value}</span>
        </div>

        <h1 className={styles.title}>{cohort.title}</h1>
        <p className={styles.description}>{cohort.description}</p>

        <div className={styles.tags}>
          {cohort.categories.map((category) => (
            <span key={category.id}>{category.label}</span>
          ))}
        </div>

        <div className={styles.leaderRow}>
          <Image
            src={cohort.creator.avatarUrl || '/mock/avatars/a.webp'}
            unoptimized
            alt=""
            width={42}
            height={42}
          />
          <div>
            <strong>Led by {cohort.creator.name}</strong>
            <span>{cohort.creator.role}</span>
          </div>
        </div>
      </div>

      <aside className={styles.progressPanel}>
        <div className={styles.statsRow}>
          <span>
            <Users size={16} /> {cohort.stats.explorerCount.toLocaleString()} {cohort.stats.explorerCount === 1 ? 'learner' : 'learners'}
          </span>
          <span>
            <Star size={16} />{' '}
            {cohort.stats.rating && cohort.stats.rating > 0
              ? cohort.stats.rating.toFixed(1)
              : 'New'}
          </span>
        </div>

        {isEnrolled ? (
          <>
            <strong className={styles.percent}>{cohort.progress.journeyProgress}%</strong>
            <p className={styles.current}>Continue: {currentQuest?.title ?? cohort.title}</p>

            <div>
              <div className={styles.goalLabel}>Daily goal</div>
              <strong className={styles.goal}>{cohort.progress.dailyGoal}</strong>
              <div className={styles.track}>
                <div
                  className={styles.bar}
                  style={{ width: `${cohort.progress.journeyProgress}%` }}
                />
              </div>
            </div>

            <a
              className={styles.resumeButton}
              href={`/play?cohort=${cohort.id}${currentQuest ? `&lesson=${currentQuest.id}` : ''}`}
            >
              <Play
                size={16}
                fill="currentColor"
              />
              Resume lesson
            </a>
          </>
        ) : (
          <div className={styles.joinContainer}>
            <div>
              <strong className={`${styles.goalLabel} ${styles.joinLabel}`}>Join this cohort</strong>
              <p className={styles.joinDescription}>
                Track your progress, join the community, and start learning.
              </p>
            </div>
            <JoinCohortButton cohortId={cohort.id} isLoggedIn={isLoggedIn} />
          </div>
        )}

        <div className={styles.actions}>
          <a href={cohortChatPath(cohort.id)}>
            <MessageCircle size={18} /> Discuss
          </a>
          <button
            type="button"
            aria-label="Bookmark cohort"
          >
            <Bookmark size={18} />
          </button>
          <InviteButton cohortId={cohort.id} title={cohort.title} isLoggedIn={isLoggedIn}>
            <Share2 size={18} />
          </InviteButton>
        </div>
      </aside>
    </section>
  );
}
