# social — module memory

> Read on demand (not auto-loaded). Current truth only; update in the same turn as the code. Budget ≤ 300 lines.

## Hot Facts
- Applied by hand before a deploy, in this order: `social-foundation.sql`, `social-follows-and-badges.sql`, `social-partners.sql`, `social-grades.sql` (all in `prisma/sql/social/`, safe to run twice).
- Tables (`prisma/sql/social/social-foundation.sql`, applied by hand before a deploy): `SocialProfile`, `ActivityDay`, `Friendship`, `Nudge` (kind `NUDGE` or `CHEER`, one each a day per pair), `Pledge`, `PledgeMember`, `GemEntry`, `SocialEvent`, `Parcel` (kind `LEFT`, `CLAIM` or `OUTFIT`; one per sender, receiver, kind and `key`). `SocialEvent` holds what people pulled off: `STREAK`, `BIG_DAY`, `WON_BACK`, `FINISHED`, `PLEDGE`, `BRACELET`, `GRADE`, and `SEASON` (`{ cohortId, seasonId }`, only for the learner's own cohort page: never show it here or to friends).
- The app runs no timers against the database except the player's sign of life (`POST /api/social/sitting`, answers 204; takes `left[]`, pieces left early, along for the cohort module). Studying together happens in study rooms, which renew their own seats.
- The shared guest account takes part. Nobody becomes its friend without being asked, since many visitors use it at once.

## Rules (`shared/rules.ts`)
| Thing | Rule |
| :-- | :-- |
| Day | The learner's own calendar day, from the `tz` cookie, stored on their profile |
| Today's goal | 1, 3 (default) or 6 pieces, or the same in time (5 min each). What is left is always said in minutes (`rules.ts#minutesLeft`) |
| Missed days | Saved restores (hold 2, one per 5 extra pieces) cover them by themselves; otherwise the streak waits until midnight of the day you come back |
| Partners | `Friendship.partner*`: one asks, the other agrees, either takes it back without anybody being told. Only partners see each other on the stage and may nudge; friends who are not partners stay in the feed |
| Missing | A friend away for 5 days or more can get one hello (a nudge) a week, partner or not |
| Bracelet | 26 beads, one for every day both did since they are friends. Worked out by `bracelets.ts`, only the word is stored. `closing.ts` notices the last bead: a `BRACELET` moment and XP for both, one card in their chat |
| XP | `shared/grades.ts#XP`. A day is worth up to 16 (6 for pieces, 10 for the goal); the first 3 done days of a week get 10 more. Between friends: beside, high five given and got, a nudge that worked, a promise, a bracelet, each booked once as `GemEntry` `xp-*` with 0 gems |
| Grades | I to VII at 0, 50, 250, 800, 2,000, 4,500, 9,500 XP; after that a gold berry every 2,500. Never go back |
| Things to wear | `grades.ts#EARNED` says what brings each; `wears.ts` works out what somebody has, and `setLook` refuses the rest |
| Leaving something | One a day per friend, only when my own day is done. Opens when theirs is, or after a day. The notification never says what it is |
| True or nonsense | One claim a day per friend, from `shared/claims.ts`. The first guess counts |
| Excuse | Answers a nudge from the last 2 days. Always accepted |
| Winning it back | Twice the goal that day, for free, or 40 gems per missing restore. At most 3 missed days |
| Gems | Earned silently: goal 5, extra piece 1 (10 a day), study session 2, nudge that worked 5 each, shared goal kept 30, streak milestones 10 to 200. Never sold, never shown as a counter |
| Nudge / cheer | One a day per friend; nudge while they are not done; cheer once they are, or for something they pulled off lately. A new big moment lets the high five of that day count anew. The server picks from `shared/nudges.ts`. The only words of their own people can send go with something they leave (140 characters, not from the guest account or somebody with an active `UserRestriction`) |
| Finishing a cohort | Every published piece is done, compared by id (`cohort/server/progress/standing.ts`), not by count |
| Shared goal | Two people: minutes a day (5 of 7 days) or finishing a cohort together. Counted by itself |
| Privacy | Friends only, both agree. Blocks end it. What somebody learns is never sent to a friend: no lesson, video or cohort names |

## Doing something together, and today
- Contract: `shared/cards.ts` (`Running`, `TogetherAction`, `Today`, `GroupToday`, `SocialCard`). Routes: `/api/social/together`, `/api/social/today`, `/api/social/today/<chatId>`.
- `GET /api/social/me` (`server/me.ts`, `MyCard`) is what the account card shows: me, my look, streak, today's pieces and minutes, the last seven days.
- Studying together is a study room: Today and chats link to the always-open ones, and `today.ts` says which open, listed room a friend is in. `together.ts` only keeps `stay()` for old cards.
- The card kind `event` belongs to `studyroom` (`shared/events`): it only names a planned study room, and asks that module who comes.
- Nothing rings on the server: whoever asks first after `endsAt`, or the last one to finish, settles it once (`closedAt`). 10 minutes there make your day count without inventing pieces (`days.ts#showUp`, the day on which the tenth minute was full); friends who overlapped 5 minutes get a `SideBySide` day. Only `together.ts` writes `SideBySide`.
- `days.ts` is the one place that makes a day count, for pieces and for showing up.
- `cards.ts` puts nudges, high fives, presents, claims, promises and bracelets into the chat of the two, in the same transaction as the row, and changes them later. A card can be read by both, so it never says what a present is or whether a claim is true.
- In a group, people who keep their days to themselves are only counted, never named or counted as in.
- "Here" means a ping within `HERE_MS` (6 min, `sitting.ts`).

## Following, profiles and badges
- Tables (`prisma/sql/social/social-follows-and-badges.sql`): `Follow` is the truth (`acceptedAt` null: asked). A `Friendship` row exists exactly while both follow each other. Only `server/follows.ts` writes either, in one transaction with a lock per pair.
- Contract: `shared/people.ts` (ties, audiences, limits, shapes). Routes under `src/app/api/people` go through `respond.ts` (sign-in, guest, origin, rate limits, plain errors). Null from the server means "nobody there", which is also what a blocked person gets.
- `profile.ts` leaves hidden parts out on the server and names them in `hidden`. `?as=` shows the owner their page as others get it. Pages open by username or id, so `names.ts` never lets anybody claim an id.
- Friends count like anybody else in `privacy.days`: with “Only me” they are on no stage, no in/out and no streak, and cannot be nudged or cheered. `people: 'me'` also hides the friends two people share.
- `privacy.findable: false` (same JSON, `readFindable`) keeps somebody out of name search and suggestions, except for friends and by the exact username.
- Limits: 60 friends (both sides, checked whenever a friendship forms), 3 questions a month to the same person, 3 promises asked of one friend a day, 50 requests waiting, 50 follows a day (friend links count too), 10 reports an hour, 30 photos a day. The shared guest account can look but not act.
- Unfollowing, removing, declining and blocking never tell anybody.
- Badges: `shared/badges.ts` lists them; `server/badges.ts` works them out from what happened, after the answer and on the owner's own page. Tiers only go up.
- Photos: GridFS bucket `people_photos`, a square JPEG or WebP of 64 to 1024 px, at most 600 KB, cropped in the browser. The address never changes, so it is cached for good; a new photo has a new address.
- Raw SQL with a piece in it goes in whole; see "Raw queries with nested fragments" in `MEMORY/05_BUILD_TEST_AND_GOTCHAS.md`.

## What can be held
- On the stage: me onto somebody (or them onto me) does what a tap does; a partner carried to the foot goes back to the friends (Undo); a friend carried up is asked. `today/lift.ts` starts all of them. A nudge waits a few seconds in the tray and can be taken back (Undo or Escape). A hand on a creature shows that it can be tapped; right-click has everything else. The friends stay right under the stage: on a phone they could not be carried up otherwise.
- Badges on my own page are put in order by dragging (`ProfileParts.tsx#frontOrder`). Only the first `LIMITS.pinned` have an order of their own, so further back means off the front.

## What the page brings up by itself (`shared/moments/`)
- `registry.ts` holds every kind: when it applies, in which words, what its buttons do. `engine.ts#pick` chooses at most one, in the browser, from Today and the first page of the feed. No request is made for it.
- Large ones: one a visit, 4 hours apart, 3 a day, 20 hours after two in a row were closed. Most become a line at the foot of the page when a paper would be too much. Closed ones wait 2, 5, 12, then 30 days. Things that ask for something wait 6 seconds, and nothing comes while somebody types, drags or has a sheet open.
- `memory.ts`: what was said, in `localStorage` (`undone_moments:<id>`) and in `SocialProfile.prompts`. It travels in the header `x-social-memory` of the next Today request, only when something changed. The server cleans and merges it.
- "Rarely" in the streak sheet leaves only what comes from a person or is an achievement (base 80 and up).

## Reaching people
- `people.ts#tell` writes a notification (`scopeType: 'social'`) and sends web push. The menu dot reads `/api/social/pulse`: unread chats, follow requests, group invitations and offers, people at the door of my groups, and unread notes.
- `GET /api/social/today` brings `news`: notes that nothing on the page shows. `shared/today/useNews.ts` says them as toasts and only then marks them read (`read` with their ids). Everything else is read by opening the page.
- Reports are only stored (`UserReport`, `MessageReport`); nobody is told and there is no page for them, so the words never promise a look.
- `/api/internal/social/evening` (Vercel cron, `CRON_SECRET`) reminds people whose streak or shared goal is still open. Push needs `NEXT_PUBLIC_VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT`; without them everything else works.
