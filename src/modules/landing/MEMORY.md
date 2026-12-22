# landing — module memory

> Read on demand (not auto-loaded). Current truth only; update in the same turn as the code. Budget ≤ 300 lines.

## Landing investor film storage

- `.gitattributes`: exact `public/videos/undone-investor-film.mp4` and `public/videos/hls/*.ts` overrides disable filter/diff/merge/text; these assets belong to normal Git, not LFS. Other LFS rules remain.
- `public/videos/undone-investor-film.mp4`: current working tree asset is H.264/AAC, 14,264,660 bytes, 1920x1080 at 60 fps, 62.416667 seconds (CRF 22 encode). `public/videos/hls/explainer.m3u8` references 16 matching segments totaling 15,102,869 bytes.
- `src/modules/landing/client/landing/VideoExplainer/`: existing player still uses original URLs. Source files and playback logic are unchanged by the storage migration.
- Playback policy: section 2 waits for a user play action and starts audible. Do not restore muted scroll autoplay: browsers block audible autoplay and the old fallback silently muted playback.
- Phones (max-width 768px): the film is a plain 16:9 card on the page (no 300vh scroll stage) over `/images/hero-poster.webp`; it still loads and plays only on tap. Sections take their accents from `--lp-accent`, `--lp-accent-soft`, `--lp-line`, `--lp-tint`, set in `src/app/(landing)/page.module.css`; the purple fallbacks in the section CSS are the desktop values.
- Transfer policy: HLS.js may fetch the small VOD manifest on mount, but `autoStartLoad: false` prevents segment downloads until the user presses Play; the play action starts segment loading. The media element uses `preload="none"`, including for native HLS and the MP4 fallback. HLS fatal fallback only calls `load()` after playback was requested.
- Migration verification: all 22 staged blob sizes and SHA-256 hashes match their original LFS declarations. Commit/deploy is required to publish the actual bytes; old history retains LFS pointers.
- `plans/architecture-and-refactor/landing-investor-film-IdiotHandOffGuide.md`: S0 storage conversion applied locally; S1–S5 build guard, versioned output and release verification remain proposed, not implemented.

## The day story (section after the film)

- `sections/DayStorySection/`: one pinned section (540vh, 500vh upright) that replaced CoreFlip, PlayerShowcase and SmartSegments. Ids `how-it-works` and `player-showcase` are kept for menu and footer links.
- `story.ts` holds the script: five scenes, 20 parts adding up to 2h 14m, and `frameAt(p)`. Everything on screen is painted from scroll progress by `paint`, so words, room, clip and lit part cannot disagree. Change times and copy there; `__tests__/story.test.ts` guards the sums.
- The woman and her words hold still while each room's wall wipes past them. A swipe on the player moves the same day. `--u` is one pixel of the 1440x900 design (390x780 when upright): size everything with it.
- `FeedPlayer` copies the look of `/play`. If the real player's layout changes, update it here too.
- Art is in `public/images/landing/day/`: `her-*` (cut-outs, one scale), `place-*` (rooms; the bus windows are see-through and `explore/world/town.webp` rolls behind them), `clip-*` (photographic, so the player reads as real video).
- Reduced motion: no pinning and no sliding; the moment buttons and two arrows change a still scene.
