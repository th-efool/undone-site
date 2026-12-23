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
- 2026-12-23: Landing: CoreFlip, PlayerShowcase and SmartSegments merged into one scroll story, `DayStorySection` (a day from desk to sofa, `/play` player in a thought cloud, a channel switch per moment). Art in `public/images/landing/day`.
- 2026-12-23: Landing below the day story rebuilt: WhyFeed, FlexibleOrder, EverydayMoments and CompoundingPayoff replaced by NothingCut, HardPart, Finished and Neighbours (`#community`); FAQ and closing redesigned. Art in `public/images/landing/after`.
- 2026-12-23: Landing copy after the film rewritten for a first-time visitor: one example, each section answers a question, product words explained or removed; FAQ and its JSON-LD match.
- 2026-12-23: Landing no longer reads as video-only: books, PDFs, articles and videos in the first frame and player (a page read aloud, an article), piece counts removed, and `#community` rebuilt around why friends help.
- 2026-12-23: Landing: NothingCut, HardPart and Finished replaced by Pile (first after the day story), GoodParts and Choosing, each opening on a shared problem and selling the experience; landing metadata and JSON-LD no longer describe the algorithm.
- 2026-12-23: Landing: film section and its player removed; the day story follows the hero. The film files stay in `public/videos`, unused.
- 2026-12-23: Landing hero rebuilt as "What’s your next rabbit hole?": four painted worlds (guitar, space, Egypt, sea), feed pieces falling out of the prompt box; collage hero, `LearningSearchBox` and `SuggestionPromptRow` removed.
- 2026-12-23: Landing has its own phone and upright tablet version (`Screens`, `Hand*` sections, `HandBar`): full-screen paintings, pieces that take over the screen, controls at the thumb; menu also on tablets. Spinner holds until section 1 is complete; the rest loads after.
- 2026-12-23: Landing loading screen redrawn as a night-blue rabbit hole: she falls inside the logo ring, which closes as section 1 really loads, then the page opens through the hole.
- 2026-12-23: Landing on phones: picking a topic no longer opens the keyboard (also on /home); one narrator spot, words before pictures, spoken words light up on the video or page; an empty box sends its example.
- 2026-12-23: Landing on phones: one swipe is one scene however hard it is, and missed story scenes play instead of being skipped; the loading ring closes at a steady speed; the browser bar takes the colour of the scene.
- 2026-12-23: Landing on a computer follows the wheel, trackpad and keys at once, carries each scene on at its own pace and settles on a finished picture (`pace/ride.ts`). The loading screen now holds the page still at its top (`data-page-held`).
- 2026-12-23: Landing day story: switching channel now shows its cause. She makes a wish, taps the button, the real `/play` menu fans out, she taps the matching channel and the piece opens out of it (computer and phone). Buttons play a scene at its own pace.
- 2026-12-23: Landing cinema section rebuilt as a scroll story (computer and phone): one lecture empties the hall before its good part, then the same lecture on Undone opens with it and questions pull up the rest. Slider, "long way" button and the grid of videos are gone.
- 2026-12-23: Landing friends section (`#community`) rebuilt as a scroll story: alone her light is off by Thursday; with friends (link, group chat, study room) every window is lit. It and the cinema now share `sections/Played.tsx`.
- 2026-12-23: Body doubling (`social` module, `/body-doubling`): learn next to friends, nudges, cheers, shared goals, streaks. Cohorts: invite links with a preview, live learners count, group chat after joining. Needs `prisma/sql/social/social-foundation.sql` before deploy.
- 2026-12-23: Body doubling is now a daily group photo: friends in colour once their day is done, in pencil until then. New: outfits, company and places, excuses, things left for each other, true or nonsense, past prints, sharing. New table `social_parcels`; rerun `social-foundation.sql` before a deploy.
