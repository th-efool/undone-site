# Module: social

You and your friends as small creatures. Whoever did their day is awake, everybody else sleeps. Friends who chose each other (partners) stand on the stage, nudge each other and make a bracelet, one bead for every day both did. Around it: a feed, grades, promises, things left for each other, streaks.

Work from this folder: `cd src/modules/social && claude`. Stay inside it unless a task names another path.
Deeper notes (read on demand, keep current): `./MEMORY.md`.

## Layout
- `client/`: `people/` (profiles, finding people) and `FriendInvite` (`/friend/<code>`)
- `server/`: `load` (the dot on the menu, friend links), `actions` (everything people do), `together` (evenings next to a friend), `today` (the front of /social and of groups), `partners`, `bracelets` (beads, worked out), `closing` (a finished bracelet), `feed`, `wears` (what somebody may wear), `cards` (what happens between friends, as cards in their chat), `days` (streaks, what makes a day count), `activity` (finished pieces), `sitting` (who is in the player), `evening` (reminders), `people`, `follows` (the only writer of follows and friendships), `profile` (pages, lists, search, settings), `badges`, `photos`
- `shared/`: `contracts`, `rules` (pure), `look` (shapes, colours, things to wear), `creature/` (drawings and frames), `bracelet` + `bracelet/`, `partners`, `grades` (XP, grades, what they bring), `moments/` (what the page brings up by itself), `stage` (headline), `claims` (true or nonsense), `nudges` (every line we write), `cards` (contract of cards and Today), `today/` (the page)

## Entry points outside this folder (Next.js requires routes in src/app)
- `/social` itself is `messaging`'s page. `src/app/(dashboard)/body-doubling` (only leads there), `src/app/friend/**`, `src/app/invite/**`
- `src/app/api/people/**`, `src/app/api/social/**`, `src/app/api/internal/social/evening`

## Depends on
- cohort/shared
- Platform (shared by all modules): `src/server/infrastructure`, `src/client/components`, `src/shared/lib`, `src/shared/api`, `prisma/`.

## Design rules (the owner's, not negotiable)
- The page is about friends, and cute. Undone is not a course app: never show which lesson, video or cohort a friend is on. No planners, rooms or shops. Things to wear are earned, never sold. No photographs, nothing that costs storage.
- Creatures, frames and things to wear are drawn in code (`shared/creature/`); a new one works for all seven shapes through `ANCHORS`.
- Only partners can be nudged; a friend who has been away can get one hello a week. Tapping somebody does the one thing that makes sense now, their name opens the bracelet. Anything done by dragging also has a button.
- Nobody reads an explanation. A figure, a name or a picture first, then `today/Chips` (icon and a word or two). Sentences only for what a friend said.
- Words and icons hold at any hour: somebody is "done today", never "up" (no suns, no mornings, no evenings). A button says what it opens. A finger is a nudge, a hand a high five. Clock times are written as in the chat list (20:14).
- XP numbers are only for their owner. Others see the grade, and only if they may see badges.
- Anything the page brings up by itself is one entry in `shared/moments/registry.ts`. Never build a pop-up of its own, a timer or a request for one.
- Gems are never on the page. They come up only inside `today/Rescue`, two taps in, when they can help right then.

## Boundary rules
- Other modules may import only this module's `shared/` layer; routes may also use `server/`.
- Do not import another module's `client/` or `server/` (ESLint warns).

## Verify
```
npx vitest run src/modules/social
npx tsc --noEmit --incremental false
```
