# Physical Phone Feel & `/auth` (Signup / Signin) UX Upgrade Plan

Status: In progress (`idiot_ux_upgrade_landing`).

## Part 1 — Real iOS Safari & Android Chrome Phone Feel
- **Haptics (`src/client/utils/haptics.ts`, `src/client/feel/still.ts`):**
  - Android Chrome: `navigator.vibrate` with crisp tuned patterns (`tick: 6`, `light: 10`, `medium: 20`, `heavy: 36`, `success: [10, 28, 14]`, `warning: [22, 36, 22]`).
  - iOS Safari 18+: `iosTaptic()` fallback using a single lazily mounted off-screen `<label><input type="checkbox" switch /></label>` triggered only on user activation when `navigator.vibrate` is absent, restoring focus cleanly.
- **Pull-down (`src/client/feel/pullOff.ts`):**
  - Upward rubber-band `rubber(down, 28)`; downward taper past 96px (`96 + rubber(down - 96, 120)`) with subtle scale weight; `{ passive: false }` `touchmove` lock while dragging so Android pull-to-refresh/iOS bounce never steals the gesture; threshold latch haptic at `36px`; velocity-matched exit duration.
- **Horizontal flick (`src/client/feel/flickThrough.ts`):**
  - 22px bezel guard on touch so iOS/Android swipe-back works; `{ passive: false }` `touchmove` lock once horizontal direction locks at 8px; boundary rubber-banding (`canPrev` / `canNext`) with `rubber(by, 42)` that springs back without throwing off-screen; threshold latch haptic at `64px`; velocity-matched exit duration.
- **Native inertia & overscroll:** `-webkit-overflow-scrolling: touch` + `overscroll-behavior-x: contain` on `.viewport` (`InfiniteScroller.module.css`) and `.rail` (`HandChoosing.module.css`), plus `-webkit-touch-callout: none` on held sheets/cards.

## Part 2 — `/auth` Signup & Signin

### Phone (`<= 768px`) & Tablet (`769–1100px`)
- **Situation:** One thumb, virtual keyboard, password manager autofill.
- **Layout:** Top segmented mode switcher (`role="tablist"`, `Create account` / `Log in`) so the active mode is always obvious even when `h1.title` is compact/visually hidden. `.art` uses `svh` instead of `dvh` so opening the mobile keyboard does not jump the layout.
- **Keyboard & Autofill:** Proper `<label htmlFor>` + `id`, `autoCorrect="off"`, `enterKeyHint="next"`/`"done"` (Enter on email/username focuses password), centered password label on empty `current-password`, and `44×44px` Show/Hide password button with `onMouseDown={e => e.preventDefault()}` so focus and mobile keyboard stay put.
- **Gestures:** Horizontal swipe (`flickThrough`) across the form card switches between `Create account` and `Log in` with boundary rubber-banding (ignoring drags on focused non-empty inputs). Email/identifier carries over across mode switches. Inline live password length hint (`8+ characters ready`) and dedicated loading spinners on `AuthButton`, `Continue as guest`, and `AuthProviders`.

### Computer (`> 1100px`)
- **Situation:** Two hands, exact pointer, keyboard Tab/Arrow/Enter, light and dark themes.
- **Story (`AuthStory` + `StoryScene`):** `"Undone"` wordmark links back to `/`. Dark mode text contrast fixed across all widths. `StoryScene` is tactile: clickable playlist rows, interactive phone feed (click peek cards, play/pause, scrub pills, `1x` speed cycle, horizontal drag), and clickable books/podcasts/friends/streak flame (`sparks`).
- **Form:** Top `tablist` with Left/Right arrow-key navigation, `44×44px` password visibility toggle, crisp `:active` press scale and `:focus-visible` rings, error `wobble` + haptic.

### Gesture Table
| Gesture | Trigger | Conflict | Cancel | Reduced motion |
| :--- | :--- | :--- | :--- | :--- |
| `MobileMenu` / `HandChoosing` pull-down | Downward drag (`pullOff`) | Inner scroll / pull-to-refresh (`{ passive: false }` lock) | Release < threshold / `pointercancel` → springs back | Instant close |
| `Hero` / `HandStory` horizontal flick | Horizontal drag (`flickThrough`, `pan-y`) | System back-swipe (22px bezel guard) & vertical scroll | Edge boundary → `rubber(by, 42)` & springs back | Step / mood buttons |
| `/auth` form mode swipe | Horizontal drag on `.fieldsWrap` | Text selection inside focused non-empty `<input>` | Release < threshold / edge → springs back | Top `tablist` & footer link |
| `StoryScene` phone stage flick | Horizontal drag on `.stage` | None (`aria-hidden` board) | Release < threshold → springs back | Clickable pills / dock |
