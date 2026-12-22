# Undone — Status & Changelog

## 1. Current Status
- **Phase**: modular layout and notes-sync refactor (PR 40) on `master`. Landing redesign ("A Day, Undone") lives on branch `landing-redesign`, already ported to the module layout; master keeps the old landing page.
- **Last verified**: 2026-12-08: `tsc` clean. Vitest has no new failures vs baseline (5 files known failing, see 05 §2).
- **Known broken / blocked**: ~45 cross-module boundary warnings; notes-sync refactor in progress (`plans/notes-sync/`).
- **Next up**: clear boundary warnings module by module, then flip the rule to `error`.

## 2. Milestones
- [x] Feature code grouped into `src/modules/*` with per-module docs
- [ ] Zero cross-module boundary warnings
- [ ] Notes reliability refactor (Phase 1B+)

## 3. Changelog
<!-- 1 line each, ≤300 chars, newest last, keep 30. Overflow → archive/CHANGELOG_ARCHIVE.md -->
- 2026-12-19: Launch dialog: visibility is a segmented switch with one caption line, app-sized sans buttons, and a bottom sheet on phones.
- 2026-12-19: Source cards: one icon-led meta line per type (YouTube/PDF/article/notes/code/guide), preview tiles (handwritten notes, site host, PDF sheet), playlist count rail instead of repeated text, URLs never shown as titles; launch stats fit 360px.
- 2026-12-19: Every cohort topic now gets reference-style edge art (topic-studio for creative topics, topic-learn otherwise); scattered-pieces fallback removed. Plan: plans/cohort-builder/2026-12-19-information-display.md.
- 2026-12-19: Information display pass (plan 2026-12-19-information-display): season chips + duration strips + icon launch checks + pacing chips (review), icon stepper + chip row (search/recs), segmented pipeline + skeletons, icon stats, big-number live. Moment length estimated at 150 s until lessons carry durations.
- 2026-12-19: Credentials sign-in throws CredentialsSignin code 'unavailable' when the DB fails; the auth form shows 'Sign-in is unavailable right now' instead of blaming guest sign-in.
- 2026-12-19: Auth page redesigned from generated ref: 'Finish what you start' story (playlist → moments → together) + single card form (email/password only; unused age/gender and optional name/username fields dropped; Google/Apple marked Soon); phones get native full-width provider buttons.
- 2026-12-19: Auth story is now hand-built HTML (sources incl. playlist/book/PDF → animated Undone feed → together circle); provider tiles show just the name. Dev DB profiles: npm run db -- list|save|use <name> (profiles in gitignored .env.db/).
- 2026-12-19: Dev DB moved to Neon project bold-sky-11861982 (neon init; neon.ts + @neon/config/@neon/env added). Schema created with prisma db push + prisma/sql/*; DIRECT_URL = Neon's DATABASE_URL_UNPOOLED. Old DB kept as db profile neon-old.
- 2026-12-19: Auth story scene redrawn on a 960x440 board matching ref A (playlist, Atomic Hobbits book, podcast; landscape phone showing the real /play layout; friends circle).
- 2026-12-19: `npm run db:seed-dev` (prisma/seed.ts rewritten: dev_-prefixed guest/learner/cohort data with real YouTube moments), `npm run db:pull` + docker-compose.yml local Postgres copy (profile `local`), interaction worker idle poll backs off 200 ms→5 s (Neon quota; plans/architecture-and-refactor/2026-12-19-neon-quota.md).
- 2026-12-19: Release now writes a workspace.committed event with the new snapshot (was cohort.released with none), so open builder tabs move to Live after publishing instead of hanging on the launch dialog.
- 2026-12-19: Builder view switcher reduced to one Ask Undone button (hidden while chat is open; round icon button on phones); goal-only builds fail because the Gemini key's project has no API access (billing).
- 2026-12-19: Cohort creation responsive pass: Ask Undone pill bottom-right with chat icon; stages reserve the side-art margins (19vw) from 821px; Live summary drops to a slim strip below cards under 1560px; Building stacks under 1500px with one stepper and an opaque sticky footer; Ready cards shrink; tablet review preview capped and season labels stacked; phone source titles visible again.
- 2026-12-19: Review screen: season shelves stack name above strip at all desktop widths; narrower phone preview and one-line headline on laptops.
- 2026-12-19: Responsive pass 2: home hero header compacts (no text nav <900px, smaller brand <640px, Dashboard link hidden <480px); Ask Undone is a bottom sheet up to 820px; side-art margins apply only while the chat is closed.

- 2026-12-20: Neon 100-DAU budget: feed catalog fingerprint cache, dev worker off against Neon unless INTERACTION_WORKER=1, hidden-tab pause for conversation list and roster polls (plans/architecture-and-refactor/2026-12-20-neon-100dau-handoff.md).
- 2026-12-20: Neon 100-DAU assessment patches: consolidated feedCatalog onto BoundedMemoryCache (50 entries, wired to invalidateFeedCatalogCache), added visibilitychange refresh handlers, dev.mjs log/env fixes, and cache/visibility unit tests.
- 2026-12-20: Home hero collage keeps its original pieces and silhouette; its photos are now navy etching art (public/images/home/*.webp), text scraps removed (kraft list, notes, disciplines, collect/repeat, banner text), and new lower pieces (telescope, compass, tile scraps) carry the art down past the prompt cards.
- 2026-12-22: Mobile redesign of every user-facing page (`src/client/mobile/screens`, module phone rules, new bottom nav, `useExperience` rewrite). Also: avatar hosts allowed in next/image, chat realtime loop and direct-link crash fixed, sign-in privacy link, seek position held while buffering.
- 2026-12-22: Private cohorts no longer 500 in production (cohort route is `force-dynamic`, data still cached); boards with cards save (`kanban.adapter.ts`); phone notes sync and drawings land in the right workspace; icon-only 50px dock; cream chat restyle; not-found page.
- 2026-12-22: Kanban board has its own renderer (SVAR removed): column tabs and snap paging on phones, Enter-to-add, live-saving card sheet/panel, touch and mouse drag, column move/delete with Undo. Notes save the pending edit when the page closes or goes to the background.
- 2026-12-22: Study Rooms redesigned: seven engraved scenes, a lobby that leads with one live room or a private solo room, a timer-first room with one dock and one sheet system. New rooms keep their scene and sound, members can play room sound, fake controls removed.
- 2026-12-22: `/explore` rebuilt as the world map (globe, running train and town billboards carrying `CohortTile` cards, stamps, capsule machine, shelf, live search) from real public cohorts only; mock catalogue, mobile Explore and shell warmup removed; publishing expires `explore-catalog`.
- 2026-12-22: Cohort page creator photo, learner photos and cover load directly (`unoptimized`), so photo hosts missing from `next.config` (Google, sample avatars) no longer crash the page in dev.
- 2026-12-22: Explore covers show whole video stills instead of cropped portrait art; learners without photos get app avatars; new SideQuests Ferris wheel prefills the home prompt; `<html data-scroll-behavior>` so page changes reliably start at the top.
- 2026-12-22: Explore's shelf replaced by "Fall into something": random public moments on a gallery wall (`Gallery`, `useMoments`), a `/play`-style player in the middle and cohort details on the frames beside it, saving nothing. `/api/explore` also returns `bites`.
- 2026-12-22: Explore's stamp wall replaced by "Fill your suitcase": one label per topic, earned by finishing a cohort in it (`GET /api/explore/suitcase`, `loadTrips`, same completion rule as Home). Stamp shapes, topic tabs and sorting removed.
- 2026-12-22: Notes on PC redesigned: one sidebar with search and notebook tree, a library page with paper previews, tasks panel, own menus and dialogs, trash with Undo, warm black drawing editor. Duplicate and Undo now keep drawings. Code in `notes/desktop`.
- 2026-12-22: `/home` rebuilt as one responsive page: progress hill, "How far you've come" by season and lesson (3 most recent cohorts), six-card "Your cohorts" with Show all, search and Finished; new `progress` payload (`homeProgress.ts`). `HomeDesktop`, `HomeMobile`, `HomeStreakWidget` removed.
- 2026-12-23: Home's progress hill and milestone card now vary: 9 animated scenes, 5 boards, seasonal weather and special days, picked by `pickLook` from the payload (`progress` gained `now` and `lastLearnedAt`).
- 2026-12-23: Landing: CoreFlip, PlayerShowcase and SmartSegments merged into one scroll story, `DayStorySection` (a day from desk to sofa, `/play` player in a thought cloud, 2h 14m video split into 20 parts). Art in `public/images/landing/day`.
