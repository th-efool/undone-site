# Cohort management

One place where the people who run a cohort look after it once it is live: by hand, or through their own Claude.

## 1. What was true before

- Publishing froze a cohort. `materializeLearnerCohort` refuses changed content, so a live cohort could not be edited at all. The only controls after launch were the invite link, removing somebody from a chat, calling off an event and taking down a note.
- The existing Claude tools work on studio workspaces. Nothing they change reaches a cohort that is already live.
- "Embedding" here means 12 teaching scores per piece (0 to 1). **There are no text embeddings anywhere**: `vectorEmbedding` in Mongo is another name for the same 12 numbers, and the Atlas "vector_index" is only mentioned in a comment. So there is no embedding model or size to swap. What a creator can replace is the 12 scores, and those do drive the feed: it reads `Lesson.chunks[].vector` first.
- `isKeyConcept` had a bonus in the feed engine, but `deliveryFeedChunks` dropped it, so it did nothing. `rating` and `importanceWeight` were stored and never read. All three now count.
- Postgres migrations (`prisma/sql`) are run by hand before a deploy. A merge must not depend on one.

## 2. What the best products do (sources at the end)

| Seen | Where | What we do |
| :--- | :--- | :--- |
| Deleting a lesson with learners loses their progress; "Draft" is offered instead | Kajabi, Thinkific [1][2]; Canvas blocks unpublishing items with submissions [3] | Hide is the normal way out. Delete only works on a lesson nobody has learned from |
| Progress stays on the old lesson count until somebody presses "Recalculate", which can un-finish people | Thinkific [4] | Progress is always counted live. Before publishing we say how many finished people get something new |
| Edits to a live course reach students at once | Thinkific [5] | Lesson changes collect in a draft; one Publish with a plain list of what changes. We found no product doing this for a whole live course (not proof that none does) |
| Archive must come before delete, only the main teacher deletes | Google Classroom [6] | Same |
| Removing is a ladder: reversible first, each step explained | Circle [7] | Remove (can be allowed back) with its consequences written out |
| You can never give a right you lack | Discord [8] | Same rule, checked on the server |
| Invites list with resend, extend, revoke | Slack [9] | Resend renews the date; revoke ends it |
| Short audit history is a complaint (45 days Discord, 90 Linear) | [10][11] | A year, shown as sentences, with Undo |
| Equal admins with no owner | Luma [12] | One owner, always. Handing over needs the other person's yes |
| Retention with a suggested next step | YouTube Studio [13] | "Where people stop", linking to the lesson |
| Risky agent actions are approved on a page, not in the chat | Stripe [14], Neon previews [15] | Claude prepares, a person confirms in the app |
| Keys limited to one project, read-only choice | Supabase, GitHub, Sentry [16][17][18] | A key looks, edits, or manages people, for one cohort or all of them |
| Injected text turned an agent against its owner | GitHub, Supabase incidents [19][20] | Text by other people is marked as data; Claude never gets members' emails; nothing it does alone is irreversible |

Fact versus guess: the table's middle column is from help pages or articles, often through search summaries (Discord's and Thinkific's help sites refuse automated reading). That these choices suit Undone's creators is our judgement.

## 3. The idea

**The cohort is the thing you edit, not a form about it.** Lists look like the cohort itself, each page answers one question, and everything can be taken back. Few things per screen; the details open when asked for.

| Page | Question | Holds |
| :--- | :--- | :--- |
| `/cohort/manage` | Which of mine needs me? | All cohorts I run: status, people, learning this week, one line about what is waiting. Search. Archived ones apart |
| `/cohort/manage/<id>` Overview | How is it going, what next? | Up to four next steps; joined, learning this week, finished; where people stop; latest changes |
| `…/lessons` | What is in it? | Seasons and lessons: rename, reorder, move, hide, add (write, video, from a studio draft), delete unused. Draft, then Publish |
| `…/details` | What do people see first? | Title, line, text, cover, topic, level, language, outcomes, requirements, tags, with a live preview of card and search result |
| `…/feed` | Does the feed understand it? | Per piece: what the scores mean in words, strength, key idea, automatic against yours, bulk edit, reset |
| `…/people` | Who is in? | People, team, invites, removed. Search, filter, roles, several at once, CSV |
| `…/together` | What happens between them? | Events, group chat on or off, shared notes, Hall of Fame; the existing parts, in one place |
| `…/claude` | How does my Claude help? | Connect in three steps, prompts, keys, what it changed, what it is waiting for |
| `…/history` | Who changed what? | Sentences, filter by person or area, Undo |
| `…/settings` | Who gets in, and the big switches | Who can join, online or offline, hand over, archive, delete |

Doors in: "Manage" on the cohort's own page, "Cohorts you run" in the profile menu, on Home's cohort menu and on the profile page for phones.

## 4. Who may do what

No new role in the database: `MemberRole` already has three, and `creatorId` marks the owner.

| | Owner (`creatorId`) | Co-manager (member `CREATOR`) | Moderator | Learner |
| :--- | :-: | :-: | :-: | :-: |
| See the pages and people | yes | yes | yes | no |
| Invite link, remove learners, allow back, events, notes, chat | yes | yes | yes | no |
| Details, lessons, scores, publish lessons, chat on/off | yes | yes | no | no |
| Email invites, make or unmake moderators, CSV | yes | yes | no | no |
| Who can join, online/offline | yes | yes | no | no |
| Make or unmake co-managers | yes | no | no | no |
| Hand over, archive, delete | yes | no | no | no |

- Checked on the server for every call, from the database, never from the 30 s role cache.
- `UserRole.ADMIN` exists as an enum value but nothing in the app honours it, so it opens nothing here. Giving it power over every cohort would be inventing a role.
- The shared guest account manages nothing.
- A creator sees: name, picture, role, when they joined, how much of this cohort they finished, and "learning / quiet / not started". Never emails, minutes, other cohorts, or exact times. Somebody whose "My last four weeks" is "Only me" shows no activity word.

## 5. Data

Nothing in Postgres changes shape, so there is **no migration** and a merge is safe.

- Details, seasons, lessons, roles, invitations (`cohort_invitations`, so far unused), removals: existing tables.
- `Cohort.creationSettings`: `archivedAt`, `managedAt` (a later studio release then leaves the edited fields alone).
- `Lesson.chunks[]`: a piece edited by hand keeps the automatic values beside it in `auto`, so comparing and resetting always work.
- MongoDB (creates collections by itself): `cohort_history`, `cohort_lesson_drafts`, `cohort_requests`.
- History is written inside the Postgres transaction's callback: when it cannot be written, the change does not happen.
- Clashes: details and scores carry a fingerprint of what the editor saw; a draft has a revision. A stale one is refused with a way on, never silently overwritten.

## 6. Claude

Eleven tools for live cohorts next to the existing studio ones, served by the same route:

| Tool | Access |
| :--- | :--- |
| `list_my_cohorts`, `get_live_cohort`, `get_cohort_stats`, `read_teaching_scores`, `get_cohort_history` | look |
| `edit_cohort_details`, `edit_cohort_lessons` (into the draft), `score_cohort_pieces` (up to 200 at once), `undo_cohort_change` | edit |
| `manage_cohort_people` (list, roles, invites, remove up to 5), `manage_cohort_events` | people |
| `ask_owner_to_confirm` | edit or people, by what is asked |

- A key says what it may do (look, edit, people) and for which cohorts. It is stored in the existing `scopes` column. **Keys made before do not reach live cohorts**: they were given out for notes and drafts.
- A key never does more than its person may, right now.
- Every change can be tried first (`dryRun`) and answers with a before and after. Changes land in History marked "with Claude", and can be undone there or by Claude.
- Publishing lessons, going public, offline, archiving, deleting, handing over and removing more than five people: Claude prepares a request, a person presses the button in the app after seeing what it does.
- Own scores: all twelve or some, 0 to 1, checked; own summary, title, note, strength, key idea. Resetting brings the automatic ones back.
- Plans stay as they are: Pro and up get keys, Elite and up the hosted address; Pro uses the small local program.

## 7. Phone

Its own screens, not narrow desktop ones: the cohort opens as a hub with big rows; each page has a title bar with Back; actions sit at the bottom within thumb reach; editing opens in sheets. Swipe a person or lesson for the main action; the same action is always in the visible "⋯" menu. Reordering has Move up / Move down / Move to season. Targets 44 px or more, safe areas kept clear.

## 8. Phases

1. Rules: roles, abilities, history, undo, with tests for every role and outsider.
2. Details, settings, requests. 3. Lessons draft and publish. 4. People and invites. 5. Scores and the feed. 6. Stats.
7. Pages, desktop and phone. 8. Claude tools, keys, package. 9. Try it as several people; polish; own review.

## 9. Left out, and why

- **Custom roles**: three clear ones beat a grid of switches. **Payments, coupons, certificates**: Undone has none.
- **Messages to single learners from here**: chat exists; a mass mailer is a spam risk. Publishing can post one line in the group chat.
- **Uploading PDFs here**: the studio already does it well; its lessons can be brought in.
- **Better text embeddings**: there are none to improve (see 1).
- **Restoring a deleted cohort**: delete means delete, which is why it needs archiving first and the title typed.
- **Exact last-seen times and minutes per learner**: they told the app who may see that.
- **OAuth for Claude**: keys in a header work today in Claude Code, Desktop and claude.ai; OAuth is a later step.

## Sources

1 help.kajabi.com/en/articles/17174488 · 2 support.thinkific.com/hc/en-us/articles/360030374114 · 3 learn.canvas.cornell.edu/publishing-canvas-course-content · 4 support.thinkific.com/hc/en-us/articles/360030736393 · 5 support.thinkific.com/hc/en-us/articles/360030371214 · 6 support.google.com/edu/classroom/answer/6149813 · 7 help.circle.so/p/audience/member-management/removing-members-from-your-community · 8 discord.com/community/permissions-on-discord-discord · 9 slack.com/help/articles/360060363633 · 10 docs.discord.com/developers/resources/audit-log · 11 linear.app/docs/audit-log · 12 help.luma.com/p/understanding-calendar-permissions · 13 support.google.com/youtube/answer/9314415 · 14 docs.stripe.com/mcp · 15 neon.com/faqs/let-ai-agent-change-database-schema-safely · 16 supabase.com/docs/guides/getting-started/mcp · 17 github.com/github/github-mcp-server (docs/server-configuration.md) · 18 mcp.sentry.dev · 19 invariantlabs.ai/blog/mcp-github-vulnerability · 20 generalanalysis.com/blog/supabase-mcp-blog · Also: modelcontextprotocol.io (tools, security best practices), anthropic.com/engineering/writing-tools-for-agents, claude.com/docs/connectors/custom/remote-mcp
