# social — module memory

> Read on demand (not auto-loaded). Current truth only; update in the same turn as the code. Budget ≤ 300 lines.

## Hot Facts
- Tables (`prisma/sql/social/social-foundation.sql`, applied by hand before a deploy): `SocialProfile`, `ActivityDay`, `Friendship`, `Nudge` (kind `NUDGE` or `CHEER`, one each a day per pair), `Pledge`, `PledgeMember`, `GemEntry`, `SocialEvent`, `Parcel` (kind `LEFT`, `CLAIM` or `OUTFIT`; one per sender, receiver, kind and `key`). `SocialEvent` holds what people pulled off: `STREAK`, `BIG_DAY`, `WON_BACK`, `FINISHED`, `PLEDGE`.
- The app runs no timers against the database except the player's ping: every 45 s with company, every 4 min alone, never while paused or closed.
- The shared guest account takes part. Nobody becomes its friend without being asked, since many visitors use it at once.

## Rules (`shared/rules.ts`)
| Thing | Rule |
| :-- | :-- |
| Day | The learner's own calendar day, from the `tz` cookie, stored on their profile |
| Today's goal | 1, 3 (default) or 6 pieces, or the same in time (5 min each) |
| Missed days | Saved restores (hold 2, one per 5 extra pieces) cover them by themselves; otherwise the streak waits until midnight of the day you come back |
| Photo | `ActivityDay.doneAt` and `.look` are written when the day becomes done, and make the past prints. A friend quiet for 5 days leaves the frame (new friends stay 5 days); at most 10 people. The backdrop is the viewer's own place |
| Outfits | `shared/look.ts#ITEMS` says how each is earned; `load` works out what somebody owns, nothing is stored. Diver, cape, gramophone, lemon tree and llama only come from a friend |
| Dressing a friend | Once per promise both kept: the friend wears it the next day and owns it from then on |
| Leaving something | One a day per friend, only when my own day is done. Opens when theirs is, or after 2 days. The notification never says what it is |
| True or nonsense | One claim a day per friend, from `shared/claims.ts`. The first guess counts |
| Excuse | Answers a nudge from the last 2 days. Always accepted |
| Winning it back | Twice the goal that day, for free, or 40 gems per missing restore. At most 3 missed days |
| Gems | Earned silently: goal 5, extra piece 1 (10 a day), study session 2, nudge that worked 5 each, shared goal kept 30, streak milestones 10 to 200. Never sold, never shown as a counter |
| Nudge / cheer | One a day per friend; nudge while they are not done; cheer once they are, or for something they pulled off lately. The server picks from `shared/nudges.ts`. The only words of their own people can send go with something they leave (140 characters, not from the guest account) |
| Shared goal | Two people: minutes a day (5 of 7 days) or finishing a cohort together. Counted by itself |
| Privacy | Friends only, both agree. Blocks end it. What somebody learns is never sent to a friend: no lesson, video or cohort names |

## Learning next to somebody
- `/play?with=<friendId>` (Join) mounts `shared/beside/Beside`, which posts to `/api/social/sitting`. `sitting.ts#sit` answers who is next to you and since when. The sheet shows the minutes side by side.
- "Here" means a ping within `HERE_MS` (6 min). The friend is told once per visit (`VISIT_MS`, 3 h).

## Reaching people
- `people.ts#tell` writes a notification (`scopeType: 'social'`) and sends web push. The menu dot reads `/api/social/pulse`.
- `/api/internal/social/evening` (Vercel cron, `CRON_SECRET`) reminds people whose streak or shared goal is still open. Push needs `NEXT_PUBLIC_VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT`; without them everything else works.
