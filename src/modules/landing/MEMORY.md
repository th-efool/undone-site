# landing — module memory

> Read on demand (not auto-loaded). Current truth only; update in the same turn as the code. Budget ≤ 300 lines.

## Landing investor film storage

- `.gitattributes`: exact `public/videos/undone-investor-film.mp4` and `public/videos/hls/*.ts` overrides disable filter/diff/merge/text; these assets belong to normal Git, not LFS. Other LFS rules remain.
- `public/videos/undone-investor-film.mp4`: current working tree asset is H.264/AAC, 14,264,660 bytes, 1920x1080 at 60 fps, 62.416667 seconds (CRF 22 encode). `public/videos/hls/explainer.m3u8` references 16 matching segments totaling 15,102,869 bytes.
- `src/modules/landing/client/landing/VideoExplainer/`: existing player still uses original URLs. Source files and playback logic are unchanged by the storage migration.
- Playback policy: section 2 waits for a user play action and starts audible. Do not restore muted scroll autoplay: browsers block audible autoplay and the old fallback silently muted playback.
- Transfer policy: HLS.js may fetch the small VOD manifest on mount, but `autoStartLoad: false` prevents segment downloads until the user presses Play; the play action starts segment loading. The media element uses `preload="none"`, including for native HLS and the MP4 fallback. HLS fatal fallback only calls `load()` after playback was requested.
- Migration verification: all 22 staged blob sizes and SHA-256 hashes match their original LFS declarations. Commit/deploy is required to publish the actual bytes; old history retains LFS pointers.
- `plans/architecture-and-refactor/landing-investor-film-IdiotHandOffGuide.md`: S0 storage conversion applied locally; S1–S5 build guard, versioned output and release verification remain proposed, not implemented.

## Landing page ("A Day, Undone")

Plans: `plans/feed-and-home/2026-12-06-landing-total-redesign.md`, then `2026-12-06-landing-feed-positioning.md` (current messaging; it replaces the visual-first pass).

### Entry points
- `src/app/(landing)/layout.tsx`: loads Bricolage Grotesque (`--font-bricolage`), imports `system/landing.css`. Has no JSON-LD (the page owns it).
- `src/app/(landing)/page.tsx`: JSON-LD (FAQPage built from `FAQ_ITEMS`; no aggregateRating), plus the `.lx-root[data-sky] > DaySky + .lx-grain + main` wrapper. Section order: Hero, VideoExplainer, CoreFlip, WhyFeedMatters, SmartSegments, PlayerShowcase, FlexibleOrder, EverydayMoments, CompoundingPayoff, FaqClosing.
- `sections/FaqClosingSection/faqItems.ts`: single source for the visible FAQ and the JSON-LD (parity test in `system/__tests__/system.test.tsx`).

### System primitives (`src/modules/landing/client/landing/system/`)
- `landing.css`: `--lx-*` tokens scoped to `.lx-root`; sky layers; global `.lx-section/.lx-container/.lx-h2/.lx-card/.lx-pill/.lx-cta`, `[data-reveal]`, `.lx-strike*`; reduced-motion overrides.
- `DaySky`: fixed sky. The deepest `[data-sky="dawn|day|dusk|night"]` element crossing mid-viewport sets `data-sky` on `.lx-root`; text colour follows `--lx-fg`. Every section declares its tone.
- `StrikeHeadline`: problem text struck via a background stroke (`box-decoration-break: clone` so wrapped lines are all struck), and the answer wipes in. Has no SVG.
- `Reveal`, `Crow` (poses peek/sleep/look-up/cheer).
- `hooks.ts`: all built on `useSyncExternalStore` (lint rule react-hooks/set-state-in-effect). `useReducedMotionPref`, `useMinWidth` (SSR true), `useFinePointer`, `useIsClient`, `useInViewOnce`, `useInViewLive`. setState happens only in observer, timer and scroll callbacks.
- `useSceneProgress` (pin offset), `useTravelProgress`, `mapRange`.
- `vocab.tsx` (MOMENTS/MomentBadge) is legacy; the sections no longer use it. Do not frame Undone as sorting videos by mood.

### Rules
- Messaging: Undone turns saved courses and playlists into a feed you finish, automatically, with no setup. The same playlist ("Distributed Systems — Full Course", 18 videos, 2h 14m, 3% watched, 22 parts) runs through every section. Each section is a headline plus one plain sentence. Real YouTube frames live in `public/images/landing/player/` and are shown as plain images. The player section keeps its original chrome around a real frame.
- A pinned scene keeps its headline inside the sticky stage, or plays fully after the headline is in view (see How it works).
- Pinned scene = tall section + sticky stage, with progress from `useSceneProgress` or measured from layout (S8).
- Use function-form `useTransform(v, (x: number) => mapRange(x, [...], [...]))`. The array form went stale for opacity/x on this page.
- Reduced motion and widths under 768px render each scene's designed final, static state. Scrubbed and static variants are remounted via `key`.
- jsdom has no IntersectionObserver or matchMedia; the hooks then report the finished state, which is what tests assert.
- Header nav anchors: `#how-it-works`, `#community` (FeaturedCohortsStrip), `#faq`.

### Checks
- `npx vitest run src/modules/landing/client/landing src/client/components/global/LearningPromptBar src/client/components/global/LearningSearchBox src/app/__tests__/tab-titles.test.ts`
- `npx eslint src/modules/landing/client/landing "src/app/(landing)"`
- Visual QA: the in-app browser pane throttles when hidden. Use headless Chrome over CDP at 1440 and 390, both with and without reduced motion.

### Known gaps
- LearningPromptBar still uses the old indigo styling, and its mobile toolbar clips "Paste text".
- `useMinWidth` defaults to desktop on SSR, so a brief desktop-layout flash is possible on mobile first paint.
- The 6 slice widths are duplicated in SmartSegments and PlayerShowcase (a candidate for a `SLICES` export in vocab).
