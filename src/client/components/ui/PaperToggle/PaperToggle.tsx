import styles from './PaperToggle.module.css';

/** One line with a switch. */
export function PaperToggle({ label, line, on, onChange, disabled }: { label: string; line?: string; on: boolean; onChange: (on: boolean) => void; disabled?: boolean }) {
  return (
    <label className={styles.row}>
      <span>{label}{line && <small>{line}</small>}</span>
      <input type="checkbox" role="switch" checked={on} disabled={disabled} onChange={(event) => onChange(event.target.checked)} />
    </label>
  );
}
