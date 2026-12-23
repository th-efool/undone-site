# Module: social

Body doubling: learning next to friends. Friends, who is learning now, today's goal and streaks, nudges and cheers, shared goals.

Work from this folder: `cd src/modules/social && claude`. Stay inside it unless a task names another path.
Deeper notes (read on demand, keep current): `./MEMORY.md`.

## Layout
- `client/`: the `/body-doubling` page (`BodyDoubling`), its sheets, and `FriendInvite` (`/friend/<code>`)
- `server/`: `load` (the page), `actions` (everything people do), `sitting` (who is in the player), `activity` (days, streaks), `evening` (reminders), `people`
- `shared/`: `contracts`, `rules` (pure), `nudges` (every line we write), `beside/` (the friend in the player's corner), `face/`

## Entry points outside this folder (Next.js requires routes in src/app)
- `src/app/(dashboard)/body-doubling/**`, `src/app/friend/**`, `src/app/invite/**`
- `src/app/api/social/**`, `src/app/api/internal/social/evening`

## Depends on
- cohort/shared
- Platform (shared by all modules): `src/server/infrastructure`, `src/client/components`, `src/shared/lib`, `src/shared/api`, `prisma/`.

## Design rules (the owner's, not negotiable)
- The page is about the people: who is here, for how long, what they pulled off. Undone is not a course app: never show which lesson, video or cohort a friend is on. Home's look. No planners, rooms, hats or shops.
- Gems are never on the page. They come up only inside `sheets/Rescue`, two taps in, when they can help right then.

## Boundary rules
- Other modules may import only this module's `shared/` layer; routes may also use `server/`.
- Do not import another module's `client/` or `server/` (ESLint warns).

## Verify
```
npx vitest run src/modules/social
npx tsc --noEmit --incremental false
```
