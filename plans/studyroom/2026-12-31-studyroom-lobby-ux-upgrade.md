# Study Room Lobby (`/studyroom`) UX Upgrade Plan

Date: 2026-12-31  
Scope: `src/modules/studyroom/client/studyroom/` (`StudyRoomScreen`, `Rounds`, `RoomCard`, `lobbyFilter.ts`)

---

## 1. Frictions Found

1. **Phone primary CTA out of thumb reach**: "Start your own room" sits at the top of `/studyroom` on mobile, requiring a top-of-screen stretch.
2. **Duplicated CSS**: `StudyRoomScreen.module.css` duplicated `.headerActions` and `.themeToggle` blocks inside `@media (max-width: 768px)`.
3. **Hidden round rhythm on phone**: `.name small` (`25 min on, 5 off`) had `display: none` on `≤768px`, hiding whether a room runs short 25/5 or long 50/10 rounds.
4. **Blind timeline scrubbing with no second way**: `Rounds.tsx` allowed horizontal pointer dragging on `.board`, but:
   - Had no floating time offset readout ("+30 min · 10:15 AM") while scrubbing.
   - Had no keyboard (`ArrowLeft`/`ArrowRight`/`Escape`) or button equivalent (`Step back`, `Now`, `Look ahead`).
   - Did not exclude the outer 20px screen edges on touch (risking browser swipe-back conflict).
   - Gave no haptic tick on 30-min intervals.
5. **No rhythm/presence filter**: Users looking for a quick 25-min sprint or an active room with people in it had to scan all 5 lanes manually.
6. **Abrupt search & empty states**: Search toggle had no `/` shortcut, no `Escape` close, no active-filter indicator dot, and no "Clear filters" CTA in filtered empty states. Loading showed plain text (`Looking for open rooms`) causing layout shift.
7. **Tablist & card polish**: `role="tablist"` lacked `ArrowLeft`/`ArrowRight`/`Home`/`End` keyboard navigation; phone tab swipes lacked an edge hint showing which tab is next; `RoomCard` omitted room tags and live breathing indicator.

---

## 2. Computer Plan (≥769px)

- **First thing seen**: Title + theme toggle + "Start your own room" CTA at top, rhythm filter pills (`All`, `25 min`, `40–50 min`, `People here`), and the 5 live round lanes with timeline scale.
- **Main job in fewest moves**:
  - 1-click into any always-open room or user room card.
  - 1-click rhythm filter pills to narrow to 25-min, 40–50-min, or occupied rooms.
  - Drag timeline lanes horizontally OR click `−30m` / `Now` / `+30m` controls (or press `ArrowLeft`/`ArrowRight`/`Escape` when focused on timeline controls) with a floating `.peekPill` showing exact offset and clock time.
  - Press `/` anywhere to open and focus room search; `Escape` to close search.
  - Arrow keys (`ArrowLeft`/`ArrowRight`/`Home`/`End`) navigate `tablist` categories.
- **Deliberately left out**: No floating bottom CTA bar (desktop header CTA is immediate); no touch-only swipe hints.

---

## 3. Phone Plan (≤768px)

- **First thing seen**: Title + theme toggle at top, rhythm filter pills, compact 2-row round lanes showing **always-visible rhythm pill** (`25/5`, `40/10`, `50/10`), live faces/headcount, and round timeline.
- **Thumb reach**: Single `"Start your own room"` CTA stays anchored as a calm sticky bottom pill above the mobile nav bar (`bottom: calc(env(safe-area-inset-bottom, 0px) + 74px)`), hidden automatically when `CreateRoomModal` opens.
- **Gestures & second ways**:
  - **Timeline scrub**: Horizontal pointer drag on `.board` (ignoring outer 20px edges so iOS/Android swipe-back works; vertical scroll `pan-y` preserved; `buzz(6)` every 30-min step; floating `.peekPill` above `Now` line). Second way: compact `−30m` / `Now` / `+30m` buttons.
  - **Tab swipe**: `useSideSwipe` on `.windows` with an edge hint pill showing the next/previous tab name as the user swipes. Second way: scrollable `tablist` buttons.
  - **Card tap**: Tactile `:active` scale (`0.985`, disabled under `prefers-reduced-motion`).
- **Reduced motion**: All animations, breathing live dots, and active scale transforms disable under `@media (prefers-reduced-motion: reduce)` and `still()`.
