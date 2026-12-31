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
- 2026-12-29: Notes: opening one note straight from another no longer shows the previous note's page under the new name, and closing the page during a switch no longer saves the old note's work into the new one.
- 2026-12-29: Notes: repeating tasks, steps and reminders, an Archive apart from Trash, favorites first, lesson captures as tiles. Cut and add marks show from further away; the top bar has one Share and one GitHub button.
- 2026-12-29: Notes: double-press inside the edge of a joined note to unstick it and drag it away; shorter notes widen where they are stuck on; widths click into line; Esc puts a drag back.
- 2026-12-29: The account menu is a card with my scene, streak and last seven days, then Your profile, Settings, Log out; on phones a sheet that follows the finger. Settings has Plan, Family and Claude & AI tools as sections of one page.
- 2026-12-29: Cohort management at `/cohort/manage`: overview, live lessons with a draft, details, teaching scores, people, roles, email invites, history with undo, archive and delete; the same through 13 Claude tools with keys that say what they may do.
- 2026-12-29: Undone MCP reworked: 12 notes tools for tiles, boards, tasks and study cards on one safe writer (tasks in the app’s format, no lost edits), tokens for one repository only, and a program the site serves itself for `npx`. Lines between linked notes show again.
- 2026-12-29: Boards rebuilt: Week and Table views, labels, steps, timer on a card, automations, repeats, templates, Trello import, exports, covers, custom fields, undo of everything, and a phone interface of its own with swipes and sheets. Working together on one board is only planned.
- 2026-12-29: Notes and boards feel physical: held things swing, can be thrown, and go to a bin that takes the place of the bar; shake a joined note loose, drag new things out of the bar, pages and boards coast. All of it is off with reduced motion.
- 2026-12-29: “Your Claude” is “Your AI” (`/cohort/manage/[id]/ai`): setups for 10 tools in `src/shared/lib/aiTools.ts`; Settings also shows Codex and VS Code. MCP answers in the client’s protocol version.
- 2026-12-29: Study rooms start with the seats the plan has, settings can’t go past it, cohort events don’t use up a plan’s rooms; `seed-dev` runs again.
- 2026-12-29: Boards: "Not now" until a day, exam days on labels, plan missed cards again, pull a length in Week, Look back, more filters, redo, steps into cards. Finished columns stand latest first. Phones carry the + to a place, change many cards. Readers of shared boards get Week, Table, Filter.
- 2026-12-30: Cohort management pages redone: lessons dragged by mouse or finger, several at once, with undo; the way through and eight weeks on the overview; one-click ratings; details written in place; person cards. See `src/modules/cohort/MEMORY.md`.
- 2026-12-30: Opening a note no longer breaks the page: `tsconfig.json` paths for `@undone/notes-board` no longer name the `.d.ts`, which the site build bundled as nothing (React #306); `scripts/tsconfig-paths.test.ts` keeps it so.
- 2026-12-30: Phones got their own Play (always sideways, tools beside the video), Home (ask first, then progress) and Explore (a globe to spin). On computers lessons follow the throw, cohort cards drag onto Active/Paused and the globe settles on a place.
- 2026-12-30: Social can be handled: chats and messages are lifted onto each other (new group, invite, answer, send on), rows, chats and sheets swipe on phones, figures get picked up, outfits flicked through, badges dragged into order and spun (`src/client/feel`).
- 2026-12-30: `/social` is creatures and bracelets instead of photos and outfits: partners, tap to nudge, a feed, XP and grades I to VII with frames and things to wear, one registry of pop-ups. Run `social-partners.sql` and `social-grades.sql` before a deploy. Facts are icon chips, not sentences. Words fit any hour ("done today", minutes left).
- 2026-12-30: /waitlist, /explore, /home and /auth open under a loading screen until their first view’s art and fonts are in (`LoadingScreen`, mark art with `data-essential`). Oversized art shrunk and some pictures re-encoded, about 197KB saved.
- 2026-12-30: Removed 127 pictures nothing loads (about 6.5 MB), with the unused scrapbook-piece layouts and spare ref-art bands. `images/cohorts/` stays: database rows may still name those covers.
- 2026-12-30: Home wears the look of the notes board. “How far you’ve come”: towers of this week’s pieces, your creature on top, each on a card with a ring for the season; in place of lesson lists and “Your cohorts”. One line leads to the cohorts somebody runs. Goal minutes are gone.
- 2026-12-30: `/social` redesigned in Soft Ivory & Royal Indigo Light + Midnight Lounge Dark (`social-theme.css`, `routeThemeConfig.ts` unlocked), with 1-click theme toggle, auto-folded `Quiet rooms`, faceted Search/Finder chips, Link Artefact Cards, hover quick-reacts, two-stop unread jump, and Today/Drawer polish.
- 2026-12-30: `/notes` & Kanban upgraded (`packages/notes-board/src/surfaces.ts`): 12 light/dark surfaces + custom hex, 7 zoomable SVG grids, per-notebook contrast-smart color/randomness rules (`NotebookStyleDialog`), card tints, top-right floating pill dock, and de-duplicated Share/Export/Backup menus.
- 2026-12-31: Deepened dark mode to Balanced Obsidian (`#07080a` canvas, `#101218` cards, `#eceae4` ink) across global tokens, `/social`, `/studyroom` lobby, `/home`, `/settings`, `/people`, and `/u`, with route unlocks, `ProfilePill`/`HomeHero`/lobby theme toggles, and Settings Appearance picker.
- 2026-12-31: `/notes` Library & Tasks upgraded: auto-increment unique names (`uniqueTitleInNotebook`), Studio Header + filter/sort/grid-list + schematic `NotePreview` + inline rename + batch bar, rebuilt `TasksPanel` with progress ring/tabs/chips, plus local-folder export & BYOS roadmap in `ConnectGitHubModal`.
- 2026-12-31: `/notes` BYOS cloud sync built end-to-end: Google Drive (15 GB `drive.file`), OneDrive (5 GB `AppFolder`), Dropbox (2 GB `AppFolder`), Box (10 GB), and persistent Local Folder sync with encrypted cookie OAuth routes, direct browser uploads, quota guard, and critical error alerts.
- 2026-12-31: `/notes` Cloud Sync modal & topbar trigger renamed from GitHub and redesigned in the light frosted paper-menu aesthetic of `/notes` (bottom sheet on phones, equal peer rows for GitHub, Google Drive, OneDrive, Dropbox, Box, Local Folder, and `.json` backup).
- 2026-12-31: Unified site-wide menus, right-click menus, popovers, dialogs, and sheets on adaptive `--ud-surface-*` tokens (`surfaces.css`, `PaperMenu`, `PaperSheet`, `Popover`, `/notes` + `packages/notes-board`, `UpgradePromptModal`, `Studyroom Sheet`, `PlayDock`, `ReadingMode`, `ShortcutsDialog`).
- 2026-12-31: Security hardening: fixed GitHub App reflected XSS & scoped tokens, hardened worker/Centrifugo/seed/DB guards, atomic rate limits, YouTube/link-preview/AI budget fixes, security headers + report-only CSP, AI bot blocks in `robots.ts`, and CSRF `Origin` checks.
- 2026-12-31: `/studyroom` lobby UX upgrade (`studyroom-ux-upgrade`): rhythm filter pills, timeline look-ahead buttons + peek pill + haptic ticks, phone thumb-reach bottom CTA + visible round rhythm + swipe hints, `/` search + clear filters, skeleton cards, and `tablist` arrow navigation.
- 2026-12-31: Perf Phase 1: added `@undone/notes-board/surfaces` subpath, scoped `MotionProvider`/`RealtimeProvider`, lazy-loaded `hls.js`, paused hidden collab polling, dropped eager mobile prefetches, bypassed `/_next/image` on local studyroom WebPs, pruned dead `public/` media, and moved `feed-req` throttle in-memory.
- 2026-12-31: Perf Phase 2: added user-scoped IndexedDB React Query persistence (`idbPersister.ts`), shared SHA-256 weak ETag 304 support (`jsonWithEtag`) on `/api/explore`, `/api/user/profile`, `/api/social/pulse`, `/api/studyroom/open`, and SW static/image caching in `push-sw.js` with idle registration.
- 2026-12-31: Perf Phase 3: upgraded `site.webmanifest` (`/home` + shortcuts), added SW core icon precaching + `WARM_ASSETS` + root icon immutable headers, cached cohort creator lookups in `/api/cohort/[id]/viewer`, added ETag 304 on user configs & social feed, and lazy-loaded `NotesDesktop` dialogs.
