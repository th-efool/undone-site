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
- 2026-12-26: Landing hero rebuilt: playlists, videos, articles and PDFs cut into pieces, and three mood pictures that swap the piece in a wide player like `/play`; the type box and its four worlds are gone. The day story keeps the coffee queue and the walk home.
- 2026-12-27: Removed the made-up 4.9/1280 aggregateRating from the landing structured data (page and layout). Add one back only from real reviews.
- 2026-12-27: The landing hero tells its story by itself (`Hero/useStory.ts`): four pictures are cut, played piece by piece through a day and come back finished, in 28 s. Fourth mood (bored), a pause button, a still picture for reduced motion.
- 2026-12-27: The day story opens one thing at a time (headline, book, video, tabs, then “Too much.”) with a capped scroll speed, so its first words can be read. The labelled pile and the `gap-*` pictures are gone.
- 2026-12-27: The rooftop night sky tells one thing at a time (`skyAt` in `pile.ts`): the line, each thing as she left it, then each one finished, with time to read both. One `NightSky` for all screens; `HandPile` is gone.
- 2026-12-27: The long-video section on the landing page now tells how you know your best friend: in bits, out of order, nobody keeping track (`friendAt` in `story.ts`), then the same in the real feed, until the video is finished. The lecture hall and its pictures are gone.
- 2026-12-27: The rooftop on the landing page is shorter: after the talk, the article, book and guitar are shown and finished together (`turnOf` in `pile.ts`). The tired cat’s wall in the hero is evening blue instead of green.
- 2026-12-27: Landing: the start of the day story, up to "Too much.", scrolls faster on a computer and the headline gives way sooner on a phone. Everything after it keeps its pace.
- 2026-12-27: The choosing section on the landing page keeps its circling windows: the feed rules them out reason by reason until one is left, which opens into the player as it is on /play. A scroll-told version lasted a day.
- 2026-12-27: On a phone the landing page waits for its stories: a swipe during a scene finishes it, the next one moves on, and a section that is off the screen stops playing.
- 2026-12-27: The friends section on the landing page is one screen instead of a seven-stop story, about what friends do here: nudge each other, keep a goal together, find people on the same thing, read the notes of who finished. Never about sharing pieces.
- 2026-12-27: On the landing page a bar with "Join Waitlist", "Top" and the menu comes back with any small scroll up, on phones and computers, and stays until you scroll down. Phones no longer show "Sign in" there.
- 2026-12-27: Landing page stutters less on slow phones: nothing animates off screen any more, the cohort row stops when it is out of sight, and the night sky and best friend scenes only update the parts that move. They look the same.
- 2026-12-27: SEO pass: false ratings and search data removed from the landing page; public cohorts now get title, description, keywords and share picture from their real lessons (`cohort/server/cohort/cohort-seo-text.ts`); empty cohorts noindex.
- 2026-12-27: Hero: the tired scene is new art, a moonlit window over a sleeping town, its button picture blue instead of teal; the invented participant counts are gone from the cohort cards under it.
- 2026-12-28: On Home the hill and the milestone board no longer stretch with the right-hand column; "Your cohorts" sits right under them.
- 2026-12-28: Pictures, sound and video pasted into a note no longer vanish when it is opened again; ones already blanked come back on opening if their data is still on the device.
- 2026-12-28: The player's camera, pen, mic and bookmark save into Notes, one notebook per cohort, and organise themselves by the notebook's settings (`src/modules/notes/shared/capture`). Videos opened at a given second no longer jump back to it.
