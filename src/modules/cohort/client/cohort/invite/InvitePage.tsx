import { getAvatar } from '@/src/client/mock/avatars';
import type { InvitePreview } from '@/src/modules/cohort/shared/invite';
import { JoinCohortButton } from '../components/JoinCohortButton';
import styles from './InvitePage.module.css';

const count = (value: number, word: string) => `${value.toLocaleString('en')} ${word}${value === 1 ? '' : 's'}`;
const lengthOf = (minutes: number) => (minutes < 1 ? null : minutes < 90 ? `${minutes} minutes in all` : `${Math.round(minutes / 60)} hours in all`);

/** What somebody with an invite link sees before saying yes: whose it is, what it leads to, and the whole path. */
export function InvitePage({ code, preview, isLoggedIn, isGuest }: { code: string; preview: InvitePreview; isLoggedIn: boolean; isGuest: boolean }) {
  const { creator, seasons, learners, outcomes } = preview;
  const lessons = seasons.reduce((sum, season) => sum + season.lessons.length, 0);
  const about = preview.subtitle || preview.description;
  const join = <JoinCohortButton cohortId={preview.id} inviteCode={code} isLoggedIn={isLoggedIn} isGuest={isGuest} className={styles.join} label={isLoggedIn ? 'Take my seat' : 'Sign in and take my seat'} />;
  return (
    <main className={styles.page}>
      <section className={styles.ticket}>
        {/* eslint-disable-next-line @next/next/no-img-element -- covers live on whatever host the source had */}
        {preview.cover && <img className={styles.cover} src={preview.cover.replace('/hqdefault.jpg', '/mqdefault.jpg')} alt="" />}
        <div className={styles.words}>
          <p className={styles.from}>
            {/* eslint-disable-next-line @next/next/no-img-element -- photo hosts are whatever people signed in with */}
            <img src={creator.image || getAvatar(preview.id)} alt="" referrerPolicy="no-referrer" />
            <span><b>{creator.name}</b> saved you a seat</span>
          </p>
          <h1>{preview.title}</h1>
          {about && <p className={styles.about}>{about}</p>}
          <p className={styles.facts}>{[count(lessons, 'lesson'), lengthOf(preview.minutes), learners > 1 ? `${count(learners, 'person').replace('persons', 'people')} inside` : null].filter(Boolean).join(', ')}</p>
          {join}
        </div>
      </section>
      {outcomes.length > 0 && (
        <section className={styles.part}>
          <h2>What you’ll walk away with</h2>
          <ul className={styles.outcomes}>{outcomes.slice(0, 6).map((outcome) => <li key={outcome}>{outcome}</li>)}</ul>
        </section>
      )}
      {lessons > 0 && (
        <section className={styles.part}>
          <h2>The whole way there</h2>
          {seasons.filter((season) => season.lessons.length > 0).map((season, index) => (
            <details key={`${index}-${season.title}`} open={index === 0} className={styles.season}>
              <summary><b>{season.title}</b><small>{count(season.lessons.length, 'lesson')}</small></summary>
              <ol>{season.lessons.map((lesson) => <li key={lesson.id}>{lesson.title}</li>)}</ol>
            </details>
          ))}
        </section>
      )}
    </main>
  );
}
