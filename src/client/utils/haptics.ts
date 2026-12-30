'use client';

export type HapticStyle = 'tick' | 'light' | 'medium' | 'heavy' | 'success' | 'warning';

let iosLabel: HTMLLabelElement | null = null;

/** iOS Safari 18+ fires the Taptic Engine when toggling a native `<input type="checkbox" switch />`. */
export function triggerIosTaptic(): void {
  if (typeof window === 'undefined' || typeof document === 'undefined') return;
  const nav = navigator as Navigator & { userActivation?: { isActive: boolean } };
  if (nav.userActivation && !nav.userActivation.isActive) return;
  const isTouchApple = /iPhone|iPad|iPod/i.test(navigator.userAgent) || ('ontouchend' in window && typeof navigator.vibrate !== 'function');
  if (!isTouchApple) return;

  try {
    if (!iosLabel || !iosLabel.isConnected) {
      const label = document.createElement('label');
      label.setAttribute('data-ios-haptic', '');
      label.setAttribute('aria-hidden', 'true');
      Object.assign(label.style, {
        position: 'fixed',
        top: '-100px',
        left: '-100px',
        width: '1px',
        height: '1px',
        opacity: '0',
        pointerEvents: 'none',
      });
      const input = document.createElement('input');
      input.type = 'checkbox';
      input.tabIndex = -1;
      input.setAttribute('switch', '');
      label.appendChild(input);
      document.body.appendChild(label);
      iosLabel = label;
    }
    const active = document.activeElement as HTMLElement | null;
    iosLabel.click();
    if (active && document.activeElement !== active && typeof active.focus === 'function') {
      active.focus({ preventScroll: true });
    }
  } catch {
    // Ignore unsupported browser environments gracefully
  }
}

export function triggerHaptic(style: HapticStyle = 'light'): void {
  if (typeof window === 'undefined') return;

  try {
    if ('vibrate' in navigator && typeof navigator.vibrate === 'function') {
      switch (style) {
        case 'tick':
          navigator.vibrate(6);
          break;
        case 'light':
          navigator.vibrate(10);
          break;
        case 'medium':
          navigator.vibrate(20);
          break;
        case 'heavy':
          navigator.vibrate(36);
          break;
        case 'success':
          navigator.vibrate([10, 28, 14]);
          break;
        case 'warning':
          navigator.vibrate([22, 36, 22]);
          break;
      }
      return;
    }
    triggerIosTaptic();
  } catch {
    // Ignore unsupported browser environments gracefully
  }
}
