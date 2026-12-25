# Module: social

Body doubling: one photo a day with your friends. Whoever does their day is in it in colour, everybody else is a pencil sketch. Around it: outfits, nudges and excuses, flowers, promises, things left for each other, streaks.

Work from this folder: `cd src/modules/social && claude`. Stay inside it unless a task names another path.
Deeper notes (read on demand, keep current): `./MEMORY.md`.

## Layout
- `client/`: `people/` (profiles, finding people) and `FriendInvite` (`/friend/<code>`)
- `server/`: `load` (the dot on the menu, friend links), `actions` (everything people do), `together` (clocks for doing something at the same time), `today` (the front of /social and group photos), `cards` (what happens between friends, as cards in their chat), `days` (streaks, what makes a day count), `activity` (finished pieces), `sitting` (who is in the player), `evening` (reminders), `people`, `follows` (the only writer of follows and friendships), `profile` (pages, lists, search, settings), `badges`, `photos`
- `shared/`: `contracts`, `rules` (pure), `photo` (who is in it, where they stand, the headline), `look` (faces, outfits, company, places and how to get them), `claims` (true or nonsense), `nudges` (every line we write), `cards` (contract of clocks, cards and Today), `face/`

## Entry points outside this folder (Next.js requires routes in src/app)
- `/social` itself is `messaging`'s page. `src/app/(dashboard)/body-doubling` (only leads there), `src/app/friend/**`, `src/app/invite/**`
- `src/app/api/people/**`, `src/app/api/social/**`, `src/app/api/internal/social/evening`

## Depends on
- cohort/shared
- Platform (shared by all modules): `src/server/infrastructure`, `src/client/components`, `src/shared/lib`, `src/shared/api`, `prisma/`.

## Design rules (the owner's, not negotiable)
- The page is the photo; everything else hangs off it. Undone is not a course app: never show which lesson, video or cohort a friend is on. Home's look. No planners, rooms or shops. Outfits are earned or given by a friend, never sold.
- People are one finite set of drawings, `public/images/friends/people/<face>-<outfit>[-pencil].webp`: a new face or outfit needs every combination in both versions (`photo.test.ts` checks). Never generate art per user.
- Gems are never on the page. They come up only inside `today/Rescue`, two taps in, when they can help right then.

## Boundary rules
- Other modules may import only this module's `shared/` layer; routes may also use `server/`.
- Do not import another module's `client/` or `server/` (ESLint warns).

## Verify
```
npx vitest run src/modules/social
npx tsc --noEmit --incremental false
```
