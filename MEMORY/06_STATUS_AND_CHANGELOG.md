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
- 2026-12-08 — Moved 29 feature dirs into 8 modules under `src/modules/`, added module CLAUDE.md, boundary lint (warn) and read-deny settings — verified by tsc + vitest
- 2026-12-08 — MEMORY bootstrapped by idiot-memory: numbered index, feature memories moved to module `MEMORY.md`, meta-issue/chat dumps archived
- 2026-12-08 — Merged PR 40 (notes sync reliability) into `src/modules/notes`; landing redesign merged then reverted on master (kept on `landing-redesign`; to bring it back, revert commit 53bdbdc5) — verified by tsc + vitest
- 2026-12-08 — Study rooms completion (branch `studyroom-complete`): shared permission matrix, owner step-down with successor selection, PRIVATE rooms with rotatable invite links (`room_admissions`, SQL `studyroom-private-invites.sql`, still to be applied), role-gated roster UI. Verified by tsc and vitest (studyroom + routes + messaging + client: 992 tests); not run live.
- 2026-12-08 — Study rooms live check against Neon: applied studyroom-schema-sync + membership-hardening + private-invites SQL; fixed studyroom realtime delivery FK (event id); scripts/studyroom/live-e2e.ts 30/30. Verified by tsc + vitest (1304 tests)
- 2026-12-08 — Realtime live: messaging worker now publishes via Centrifugo when CENTRIFUGO_API_URL+KEY are set (was always in-memory); infra/centrifugo config moved to v6 `channel.proxy`/`channel.namespaces` (old keys were ignored), proxy timeout 5s, undone.one origins. Verified localhost token→subscribe proxy→outbox→client delivery.
- 2026-12-18 — Cohort builder: `textJobStatus` now passes through a complete browser-built (deterministic) build that has no `cohort_text_jobs` rows instead of downgrading it to idle/queued; fixes READY_WITHOUT_COMPLETE_BUILD banner. Plan: plans/cohort-builder/2026-12-18-ready-without-complete-build-fix.md. Not yet deployed.
- 2026-12-18 — Cohort build lifecycle overhaul: single settle authority (`build-lifecycle.ts`), fingerprint-v2 (curation no longer invalidates builds), commit-time invariant assertion, retry requeues canceled jobs, deterministic current stage; new path-agnostic scenario suite `creation-scenarios.test.ts`. Plan: plans/cohort-builder/IdiotHandOffGuide-cohort-creation-overhaul.md.
- 2026-12-18: Cohort creation redesign (branch feat/creation-bean-redesign): 'Create my own' goes straight to discovery; canvas-first shell with floating Ask Undone sheet; editorial recommendations tiles, building cover, season shelves with generated thumbnails (public/images/creation), live stamp; scrapbook collage edges.
