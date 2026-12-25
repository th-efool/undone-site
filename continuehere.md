# Continue here

Branch `fix/nobody-asked-bugs`. Works through Part 1 of `2026-12-26-nobody-asked-bugs.md` (that file is only on this computer, not committed).

## Before deploying
Apply `prisma/sql/consent/consent-fixes.sql` to the live database FIRST, with the owner's yes. It adds two columns and the table `cohort_removals`, and deletes the shared guest account's friendships, follows and GitHub connection. Not applied anywhere real yet. On a throwaway copy it ran twice cleanly and matched the schema.

## Done
- 1-5: friend links and following back only ask; nobody is added to a group without a yes; removed people cannot return by link; the guest has no friends.
- 6: handing over a study room is an offer; unanswered, the room closes (daily evening job).
- 9-11: GitHub connection is per person, you choose the repo, public repos are refused, not for guests.
- 12: making a cohort needs an own account; private cohorts the guest made are hidden.
- 13: creator and moderators can remove somebody (member menu in the cohort's chat), and they cannot rejoin; people the creator blocked cannot join.
- 14: people read a cohort's chat from the day they joined. This also applies to members already in. Going public posts a line in the chat.
- 16: sign-in and register limits (`src/server/infrastructure/rateLimit.ts`); new passwords need 8 characters.
- 17: the guest is recognised by email only; no made-up "guest" username.

## Not done
- 7 and 8: wait for the study room work on `feat/study-rooms`, which changes the same files.
- 15 (confirm email, password reset): the project cannot send email. Owner must pick a service and give a key.
- Parts 2 and 3 (18-76).
- Notes: `MEMORY.md` of social, messaging, cohort, studyroom and notes, plus a line in `MEMORY/06` (keep 30, move the oldest to the archive).

## Checks
- Types were clean and the touched tests passed. Still failing: `cohort-access-api.test.ts` (5, known on master) and `vercelResourceDiscovery.test.ts` (1, not in files changed here, not compared with master).
- `chat/__tests__/talk.test.ts` was not rerun after the last changes.
- Not tried in a browser, nor with a real GitHub connection or GitHub sign-up. To look at: `/auth?returnTo=/quest/start` as a guest, and removing a member in a cohort's chat.

## Watch out
- `.env` wins over variables set in the shell, so `npm run db:seed-dev` goes to the real database it names. `.tmp/db/dev.mjs` (this computer only) starts the site on a throwaway one, but the page had not answered yet when work stopped.
- Expect small conflicts with `feat/cohort-pages` (`schema.prisma`, `home.service.ts`, `delivery.adapter.ts`).
- Never commit `packages/interaction-builder` or `package-lock.json`.
