# Landing Page (`/`) — UX Upgrade Plan (Phone & Computer)

Status: In progress (`idiot_ux_upgrade_landing`).

## What was wrong
- **Hero (`FeedPreview`, `Hero`):** Source cards and player frame look clickable/draggable but are dead `role="img"` art. Pausing stops CSS animations, while WAAPI `fly()` keeps running. Phone mood buttons shrink below 44px on narrow viewports (`< 360px`).
- **Navigation (`MobileMenu`, `TopBar`, `InfiniteScroller`, `useHandPage`):** Phone `MobileMenu` has a visual drag handle with no pull-down-to-dismiss; `.primary` and `.legal` links omit `onClick={close}`; `<dialog>` lacks `role="dialog"` so `useWidePage.busy()` leaks wheel/key events on narrow desktop (`<= 1100px`). `TopBar` hardcodes `/` instead of `/home` when signed in and listens while `data-page-held` or a dialog is open. `InfiniteScroller` hijacks touch and fires `CohortCard` link clicks after a mouse drag. `useHandPage` runs its touch snap-guard without `(pointer: coarse)` and re-fires `story.finish()` on every `touchmove`.
- **DayStorySection:** Desktop `.reel` drag locks out subsequent drags while the scroll spring settles (`drag.current.held`). Phone `HandStory` horizontal swipe waits for `pointerup` with zero live drag tracking, and the beat-0 `.onward` arrow is a dead `<span>`.
- **PileSection:** Phone shelf X positions (`NightSky.module.css`) are lopsided (`-46, 0, 46, 138`). Constellations are 100% passive (`onStep` unused).
- **GoodPartsSection:** `Friend.tsx` mutates `--low` on `root.current` every frame (violating `glide.ts`). Polaroid photos and the 3-hour progress bar chunks are non-interactive.
- **ChoosingSection:** Desktop forces a ~7.7s wait per moment with no way to drag-spin the 3D ring or click the front window to open early; `turn()` queries `querySelectorAll('li > i')` every rAF; `begin()` does not cancel `screen.current` animations. Phone `HandChoosing` auto-plays after 1.5s before users finish reading, and the played `OnPlay` card cannot be pulled down to dismiss/replay.
- **NeighboursSection:** Phone/touch users cannot tap any of the 15 windows (goal pills are hover-only) or tap a friend's window to nudge them. `IntersectionObserver` closes the open mode at 40% visibility instead of when leaving the viewport. `Nudge a friend` cannot be collapsed by re-clicking.
- **FaqClosingSection:** Concatenated CSS rule on line 8; accordion headers lack Up/Down/Home/End keyboard navigation.

---

## Phone (`<= 11/10` aspect, `pointer: coarse`, 390×844 & 360×640; upright tablet 600–1100)
- **Situation:** One thumb, short visits, vertical scroll-snap between story beats (`useHandPage`). Main controls stay in the lower half; 44px minimum hit targets; `touch-action: pan-y` on horizontal gestures; outer 20px left to browser swipe-back.
- **First screen & Hero:** Same 100svh composition. Mood buttons stay ≥ 44×44px. Swiping horizontally on the player frame (`flickThrough`) shows a subtle 2-word next-mood pill hint and switches moods; tapping a visible source card jumps to that mood.
- **MobileMenu:** Pull down on the sheet/handle (`pullOff`) to dismiss with backdrop fade; releasing early springs back. All links close the sheet.
- **Cohorts strip:** Native horizontal touch scroll (`touch-action: pan-x pan-y`), no JS `setPointerCapture` fighting vertical scroll.
- **DayStory (`HandStory`):** Live thumb-tracking horizontal swipe (10px direction lock, 20px edge guard) that translates the stage and steps ±1 beat on release, or springs back if cancelled. Beat-0 `.onward` arrow is a real `<button>` advancing to beat 1.
- **Pile (`NightSky`):** Symmetric centered phone shelf (`-138, -46, 46, 138`). Tapping a revealed constellation pops it with star `sparks` + light `buzz` and steps forward if unfinished.
- **GoodParts (`Friend`):** Tapping a settled polaroid gives a spring tilt/pop + light `buzz`; tapping a 3-hour bar chunk pops it.
- **Choosing (`HandChoosing`):** Auto-play wait raised to `2400ms` so the headline is readable. Once played, `OnPlay` can be pulled down (`pullOff`) or dismissed via a close/replay button to return to the moment illustration.
- **Neighbours (`House`):** Tapping any lit neighbour window toggles its goal pill (`hop` + `buzz`); tapping any of the 3 friend windows nudges that friend directly (`sparks` + `hop` + real nudge line).
- **Leaves out:** Hover tooltips, 3D ring drag-spin (phone has the horizontal card carousel instead).

## Computer (`> 11/10` aspect, `pointer: fine`, 1400×900 & 1800×1000; narrow desktop `<= 1100` with `MobileMenu`)
- **Situation:** Two hands, wheel/trackpad + `useWidePage` cadence rides, exact pointer, hover states, Esc and arrow keys.
- **Hero:** Clicking any of the 4 source cards jumps to its mood; clicking the player frame toggles Pause/Play; Left/Right arrow keys navigate the mood group. WAAPI `fly()` pauses/resumes in sync with `still`.
- **Cohorts strip (`InfiniteScroller`):** Mouse drag (`>= 6px` threshold) pans smoothly with gentle release coasting and suppresses the trailing `click` so dragging never opens a cohort link by accident.
- **DayStory (`DayStoryWide`):** `.reel` drag shows `grab`/`grabbing` cursor and never locks out subsequent drags while the spring settles; clicking disabled channels gives a gentle `wobble`.
- **Pile & GoodParts:** Clicking a constellation (`sparks` + `hop`), a settled polaroid (`hop`/`wobble`), or a 3-hour bar chunk (`squash`) gives immediate physical feedback and steps forward if unfinished.
- **Choosing (`ChoosingWide`):** Dragging the 3D ring spins it with velocity coasting; clicking the lit/front window (or re-clicking the active moment pill) opens `OnPlay` immediately; hovering `OnPlay` pauses auto-advance.
- **Neighbours (`House`):** Clicking a friend window nudges that friend directly; `Nudge a friend` toggles closed on re-click; open mode stays open until scrolled out of view.
- **FAQ:** ArrowUp/ArrowDown/Home/End move focus between accordion headers.
- **Landscape tablet (`> 11/10`, `pointer: coarse`):** Follows the Computer layout with native touch scrolling and all tap interactions enabled.

---

## Gesture Table

| Gesture | Trigger | Conflicts with | Cancel | Reduced motion |
| :--- | :--- | :--- | :--- | :--- |
| MobileMenu pull-down | Downward drag on sheet (`pullOff`) | Sheet inner scroll (`scrollTop === 0` guard) | Release early / `pointercancel` → springs back | Instant close via `X` / backdrop / Esc |
| Hero player flick (phone) | Horizontal drag on player (`flickThrough`, `pan-y`) | Vertical scroll-snap (10px lock, >20px from edge) | Release < threshold / `pointercancel` → springs back | Mood buttons + arrow keys |
| Cohorts strip pan (mouse) | Pointer drag ≥ 6px | `CohortCard` `<Link>` click (`swallowClick`) | `pointercancel` stops coast | `autoScroll` disabled |
| DayStory swipe (phone) | Horizontal drag (10px lock, >20px from edge) | Vertical scroll-snap (`pan-y`) | Release < 48px / `pointercancel` → springs back | `← / →` step buttons |
| Choosing 3D ring spin (wide) | Pointer drag ≥ 8px on ring | Moment pill buttons / front window click | `pointercancel` stops coast | Moment buttons jump straight to result |
| Choosing OnPlay pull-down (phone) | Downward drag on played card (`pullOff`) | Horizontal carousel swipe | Release early → springs back | Replay / close button |
| Constellations / Polaroids / Windows tap | Tap / click (`< 6px` move) | Page scroll | Pointer moves > 6px → scroll wins | Static highlight without `sparks`/`hop` |

---

## Build Steps
1. Fix `MobileMenu`, `TopBar`, `useHandPage`, and `InfiniteScroller` (shared navigation & gesture foundations).
2. Upgrade `Hero` & `FeedPreview` (WAAPI pause sync, ≥44px targets, source-card clicks, player pause click, phone `flickThrough`, arrow keys).
3. Upgrade `DayStorySection` & `HandStory` (reel drag unlock, live thumb-tracking swipe, clickable beat-0 arrow, channel wobble).
4. Upgrade `PileSection` & `GoodPartsSection` (symmetric phone shelf, `glide.ts` `--low` fix, interactive constellations/polaroids/chunks).
5. Upgrade `ChoosingSection` & `HandChoosing` (rAF ref cache, animation cancel, 3D ring drag-spin + quick open + hover pause, 2.4s phone wait + `pullOff` dismiss).
6. Upgrade `NeighboursSection` & `FaqClosingSection` (touch window tap pills, friend window nudge, IO fix, FAQ arrow keys, CSS syntax fix).
7. Verify with `driver.mjs` across all viewports (`390x844`, `360x640`, `1400x900`, `1800x1000`, `1000x800`, `still: true`), inspect mid-gesture screenshots, add unit tests, run full check + `npm run build` + `built-acceptance.test.ts`, update `MEMORY`, commit, and open PR.

## Done when
- All existing 95+ landing tests plus new tests pass, `tsc --noEmit` and `eslint` pass, `npm run build` and `built-acceptance.test.ts` pass.
- Every gesture in the table works, cancels cleanly, and does not break scrolling or link clicks in headless Chrome (`driver.mjs`) at phone and computer sizes.
