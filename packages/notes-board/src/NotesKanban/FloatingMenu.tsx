'use client';
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { Check } from 'lucide-react';
import { HUES, type Hue } from './board';
import styles from './NotesKanban.module.css';

export type MenuEntry =
  | { kind: 'rule' }
  | { kind: 'head'; label: string }
  | {
      kind: 'input';
      placeholder: string;
      initialValue?: string;
      onLiveChange?: (value: string) => void;
      onSubmit?: (value: string) => void;
    }
  | {
      kind: 'item';
      label: string;
      icon?: ReactNode;
      swatch?: Hue;
      shortcut?: string;
      checked?: boolean;
      hasSub?: boolean;
      danger?: boolean;
      keepOpen?: boolean;
      onSelect: () => void;
    };

export interface MenuAnchor {
  x: number;
  y: number;
}

export function FloatingMenu({
  anchor,
  label,
  entries,
  onClose,
}: {
  anchor: MenuAnchor;
  label: string;
  entries: MenuEntry[];
  onClose: () => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<{ left: number; top: number }>({ left: anchor.x, top: anchor.y });

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const w = rect.width || 240;
    const h = rect.height || 260;
    const left = Math.max(8, Math.min(window.innerWidth - w - 8, anchor.x));
    const top = Math.max(8, Math.min(window.innerHeight - h - 8, anchor.y));
    setPos({ left, top });
  }, [anchor.x, anchor.y, entries.length]);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const first = el.querySelector<HTMLElement>('input, button');
    first?.focus({ preventScroll: true });
  }, [anchor.x, anchor.y]);

  useEffect(() => {
    const onPointerDown = (e: PointerEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) {
        onClose();
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        onClose();
        return;
      }
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        const el = ref.current;
        if (!el) return;
        const focusables = [...el.querySelectorAll<HTMLElement>('input, button')];
        if (!focusables.length) return;
        e.preventDefault();
        const idx = focusables.indexOf(document.activeElement as HTMLElement);
        const step = e.key === 'ArrowDown' ? 1 : -1;
        const next = focusables[(idx + step + focusables.length) % focusables.length];
        next?.focus();
      }
    };
    window.addEventListener('pointerdown', onPointerDown, true);
    window.addEventListener('keydown', onKeyDown, true);
    return () => {
      window.removeEventListener('pointerdown', onPointerDown, true);
      window.removeEventListener('keydown', onKeyDown, true);
    };
  }, [onClose]);

  return (
    <div
      ref={ref}
      role="menu"
      aria-label={label}
      className={styles.floatingMenu}
      style={{ left: pos.left, top: pos.top }}
    >
      {entries.map((entry, idx) => {
        if (entry.kind === 'rule') return <hr key={`rule-${idx}`} className={styles.menuRule} />;
        if (entry.kind === 'head') {
          return (
            <div key={`head-${idx}`} className={styles.menuHead}>
              {entry.label}
            </div>
          );
        }
        if (entry.kind === 'input') {
          return (
            <MenuInput
              key={`in-${idx}-${entry.placeholder}`}
              placeholder={entry.placeholder}
              initialValue={entry.initialValue ?? ''}
              onLiveChange={entry.onLiveChange}
              onSubmit={(val) => {
                entry.onSubmit?.(val);
                if (entry.onSubmit) onClose();
              }}
            />
          );
        }
        return (
          <button
            key={`item-${idx}-${entry.label}`}
            type="button"
            role="menuitem"
            className={styles.floatingItem}
            data-danger={entry.danger || undefined}
            onClick={() => {
              const keep = entry.keepOpen;
              entry.onSelect();
              if (!keep) onClose();
            }}
          >
            {entry.swatch ? (
              <span
                className={styles.swatch}
                style={{ background: HUES[entry.swatch].pale, borderColor: HUES[entry.swatch].dot }}
              />
            ) : (
              entry.icon
            )}
            <span>{entry.label}</span>
            {entry.checked ? (
              <span className={styles.menuEnd}>
                <Check size={15} aria-hidden="true" />
              </span>
            ) : entry.shortcut ? (
              <span className={styles.menuEnd}>{entry.shortcut}</span>
            ) : entry.hasSub ? (
              <span className={styles.menuEnd}>›</span>
            ) : null}
          </button>
        );
      })}
    </div>
  );
}

function MenuInput({
  placeholder,
  initialValue,
  onLiveChange,
  onSubmit,
}: {
  placeholder: string;
  initialValue: string;
  onLiveChange?: (v: string) => void;
  onSubmit?: (v: string) => void;
}) {
  const [value, setValue] = useState(initialValue);
  return (
    <input
      type="text"
      data-composite-input=""
      className={styles.menuInput}
      aria-label={placeholder}
      placeholder={placeholder}
      value={value}
      onChange={(e) => {
        setValue(e.target.value);
        onLiveChange?.(e.target.value);
      }}
      onKeyDown={(e) => {
        if (e.key === 'Enter' && !e.nativeEvent.isComposing) {
          e.preventDefault();
          onSubmit?.(value);
        }
      }}
    />
  );
}
