import { useRef } from 'react';
import { Search, X } from 'lucide-react';
import styles from './ExploreSearch.module.css';

interface ExploreSearchProps {
  query: string;
  onChange: (query: string) => void;
}

export function ExploreSearch({ query, onChange }: ExploreSearchProps) {
  const inputRef = useRef<HTMLInputElement>(null);

  return (
    <form
      role="search"
      className={styles.search}
      data-composite-container
      onSubmit={(event) => {
        event.preventDefault();
        inputRef.current?.blur();
      }}
    >
      <Search className={styles.icon} size={20} aria-hidden="true" />
      <input
        ref={inputRef}
        type="text"
        inputMode="search"
        enterKeyHint="search"
        autoComplete="off"
        data-composite-input
        className={styles.input}
        aria-label="Search topics, cohorts"
        placeholder="Search topics, cohorts"
        value={query}
        onChange={(event) => onChange(event.target.value)}
        // Bring the results above the keyboard.
        onFocus={(event) => event.currentTarget.form?.scrollIntoView?.({ block: 'start' })}
      />
      {query && (
        <button
          type="button"
          className={styles.clear}
          aria-label="Clear search"
          onClick={() => {
            onChange('');
            inputRef.current?.focus();
          }}
        >
          <X size={18} />
        </button>
      )}
    </form>
  );
}
