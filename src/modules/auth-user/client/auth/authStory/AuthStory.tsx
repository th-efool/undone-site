/* eslint-disable @next/next/no-img-element */
import styles from './AuthStory.module.css';

const STEPS = [
  'Start with any YouTube playlist or course.',
  'It gets cut into a feed of 60–240 second moments.',
  'You finish with other people.',
];

/** What Undone does, in one picture: a long playlist becomes short moments you finish together. */
export function AuthStory() {
  return (
    <div className={styles.story}>
      <span className={styles.brand}>Undone</span>
      <p className={styles.motto} aria-hidden="true">Small moments.<br />Big progress.</p>
      <h2 className={styles.headline}>
        <em>Finish</em> what you start.
      </h2>
      <p className={styles.sub}>Any playlist becomes 2-minute moments you actually complete.</p>
      <picture className={styles.art}>
        <source media="(max-width: 1100px)" srcSet="/images/auth/story-mobile.webp" />
        <img src="/images/auth/story-desktop.webp" alt="An 8 hour playlist becomes a feed of 2-minute moments, finished together with friends on a 12 day streak." />
      </picture>
      <ol className={styles.steps}>
        {STEPS.map((step, i) => (
          <li key={step}><span className={styles.num}>{i + 1}</span>{step}</li>
        ))}
      </ol>
    </div>
  );
}
