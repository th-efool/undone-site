import { Compass, Cpu, Globe2, Layers, Sparkles } from 'lucide-react';
import type { Topic } from '@/src/modules/feed-home/client/explore/models';
import { topicIcons } from '@/src/modules/feed-home/client/explore/components/BrowseTopics/TopicChip';
import styles from './ExploreTopics.module.css';

const icons: typeof topicIcons = { ...topicIcons, cpu: Cpu, globe: Globe2, layers: Layers, sparkles: Sparkles };

interface ExploreTopicsProps {
  topics: Topic[];
  selectedId: string | null;
  onSelect: (topicId: string | null) => void;
}

export function ExploreTopics({ topics, selectedId, onSelect }: ExploreTopicsProps) {
  return (
    <section aria-labelledby="explore-topics-heading">
      <h2 id="explore-topics-heading" className="sr-only">
        Explore by topic
      </h2>
      <div className={styles.row}>
        {topics.map((topic) => {
          const Icon = icons[topic.icon] ?? Compass;
          const selected = topic.id === selectedId;
          return (
            <button
              key={topic.id}
              type="button"
              className={styles.chip}
              aria-pressed={selected}
              onClick={() => onSelect(selected ? null : topic.id)}
            >
              <span className={styles.icon} style={{ color: topic.color }}>
                <Icon size={18} />
              </span>
              {topic.name}
            </button>
          );
        })}
      </div>
    </section>
  );
}
