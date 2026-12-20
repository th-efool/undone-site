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
- 2026-12-18 — Reading mode: up-next moved to a top row, outline is a hover/focus slide-out, swipe (touch + trackpad horizontal) moves through the feed; fixed play hydration error, regular Lora, Wikipedia citation page ranges.
- 2026-12-18 — Video moments: a timed video now builds into 60-240 s moments (one lesson per segment, `groupVideoChunksIntoSegments`, titles from the segment's opening words); a single whole-video observation is cut at sentence ends; a moment's playback ends where the next starts and its duration is its own span. Player already honoured per-chunk start/end. Verified tsc + cohort-builder vitest (4 PDF tests fail only in a worktree without node_modules).
- 2026-12-18 — Video moments: a timed video now builds into 60-240 s moments (one lesson per segment via `groupVideoChunksIntoSegments`, titled from the segment's opening words); a single whole-video observation is cut at sentence ends; a moment's playback ends where the next starts and its duration is its own span. Player already honoured per-chunk start/end. Verified tsc + cohort-builder vitest (4 PDF tests fail only in a worktree without its own node_modules).
- 2026-12-19: cohort-builder: 88 gouache lesson thumbnails (8 per category; +12 each for ai and cse, +4 coursework-diagram thumbs per category) for 11 categories (ai, stats, business, design, humanities, photo, health, fitness, music, marketing, personal) under public/images/creation/thumbs/<cat>; SeasonShelves TOPIC_TAGS route goals to them.
- 2026-12-19: cohort-builder: old All set page deleted; new ReadyStageView (season cards, stats, See your feed / Ask Undone) is a real stop at journey step ready (no auto open_review). interaction.repo commit events now carry the committed snapshot so replay cannot revert the view to an older step. 8 real Spain thumbs replace the Italy/Morocco ones.
- 2026-12-19: cohort-builder: review details block rebuilt in cream (stages/CohortDetails.module.css; tab renamed Moments); desktop Ask Undone is a left-docked chat column that pushes the canvas; withSnapshotRefresh drops snapshots from commit events at or below the held revision so old cohorts no longer load on a stale step.
- 2026-12-19 cohort-builder: Launch and edit popups rebuilt from generated references (LaunchDialog with Just me / Everyone radios, ruled-paper EditDialog); BuilderDialog backdrop now portals to body so the header and chat pill sit under the dim layer.
- 2026-12-19 cohort-builder: review has one launch action (FeedShape 'Everything checks out' card with Go live, or the blocker with a fix link); header Publish and the inert Learn with friends row removed; season title sits on one line above larger polaroids; review content clears the edge art; pacing copy says moments, not lessons.
- 2026-12-19 cohort-builder: Recommendations has one Build my cohort action (builds from found sources, else from the goal) and an optional Join card only for an on-topic match (shares a 4+ letter word with the goal); Build mine tile removed. Building hides filler idea titles; Ready/Live/greeting primaries are navy; cleanSeasonTitle strips trailing dashes; Live title clamps.
- 2026-12-19 cohort-builder: search wait is a SearchingHero (shuffling cards, timed 3-step checklist, 'about 20 seconds') instead of a tiny chat bubble; Sources view restyled (centered 'Your sources' header, cream paste card, floating pill footer) and copy says 60–240 s moments, not lessons.
- 2026-12-19 cohort-builder: Build my cohort adds found videos with one add_youtube_source each, so they show as separate source cards instead of a fake playlist group.
- 2026-12-19: Sources page rebuilt to reference (one-line paste bar, compact status cards, full-width build bar); new sources/search edge art plus 7 spare edge sets in public/images/creation/ref-art (REF_ART_BANDS).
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
