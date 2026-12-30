/* eslint-disable @next/next/no-img-element */
import Link from 'next/link';
import styles from './AuthStory.module.css';
import { StoryScene } from './StoryScene';

const STEPS = [
  'Start with any YouTube playlist or course.',
  'It gets cut into a feed of 60–240 second moments.',
  'You finish with other people.',
];

/** What Undone does, in one picture: a long playlist becomes short moments you finish together. */
export function AuthStory() {
  return (
    <div className={styles.story}>
      <Link href="/" className={styles.brand}>Undone</Link>
      <p className={styles.motto} aria-hidden="true">Small moments.<br /><em>Big progress.</em></p>
      <h2 className={styles.headline}>
        <em>Finish</em> what you start.
      </h2>
      <p className={styles.sub}>Any playlist becomes 2-minute moments you actually complete.</p>
      <div className={styles.scene}>
        <StoryScene />
      </div>
      {/* Narrow windows keep the illustrated collage; phones get the etched one. */}
      <picture>
        <source media="(max-width: 768px)" srcSet="/images/mobile/auth-collage.webp" />
        <img data-essential className={styles.art} src="/images/auth/story-mobile.webp" alt="" />
      </picture>
      <p className={styles.srOnly}>Bring any playlist, book or notes. Undone turns it into a feed of 60–240 second moments you finish together with friends.</p>
      <ol className={styles.steps}>
        {STEPS.map((step, i) => (
          <li key={step}><span className={styles.num}>{i + 1}</span>{step}</li>
        ))}
      </ol>
    </div>
  );
}
