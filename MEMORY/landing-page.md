# Landing page ("A Day, Undone")

Plans: `plans/feed-and-home/2026-12-06-landing-total-redesign.md`, then `2026-12-06-landing-feed-positioning.md` (current messaging; it replaces the visual-first pass).

## Entry points
- `src/app/(landing)/layout.tsx`: loads Bricolage Grotesque (`--font-bricolage`), imports `system/landing.css`. Has no JSON-LD (the page owns it).
- `src/app/(landing)/page.tsx`: JSON-LD (FAQPage built from `FAQ_ITEMS`; no aggregateRating), plus the `.lx-root[data-sky] > DaySky + .lx-grain + main` wrapper. Section order: Hero, VideoExplainer, CoreFlip, WhyFeedMatters, SmartSegments, PlayerShowcase, FlexibleOrder, EverydayMoments, CompoundingPayoff, FaqClosing.
- `sections/FaqClosingSection/faqItems.ts`: single source for the visible FAQ and the JSON-LD (parity test in `system/__tests__/system.test.tsx`).

## System primitives (`src/client/screens/landing/system/`)
- `landing.css`: `--lx-*` tokens scoped to `.lx-root`; sky layers; global `.lx-section/.lx-container/.lx-h2/.lx-card/.lx-pill/.lx-cta`, `[data-reveal]`, `.lx-strike*`; reduced-motion overrides.
- `DaySky`: fixed sky. The deepest `[data-sky="dawn|day|dusk|night"]` element crossing mid-viewport sets `data-sky` on `.lx-root`; text colour follows `--lx-fg`. Every section declares its tone.
- `StrikeHeadline`: problem text struck via a background stroke (`box-decoration-break: clone` so wrapped lines are all struck), and the answer wipes in. Has no SVG.
- `Reveal`, `Crow` (poses peek/sleep/look-up/cheer).
- `hooks.ts`: all built on `useSyncExternalStore` (lint rule react-hooks/set-state-in-effect). `useReducedMotionPref`, `useMinWidth` (SSR true), `useFinePointer`, `useIsClient`, `useInViewOnce`, `useInViewLive`. setState happens only in observer, timer and scroll callbacks.
- `useSceneProgress` (pin offset), `useTravelProgress`, `mapRange`.
- `vocab.tsx` (MOMENTS/MomentBadge) is legacy; the sections no longer use it. Do not frame Undone as sorting videos by mood.

## Rules
- Messaging: Undone turns saved courses and playlists into a feed you finish, automatically, with no setup. The same playlist ("Distributed Systems — Full Course", 18 videos, 2h 14m, 3% watched, 22 parts) runs through every section. Each section is a headline plus one plain sentence. Real YouTube frames live in `public/images/landing/player/` and are shown as plain images. The player section keeps its original chrome around a real frame.
- A pinned scene keeps its headline inside the sticky stage, or plays fully after the headline is in view (see How it works).
- Pinned scene = tall section + sticky stage, with progress from `useSceneProgress` or measured from layout (S8).
- Use function-form `useTransform(v, (x: number) => mapRange(x, [...], [...]))`. The array form went stale for opacity/x on this page.
- Reduced motion and widths under 768px render each scene's designed final, static state. Scrubbed and static variants are remounted via `key`.
- jsdom has no IntersectionObserver or matchMedia; the hooks then report the finished state, which is what tests assert.
- Header nav anchors: `#how-it-works`, `#community` (FeaturedCohortsStrip), `#faq`.

## Checks
- `npx vitest run src/client/screens/landing src/client/components/global/LearningPromptBar src/client/components/global/LearningSearchBox src/app/__tests__/tab-titles.test.ts`
- `npx eslint src/client/screens/landing "src/app/(landing)"`
- Visual QA: the in-app browser pane throttles when hidden. Use headless Chrome over CDP at 1440 and 390, both with and without reduced motion.

## Known gaps
- LearningPromptBar still uses the old indigo styling, and its mobile toolbar clips "Paste text".
- `useMinWidth` defaults to desktop on SSR, so a brief desktop-layout flash is possible on mobile first paint.
- The 6 slice widths are duplicated in SmartSegments and PlayerShowcase (a candidate for a `SLICES` export in vocab).
