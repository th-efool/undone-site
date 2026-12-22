import Image from 'next/image';
import { HIGH_VALUE_TEMPLATES } from '@/src/client/components/global/LearningPromptBar/LearningPromptBar';
import styles from './StartIdeas.module.css';

const IDEA_COVERS: Record<string, string> = {
  guitar: 'guitar-vinyl',
  cooking: 'bread-dough',
  'teach-class': 'chalkboard-math',
  'exam-prep': 'books-lamp',
  language: 'cafe-conversation',
  'web-dev': 'laptop-desk',
  'ai-basics': 'brain-garden',
};

/** Shown instead of "Your cohorts" until there is one. */
export function StartIdeas({ onPick }: { onPick(prompt: string): void }) {
  return (
    <section aria-labelledby="ideas" className={styles.section}>
      <h2 id="ideas">Start with an idea</h2>
      <div className={styles.rail}>
        {HIGH_VALUE_TEMPLATES.map((idea) => (
          <button key={idea.id} type="button" onClick={() => onPick(idea.prompt)}>
            <Image src={`/images/creation/thumbs/${IDEA_COVERS[idea.id]}.webp`} alt="" width={160} height={200} />
            <span>{idea.title}</span>
          </button>
        ))}
      </div>
    </section>
  );
}
