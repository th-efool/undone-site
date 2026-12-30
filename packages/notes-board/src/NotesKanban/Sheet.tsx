'use client';
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type PointerEvent,
  type ReactNode,
} from 'react';
import { animate, reducedMotion, vibrate } from './motion';
import styles from './NotesKanban.module.css';

/** The sheet that is on its way out, so one opened from it takes over its back step instead of adding another. */
let leaving: string | null = null;
let goingBack = false;

const backStep = () =>
  (window.history.state as { kanbanSheet?: string } | null)?.kanbanSheet;

function goBack() {
  goingBack = true;
  window.addEventListener('popstate', () => { goingBack = false; }, { once: true });
  window.history.back();
}

interface SheetProps {
  label: string;
  phone: boolean;
  initialDetent?: 'half' | 'full';
  onClose: () => void;
  children: (close: () => void) => ReactNode;
}

/**
 * Desktop: a light non-modal side panel that leaves the board usable.
 * Phone: a native two-detent (half <-> full) modal bottom sheet that follows the finger 1:1,
 * carries release velocity, lifts above the virtual keyboard so the active field is never covered,
 * and closes via pull-down, backdrop tap, Escape, or the mobile back gesture.
 */
export function Sheet({
  label,
  phone,
  initialDetent = 'half',
  onClose,
  children,
}: SheetProps) {
  const ref = useRef<HTMLDialogElement>(null);
  const closing = useRef(false);
  const historyTokenRef = useRef<string | null>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  const [detent, setDetent] = useState<'half' | 'full'>(initialDetent);
  const detentRef = useRef(detent);
  detentRef.current = detent;
  const keyboardOpenRef = useRef(false);

  const halfOffsetPx = useCallback(() => {
    if (typeof window === 'undefined') return 220;
    return Math.round(Math.min(300, Math.max(150, window.innerHeight * 0.32)));
  }, []);

  const restYFor = useCallback(
    (d: 'half' | 'full') => (d === 'full' || keyboardOpenRef.current ? 0 : halfOffsetPx()),
    [halfOffsetPx],
  );

  // Keyboard users land back where they were, unless they have already moved on.
  useLayoutEffect(() => {
    const dialog = ref.current;
    const opener = document.activeElement as HTMLElement | null;
    return () => {
      const active = document.activeElement;
      if (active && active !== document.body && !dialog?.contains(active)) return;
      if (opener?.isConnected) opener.focus({ preventScroll: true });
    };
  }, []);

  useLayoutEffect(() => {
    const dialog = ref.current!;
    if (phone) {
      if (!dialog.open) dialog.showModal();
      const y = restYFor(initialDetent);
      dialog.style.transform = y ? `translate3d(0, ${y}px, 0)` : 'translate3d(0, 0, 0)';
    } else if (!dialog.open) {
      dialog.show();
    }
    const field = dialog.querySelector<HTMLElement>('[data-autofocus]');
    (field ?? dialog).focus();
    if (field instanceof HTMLTextAreaElement) {
      field.setSelectionRange(field.value.length, field.value.length);
    }
  }, [initialDetent, phone, restYFor]);

  // Mobile back gesture / back button closes the top-most open sheet instead of leaving the note.
  useEffect(() => {
    if (!phone || typeof window === 'undefined') return;
    const hasNotesHistory = Boolean(window.history.state && typeof window.history.state === 'object' && 'notesView' in window.history.state);
    if (!hasNotesHistory) return;

    const token = `ks_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    let entered = false;
    const enter = () => {
      const state = { ...window.history.state, kanbanSheet: token };
      if (leaving && backStep() === leaving) window.history.replaceState(state, '');
      else window.history.pushState(state, '');
      historyTokenRef.current = token;
      entered = true;
    };
    if (goingBack) window.addEventListener('popstate', enter, { once: true });
    else enter();

    const onPopState = () => {
      if (!entered || backStep() === token || closing.current) return;
      historyTokenRef.current = null;
      closing.current = true;
      onCloseRef.current();
    };
    window.addEventListener('popstate', onPopState);
    return () => {
      window.removeEventListener('popstate', enter);
      window.removeEventListener('popstate', onPopState);
    };
  }, [phone]);

  // Keep sheet above the virtual keyboard and ensure the focused field is never covered.
  useLayoutEffect(() => {
    const dialog = ref.current;
    const viewport = typeof window !== 'undefined' ? window.visualViewport : null;
    if (!phone || !dialog) return;

    const fit = () => {
      const covered =
        !viewport || viewport.scale > 1.01
          ? 0
          : Math.max(0, window.innerHeight - viewport.height - viewport.offsetTop);
      dialog.style.setProperty('--keyboard', `${covered}px`);
      const kbNow = covered > 70;
      if (kbNow !== keyboardOpenRef.current) {
        keyboardOpenRef.current = kbNow;
        if (kbNow) {
          setDetent('full');
          dialog.style.transform = 'translate3d(0, 0, 0)';
        }
      }
      const active = document.activeElement as HTMLElement | null;
      if (kbNow && active && dialog.contains(active) && /INPUT|TEXTAREA|SELECT/.test(active.tagName)) {
        active.scrollIntoView?.({ block: 'center', behavior: 'instant' as ScrollBehavior });
      }
    };

    const onFocusIn = (e: FocusEvent) => {
      const target = e.target as HTMLElement | null;
      if (!target || !/INPUT|TEXTAREA|SELECT/.test(target.tagName)) return;
      setDetent('full');
      dialog.style.transform = 'translate3d(0, 0, 0)';
      setTimeout(() => {
        target.scrollIntoView?.({ block: 'center', behavior: reducedMotion() ? 'auto' : 'smooth' });
      }, 90);
    };

    fit();
    viewport?.addEventListener('resize', fit);
    viewport?.addEventListener('scroll', fit);
    dialog.addEventListener('focusin', onFocusIn);
    return () => {
      viewport?.removeEventListener('resize', fit);
      viewport?.removeEventListener('scroll', fit);
      dialog.removeEventListener('focusin', onFocusIn);
    };
  }, [phone]);

  const close = useCallback(
    async (releaseVelocityPxPerMs = 0) => {
      if (closing.current) return;
      closing.current = true;
      leaving = historyTokenRef.current;
      const dialog = ref.current;
      if (dialog) {
        dialog.dataset.closing = '';
        dialog.getAnimations?.().forEach((a) => a.cancel());
        const currentTransform = dialog.style.transform || 'translate3d(0, 0, 0)';
        const duration = phone
          ? releaseVelocityPxPerMs > 0.4
            ? Math.max(95, Math.min(200, Math.round(280 / releaseVelocityPxPerMs)))
            : 200
          : 140;
        await animate(
          dialog,
          phone
            ? [{ transform: currentTransform }, { transform: 'translate3d(0, 100%, 0)' }]
            : [{ opacity: 1, transform: 'translate3d(0, 0, 0)' }, { opacity: 0, transform: 'translate3d(12px, 0, 0)' }],
          duration,
        );
      }
      const token = historyTokenRef.current;
      historyTokenRef.current = null;
      onCloseRef.current();
      if (leaving === token) leaving = null;
      if (token && backStep() === token) goBack();
    },
    [phone],
  );

  const snapToDetent = useCallback(
    (next: 'half' | 'full', fromY: number, velocityPxPerMs: number) => {
      const dialog = ref.current;
      if (!dialog) return;
      setDetent(next);
      const toY = restYFor(next);
      const dist = Math.abs(toY - fromY);
      dialog.getAnimations?.().forEach((a) => a.cancel());
      const toTransform = `translate3d(0, ${toY}px, 0)`;
      dialog.style.transform = toTransform;
      if (dist > 2 && !reducedMotion() && typeof dialog.animate === 'function') {
        const speed = Math.max(0.4, Math.abs(velocityPxPerMs));
        const duration = Math.max(120, Math.min(240, Math.round(dist / speed)));
        dialog.animate(
          [{ transform: `translate3d(0, ${fromY}px, 0)` }, { transform: toTransform }],
          { duration, easing: 'cubic-bezier(0.2, 0.85, 0.2, 1)' },
        );
      }
    },
    [restYFor],
  );

  const pull = (event: PointerEvent<HTMLDivElement>) => {
    const dialog = ref.current;
    if (!dialog || closing.current) return;
    dialog.getAnimations?.().forEach((a) => a.cancel());

    const startY = event.clientY;
    const baseOffset = restYFor(detentRef.current);
    const grip = event.currentTarget;
    grip.setPointerCapture?.(event.pointerId);

    let currentY = baseOffset;
    const samples: Array<{ y: number; t: number }> = [{ y: startY, t: performance.now() }];

    const move = (e: globalThis.PointerEvent) => {
      const now = performance.now();
      samples.push({ y: e.clientY, t: now });
      while (samples.length > 6 && now - samples[0]!.t > 90) samples.shift();

      const raw = baseOffset + (e.clientY - startY);
      // Gentle rubber-band resistance when pulling above full height
      currentY = raw < 0 ? raw * 0.22 : raw;
      dialog.style.transform = `translate3d(0, ${currentY}px, 0)`;
    };

    const end = (e: globalThis.PointerEvent) => {
      grip.removeEventListener('pointermove', move);
      grip.removeEventListener('pointerup', end);
      grip.removeEventListener('pointercancel', end);

      if (e.type === 'pointercancel') {
        snapToDetent(detentRef.current, currentY, 0);
        return;
      }

      const now = performance.now();
      const oldest = samples[0]!;
      const dt = now - oldest.t;
      const vy = dt >= 8 ? (e.clientY - oldest.y) / dt : 0; // px/ms (+ down, - up)
      const half = halfOffsetPx();
      const projected = currentY + vy * 150;

      // Tap on handle toggles half <-> full cleanly
      if (Math.abs(e.clientY - startY) < 6 && dt < 260) {
        const toggled = detentRef.current === 'half' ? 'full' : 'half';
        vibrate(6);
        snapToDetent(toggled, currentY, 0.8);
        return;
      }

      if (vy > 0.72 || projected > half + 115) {
        vibrate(6);
        void close(vy);
      } else if (vy < -0.38 || projected < half * 0.5) {
        if (detentRef.current !== 'full') vibrate(6);
        snapToDetent('full', currentY, vy);
      } else {
        if (detentRef.current !== 'half') vibrate(6);
        snapToDetent('half', currentY, vy);
      }
    };

    grip.addEventListener('pointermove', move);
    grip.addEventListener('pointerup', end);
    grip.addEventListener('pointercancel', end);
  };

  return (
    <dialog
      ref={ref}
      tabIndex={-1}
      className={phone ? styles.sheet : styles.panel}
      data-detent={phone ? detent : undefined}
      aria-label={label}
      onCancel={(event) => {
        event.preventDefault();
        void close();
      }}
      onKeyDown={(event) => {
        if (event.key !== 'Escape') return;
        event.preventDefault();
        void close();
      }}
      onClick={(event) => {
        if (phone && event.target === ref.current) void close();
      }}
    >
      {phone && (
        <div
          className={styles.grip}
          role="slider"
          tabIndex={0}
          aria-label="Resize or close sheet"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={detent === 'full' ? 100 : 55}
          onPointerDown={pull}
          onKeyDown={(e) => {
            if (e.key === 'ArrowUp') {
              e.preventDefault();
              snapToDetent('full', restYFor(detent), 0.8);
            } else if (e.key === 'ArrowDown') {
              e.preventDefault();
              if (detent === 'full') snapToDetent('half', 0, 0.8);
              else void close();
            }
          }}
        />
      )}
      {children(() => void close())}
    </dialog>
  );
}
