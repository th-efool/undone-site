/** The emoji every notebook starts with. Only one the user picked is shown. */
const DEFAULT_ICON = '📝';

/** A notebook's emoji, or a small spine in its color. */
export function NotebookMark({ tone, icon, size = 17 }: { tone: string; icon?: string; size?: number }) {
  if (icon && icon !== DEFAULT_ICON) {
    return (
      <i aria-hidden="true" style={{ width: size, fontSize: size - 3, fontStyle: 'normal', textAlign: 'center' }}>
        {icon}
      </i>
    );
  }
  return (
    <svg width={size} height={size} viewBox="0 0 18 18" aria-hidden="true" style={{ color: tone, flex: 'none' }}>
      <rect x="3" y="2" width="12" height="14" rx="3" fill="currentColor" />
      <path d="M6.25 2v14" stroke="#08090c" strokeOpacity=".45" strokeWidth="1.25" />
    </svg>
  );
}
