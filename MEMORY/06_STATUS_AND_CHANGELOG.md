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
- 2026-12-23: New `/waitlist` page (email plus optional WhatsApp or text number) with a painted bedroom scene, `POST /api/waitlist` and table `waitlist_signups`. Run `prisma/sql/landing/waitlist-signups.sql` before deploying.

- 2026-12-23: Site address is `https://www.undone.one` everywhere (`undone.in` is not registered; support@undone.in mail links still need a real address). New link previews in `public/images/share/`, set through `SHARE_IMAGE` on every page.
- 2026-12-23: The waitlist has its own phone design (`WaitlistPhone`): notifications drop onto a bed floating on a painted sea, and signing up pulls the view back to show all of it. Form logic moved to `useSignup`, shared with `WaitlistWide`.
- 2026-12-24: Landing on phones: the friends building (`House`) and cinema (`Cinema`) fill the screen when the browser bar folds away. They were `100svh` tall, which left a dark strip below.
- 2026-12-23: Body doubling (`social` module, `/body-doubling`): learn next to friends, nudges, cheers, shared goals, streaks. Cohorts: invite links with a preview, live learners count, group chat after joining. Needs `prisma/sql/social/social-foundation.sql` before deploy.
- 2026-12-23: Body doubling is now a daily group photo: friends in colour once their day is done, in pencil until then. New: outfits, company and places, excuses, things left for each other, true or nonsense, past prints, sharing. New table `social_parcels`; rerun `social-foundation.sql` before a deploy.
- 2026-12-24: Landing page is always light, with no theme switch. Header and phone menu say "Join Waitlist" and open `/waitlist` instead of "Interested? Contact us".
- 2026-12-24: New landing loading screen: a 4 s zoom from her eye behind a magnifying glass through a sea and an eclipse into the page, skipped when the page is already on the device (`Hero/Curtain.tsx`, `pageOpen.ts`, `public/images/landing/open/`).
- 2026-12-24: New `/signups` page lists waitlist sign-ups and accounts behind `SIGNUPS_PASSWORD`, with a Live/Old database switch (`OLD_DATABASE_URL`). It stays shut until the password is set on Vercel.
- 2026-12-25: Doing something together (`/api/social/together`), Today (`/api/social/today`) and cards between friends in their chats. Ten minutes there count as the day. The player no longer shows company.
- 2026-12-25: Following, profiles with privacy, badges, people search and profile photos (`/api/people/**`). `Follow` is the truth, friends are two people who follow each other. New tables: run `social-follows-and-badges.sql` before a deploy. Usernames have more reserved names.
- 2026-12-25: New server side of messages (`/api/chat/**`): requests, groups with links, polls, voice, files, search, scheduled messages, polling sync. Dev chats in `prisma/seedChat.ts`. Run `messaging-chat.sql` before a deploy.
- 2026-12-25: Body doubling lives in `/social` (`social/shared/today`, `cards-ui`): today’s photo, a clock with friends, cards in chats, and a pill with my clock on every other page. `/body-doubling` leads there; one menu entry, Social. The friend in the player corner is gone.
- 2026-12-25: Old message pages and their routes are gone (`/api/{conversations,messages,attachments,community,blocks,reports}`). `/api/channels/[id]/messages` serves study rooms only, and only study rooms open the live connection. Changing my name or photo updates the menu at once.
- 2026-12-26: Home: cohorts have Active, Paused and Finished tabs with lesson progress; idea suggestions are gone. "Balanced" saves. A sign-in whose account is missing from the database moves to today's guest or is signed out (`auth/liveAccount.ts`).
- 2026-12-26: Cohort pages rebuilt: Questline, Events (study rooms with a time), Archives (real notes shared from `/notes`), Hall of Fame (champions, streaks, legends). Notes can be shared (`/notes/s/<id>`). Finale and clips removed. Run `prisma/sql/cohort/cohort-pages.sql` first.
- 2026-12-26: Study rooms rebuilt: five always-open rooms anyone can enter, panels and one dock, own room without a form, roles and hand-over; Social's shared clocks replaced by study rooms.
- 2026-12-26: Study rooms list redrawn: five floating islands with working clocks on paper, and other people’s rooms as windows that are lit when somebody is in.
- 2026-12-26: Asking first, everywhere: rooms, groups, cohorts, notes and accounts ask before they add, share or remove; run `prisma/sql/consent/account-followups.sql` before deploying.
- 2026-12-26: Social: on the shared guest account, tapping a friend (or Message on a profile) says why it cannot write and offers "Sign in", which signs the guest out first and comes back to that chat, or "See their page".
