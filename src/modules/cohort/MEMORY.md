# cohort — module memory

> Read on demand (not auto-loaded). Current truth only; update in the same turn as the code. Budget ≤ 300 lines.

## Who gets in, and joining

- `PUBLIC`: listed, anybody joins. `PRIVATE`: only its creator. `INVITE_ONLY`: whoever has `/invite/<code>`. Making the link (`server/cohort/inviteLink.service.ts`) turns a private cohort invite-only; turning it off makes it private again and keeps everybody who is in. Only creators and moderators ever receive the code. A new link ends after 30 days (`inviteExpiresAt`; null on older ones: never), and whoever made the cohort gets a note when somebody comes in with it.
- `/invite/<code>` shows the whole path, signed in or not, but no pieces. `POST /api/cohort/<id>/join` takes the code; `enrolment.service.ts#enrolLearner` adds the member and refreshes the cached learners count at once.
- After joining, `JoinedDialog` says who is in there and opens two doors: the first piece and the group chat (`/message?community=<cohortId>`). Publishing creates that chat (`delivery.adapter.ts`).

## The cohort's pages

- `src/app/(dashboard)/cohort/[cohortId]/layout.tsx` draws the header and tabs (`client/cohort/CohortFrame.tsx`) for `overview` (Questline, the canonical address; `questline` redirects), `events`, `archives` and `hall-of-fame`. One responsive page, always light, same look as Home. Visitors get the path, About and one Join button, no tabs.
- The public part is on the server (`public-cohort.ts`, `visible-cohort.ts`); everything personal comes from `GET /api/cohort/<id>/viewer` (`CohortViewer` in `shared/page.ts`): role, standing, and the numbers in the tabs.
- There is no "Continue" or "Next lesson" button anywhere, and nothing is said twice. Every number says what it is for: "Most saved notes", "6 saves", "19 day streak".
- Covers stand whole: 16:9 for video stills, 4:5 for painted ones. Long titles stop after two lines (three on phones).
- Events belong to `studyroom/shared/events`, Archives to `notes/shared/archives`. Both call `invalidateQueries(['cohort-viewer', id])` when a tab's number changes.
- Hall of Fame (`GET /api/cohort/<id>/hall`, `server/hall/`): members only, not the shared guest. Explorers = learning time, Sages = saves of notes shared here, Guides = positive reactions to replies in the cohort chat, Consistency = the real streak from `SocialProfile`, Weekly hero = most time gained on last week. A category needs five members and three people with something to show, and shows the top three, or the top two of exactly three, so never who is last. The board is cached for an hour as ids and numbers; people, blocks and privacy are asked anew. Time, streak, Weekly hero and Legends follow "My last four weeks" for the viewer (`maySee`): by default only people who follow somebody see them there.
- Tables: `prisma/sql/cohort/cohort-pages.sql` (`room_going`, `shared_notes` and its two sides, event times on study rooms). Run it before deploying: the viewer route reads them.

## Managing a cohort (`/cohort/manage/**`)
Who may do what, drafts, history and AI: `plans/cohort-builder/2026-12-29-cohort-management.md`. How the pages feel: `2026-12-30-cohort-management-pages.md`.
- **Lessons**: `useLift` is the drag for mouse and touch (hold 250 ms). It reads `data-lift`, `data-row`, `data-season`, `data-still` and the page draws the list as it would be. Several at once are `moveSteps`, one step each. `backSteps` makes Undo; it is null for added and deleted things, because the draft doesn’t keep them.
- **Menus in a clickable row**: a pick in `PaperMenu` bubbles through React to the row. Check `currentTarget.contains(target)` first.
- **Numbers**: `states` counts private people apart, by the same rule as `listPeople`. `weeks` comes from `completedAt`, which never changes, not from `lastWatchedAt`.
- **Feed**: stars and switches wait 2 s and go out as one change (`useQuick`). Scores and words go with Save.
- **Phone**: `.acts` of `Top` sit in the bar, so a button there needs an icon and its text in a `<span>` (`Act`).

- **Way in from Home**: `shared/door/` (`CohortDoor`, `useDoor`), fed by `readMine` → `doorOf`. Home draws nothing for people who run nothing, and never waits more than 1.2 s for it. One thing waiting: its words lead straight there. Several: only how many. Nothing: how many people learned, from five on (`ENOUGH`). Coming back from managing asks again (`['manage','mine']`), so what was dealt with is gone.
- **What waits** (`readMine`, field `waiting`) is said only to whoever may do it; for AI requests `DECIDES` in `shared/manage.ts` is that rule, for the list and for `requests.ts`.
- Three new ideas for the list were compared with the cards on 2026-12-30; the cards won, so the list was repaired, not replaced. Above six cohorts the rows are smaller.

## Search and link previews of a public cohort

- `server/cohort/cohort-seo-text.ts#describeCohort` writes the title (≤51), description (≤160, ending "N lessons, about X. Free on Undone."), keywords and lesson list from what the page shows, on every serve, so old and edited cohorts need no backfill. The `creationSettings.seo` stored at publish is not read. The creator's words lead when they are their own (not the builder's stock sentence); otherwise the lesson names do.
- `cohort-seo-render.ts` turns that into metadata and Course + BreadcrumbList JSON-LD: no ratings, no FAQ (the page has none). A cohort with no lessons is noindex and left out of the sitemap.
- Share picture: the creator's cover, else the video still (checked, `hqdefault` when there is no `maxresdefault`), else Undone's. Painted covers are portrait and are not used.
- `/cohort/<id>` permanently redirects to `overview`. Every lesson is in the HTML, folded seasons too.
- A new rule for this text gets a case in `__tests__/cohort-seo-text.test.ts`.

## What is stored about watching

- `UserChunkProgress`: `watchedSeconds` is the piece's length once it is finished (Home's totals rely on it). The honest numbers are beside it: `sec` (real seconds played, or a reading visible), `pos` (furthest second), `back` (seeks back of 5 s or more), `backAt` (where the latest landed), `tap` (finished by hand). `completedAt` is never rewritten. `sec`, and the seconds counted for the day, never add up to more than an hour in the last hour (`timeLeft`); the finish itself always counts.
- `POST /api/progress/chunk` takes `sec`, `pos`, `back`, `backAt`, `tap` (optional, clamped, never a reason to refuse) and answers `{ success, progress, day, ended }`. `ended` is `{ seasonId?, cohort? }` when this finish completed a season or the cohort for the first time, else null. Of two finishes at the same moment only one is the first.
- The shared guest account saves nothing: a finish is answered as done and not kept, saved rows are not read for it, and leaving, pausing and settings are refused (feed tuning stays on the device).
- Pieces left after 3 s or more ride along with the player's ping as `left[]` (max 20, `social/shared/today/left.ts`), never as a request of their own. Saved after the answer as `IN_PROGRESS`, or `SKIPPED` under 10 s of a piece longer than 30 s. Never for the shared guest account, never over a finished piece.
- `server/progress/standing.ts#cohortStanding(userId, cohortId)` (type in `shared/standing.ts`) says how far somebody is: published lessons only, ids only. `pieces.ts` holds the SQL; `findPieces` repeats `accessibleCohortWhere`, so change both together (`standing.test.ts` compares them).
- `/play?chunk=<id>&t=<seconds>` starts that piece at that second, once; without `t`, a feed item's `resumeAt` does. The URL moves the player once, then the learner is free.

## Play playback & screen architecture

- `src/app/(dashboard)/play/page.tsx`: Route entry for `/play`. Parses feed query parameters (`cohortId`, `lessonId`, `chunkId`, `channel`), mounts `FeedProvider`, delegates conditionally to `PlayScreen` (desktop) and `PlayMobile` (mobile viewports).
- `src/modules/cohort/client/play/PlayDesktop.tsx`: Desktop visual composition matching the cinematic reference. Near-black `#08090C` canvas, top feed-position indicator capsules, top metadata row with honest course/episode indicator, centered media surface with restrained corners, edge previews for previous/next items, left navigation rail, right learning-tools rail, and detached bottom dock.
- `src/modules/cohort/client/play/hooks/usePlayback.ts`: Shared playback engine. Manages exact index navigation (`goToIndex`), chunk start/end normalization, per-channel abort controller lifecycle to prevent nested update depth recursion loops, provider control adapters (HTML5 `<video>` and YouTube iframe), volume and mute restore, playback speed capabilities, boundary enforcement (pausing HTML5 video at `endSecs`), and bounded POST exclusion continuation protocol with `servedChunkIds: string[]` (max 5,000 items) replacing fragile offset pagination. Pre-fetches continuation when queue falls below 3 items.
- Selection Priority & Replay: Explicit `requestedChunkId` parameters are identified before frontier/completion filtering, added to candidate chunks even if completed, and structurally placed at index 0 in the interleaver. Revival fallback is removed; empty feeds are truthfully returned when no authorized content is eligible.
- Completion Persistence & Acknowledgment: Optimistic progress updates validate that server response contains `{ success: true, progress: { chunkId, status: 'COMPLETED' } }`. On HTTP failure or malformed payload, optimistic progress is immediately rolled back and surfaced to the UI.
- Canonical Cache & Preferences: Persisted caches are versioned under `sidequest_feed_cache_v2:` with explicit selection change invalidation. User channel preferences are stored and hydrated under user-scoped canonical document `sidequest_channel_config_v2:<userId>` with serialized 500ms debounced saves and `keepalive: true` unmount flushing via `homeStorageAdapter`.
- `src/client/mobile/screens/Play/PlayMobile.tsx`: phone player, always sideways. An upright phone gets the whole frame turned by CSS (`utils/frame.ts`: `spot`/`across` turn finger places; full screen and orientation lock are tried on the first touch, the app locks natively). `Rail` keeps the capture tools beside the video, `TopLine` is the computer's header (both read `playMeta`), queue/channels/appearance are a `SidePanel` the video moves over for. Up/down throws between moments, double tap 10 s, hold 2x, tap for controls. Writing on an upright phone stands the frame up: video on top, note below (`data-writing`). `usePlayback` holds a seek target (`pendingSeekRef`) while YouTube buffers.
- Scope Boundaries: Notes, annotations, capture, microphone, report submission, and captions are strictly deferred. Visual controls are rendered in place with `aria-disabled="true"` and explanatory tooltips ("coming later"). No notes APIs, autosave, annotation synchronization, or database schemas are modified.
- Checks: `npx vitest run src/modules/cohort/client/play/hooks/ src/app/api/feed/ src/modules/feed-home/server/feed/ src/modules/cohort/server/progress/ src/app/api/progress/chunk/`; `npx tsc --noEmit --incremental false`.
- Reading items (`item.content`, non-video): desktop `PlayDesktop` swaps the video header/stage/dock/rail for `components/ReadingMode` (Figma "Undone · Player reading mode", option C2): lesson outline (sections seen this session; completed ones leave the feed so they are remembered locally) | full-height article column | "Up next in your feed" queue (next 3 items, any cohort/media), slim scroll-progress line, reading dock (prev, Listen = browser speechSynthesis via `hooks/useReadAloud` with block highlight + rate, Aa menu = size/theme Dark|Paper|Light via `hooks/useReadingPrefs` in localStorage `undone_reading_prefs_v1`, bookmark, Complete & next). Outline then queue hide below 1180/900px. `ReadingSurface.tsx` exports `readingTitle`, `articleBlocks`, `ReadingArticle` and theme classes, plus the compact mobile `ReadingSurface`. Text comes from `cohort-builder/shared/cohort-builder/reading-format.ts` (inert blocks, citations stripped). `use1DGesture` ignores pointer drags on `[data-reading-scroll]` and sends Space/arrows/Page keys to it. New launches get heading-based chunk titles from `delivery.ts#readingChunkTitle`.

## Player tools
- The rail (`PlayToolsRail`), the reading dock and the phone's options sheet all run the `tools` from `hooks/usePlayCapture.ts`. Keys: `S` picture, `N` write, `V` voice, `B` bookmark. The capture itself belongs to notes (`src/modules/notes/shared/capture`).
- `playback.goToMoment(chunkId, second)` goes to a second of a piece in the queue and returns false when it is not there. `registerVideoElement` runs on every render, so it moves a video to its start only once per element and piece.
- Bookmarks are still marked in `sidequest_bookmark_<chunkId>`; with an account they are also kept in Notes.
