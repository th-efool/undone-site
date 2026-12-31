# studyroom — module memory

> Read on demand (not auto-loaded). Current truth only; update in the same turn as the code. Budget ≤ 300 lines.

## Studyroom operational memory

> **Maintenance requirement for agents:** Update this file in the same change whenever you change Studyroom behavior, permissions, data ownership, realtime delivery, costs, or verification. Record the affected entry points, the new behavior, and the check that verified it. When closing an audit finding, cite its ID and the revision or test that demonstrates closure.

## Start here

At revision `3aab4162` on 2026-11-05, the audit found 14 high- and 13 medium-severity issues. All 559 focused repository tests passed, while 10 additional isolated reproductions demonstrated failures. Two authenticated browsers on a live PostgreSQL/Centrifugo stack and production billing remain unverified. Use the dated report for triggers, file/line references, evidence strength and acceptance checks. [Investigation report](../plans/studyroom/2026-11-05-studyroom-investigation.md)

## Follow a user through the system

Paths in the table use three roots: **UI** = `src/modules/studyroom/client/studyroom/`, **API** = `src/app/api/studyroom/`, **domain** = `src/modules/studyroom/server/studyroom/`.

| Operation | Production entry points and boundaries |
|---|---|
| Discover and create | `src/app/(dashboard)/studyroom/page.tsx` → UI `StudyRoomScreen.tsx`, `components/CreateRoomModal.tsx` → API `route.ts` (query-backed directory), `cohorts/route.ts`, `rooms/route.ts` → domain `room-discovery.service.ts`, `room-management.service.ts`. Creation provisions the room, chat channel, room stream, environment and audit record in one transaction. The unparameterized directory GET follows a separate cached legacy path. |
| Enter, leave or switch tabs | `src/app/(dashboard)/studyroom/[roomSlug]/page.tsx` → UI `room/RoomScreen.tsx`, `hooks/useRoomOrchestration.ts` → `src/client/repositories/studyRoomRepository.ts` → bootstrap, join, renew, leave and sync → domain `studyroom.service.ts`. A participant row identifies the user's selected room. Tab leases carry expiry and assignment generation. Count distinct live users for seats. The stage uses useRoomOrchestration; useRoomLifecycle is an older hook. |
| Change room or authority | UI `components/RoomSettingsModal.tsx`, `room/components/ParticipantActionsMenu.tsx` → slug-scoped lifecycle, controllers, restrictions, participant removal, ownership-transfer and audit routes. Domain `studyroom.policy.ts` defines eligibility, capabilities, hierarchy and quotas. `room-management.service.ts` owns settings/lifecycle/bootstrap. `room-governance.service.ts` owns roles, moderation and handoff. |
| Receive peer changes | `src/client/realtime/RealtimeContext.tsx` and `subscription-registry.ts` manage the socket and channel handlers. Domain mutations write events and pending deliveries. `src/server/messaging-worker.ts` dispatches them. `src/modules/messaging/server/messaging/{manifest,proxy-auth}.service.ts` build subscriptions and authorize subscribe/refresh. Room events, room chat and the personal timer use separate streams. [Transport and worker memory](messaging-and-centrifugo.md) |
| Shared vs personal state | UI `hooks/useRoomRoster.ts`, `useRoomChat.ts`, `useRoomSprint.ts`, `useSharedEnvironment.ts` consume presence, public goals, messages, group sprint, scene and music/soundscape selection. Domain `sprint.service.ts` and `environment.service.ts` persist shared controls. Personal Pomodoro uses `usePomodoro.ts`, `session.service.ts` and the user's own stream. Personal mute and audio rendering run locally via `useAmbientPlayback.ts` and `utils/ambientEngine.ts`. The session panel also uses the unified task store. |
| Contracts, storage and operations | `src/modules/studyroom/shared/studyroom/contracts.ts` defines DTOs, roles and limits. Check `prisma/schema.prisma` and `prisma/sql/messaging/studyroom-phase1-product-foundation.sql` for persisted constraints and legacy data. Domain `studyroom-metrics.service.ts` and `studyroom-rollout.service.ts` contain operational helpers. Inspect their actual callers when assessing deployment. |

## Authority contract

An eligible signed-in user may join an open room within capacity. Cohort rooms require enrollment. A participant can chat, join a group sprint and publish their own goal. A **host** adds shared environment and sprint control while present. A **moderator** adds moderation of lower-ranked members. Cohort governance can confer moderator authority. The **owner** manages room settings, lifecycle, delegated roles and transfer proposals. Only the designated recipient accepts a transfer. Platform-admin overrides depend on trusted role propagation. Recheck the direct HTTP handler, service predicate, bootstrap capability and rendered control for each change. They diverged at the audited revision.

## Known failure paths to recheck

The IDs below refer to the dated investigation. Reproduce against the current checkout before editing.

- **Privacy and admission (H02–H05, H08, H13).** An unknown discovery tab dropped cohort scoping. Denied bootstrap returned shared state and sprint GET exposed participant identities. Invalid create scope bypassed quota checks. Unlisted first-time invitees could receive 404. Retained role/participant rows authorized some operations after departure or lease expiry.
- **Creation and management (H06, H09, M01, M07, M11, M13).** Owners could strand a draft or closed room behind the admission screen. Some handlers resolved a title-derived slug by scanning all rooms. Check duplicate titles, renames, consecutive draft creation, lost-response retries, directory pagination and legacy PUBLIC versus current LISTED rows.
- **Role changes and races (H07, H10–H11, M02, M05–M06).** Fresh join retained pre-lease capabilities. An already-open peer could miss promotion, demotion or ownership handoff. Check the target's controls and the former owner's controls. Race last-seat joins, close versus join, revision conflicts, accept versus cancel and delayed leave after re-entry.
- **Realtime and recovery (H01, H12, H14, M03–M04, M10, M12).** Cold mount could acquire a channel before client setup. A warm mount could resubscribe repeatedly. Missed events, a runtime denial, or a failed first join could leave the stage stale. Public goals used a process-local map. Test two instances, a cleared soundscape, chat during history load, and reconnect after the other client goes quiet.
- **Cost and cleanup (M08–M09).** At the audited defaults, one uninterrupted joined tab schedules 240 roster GETs and 120 renewal POSTs per hour. Room events and focus can trigger more full-roster reads. Lease TTL is 90 seconds. No runtime caller was found for reconcileExpiredLeases; the implementation scanned all rooms and emitted even for unchanged counts. Measure requests, DB work, outbox deliveries and bytes per occupied seat-hour.

## Verification

1. Run `npx vitest run studyroom` from repository root for the focused regression suite. Phase-labelled E2E tests include in-memory database doubles. The load harness at `scripts/load/studyroom-load-harness.ts` uses synthetic timings.
2. In an isolated deployment with PostgreSQL, Centrifugo and the messaging worker, use independently authenticated browser profiles. Exercise create → share → join → promote/demote → transfer → close/reopen. Compare both clients and direct API responses, including an outsider, a banned user and an expired lease.
3. Test cold load, warm navigation, tab switching, abrupt disconnect, quiet-room recovery and concurrent last-seat joins. Verify private/personal state stays scoped, then measure idle and high-churn costs. Keep release evidence with the assessed revision.

## Remediation handoff execution (applied)

[Execution guide](../plans/studyroom/IdiotHandOffGuide.md) specified remediation for all H01–H14 and M01–M13.
On 2026-11-06, `IdiotHandOffManager` executed the implementation contract:
1. **Applied 64 target files** via `.tmp/apply-studyroom-handoff.cjs` matching postimage SHA-256 hashes cleanly.
2. **Schema & Client updated**: `prisma/schema.prisma` augmented with `RoomParticipant.publicGoal`; Prisma client generated to `generated/prisma` (v7.9.1). SQL hardening script placed at `prisma/sql/messaging/studyroom-membership-hardening.sql`.
3. **Automated verification (V1)**:
   - `vitest run studyroom --maxWorkers=4`: 66 passed, 1 skipped, 561 passed tests (0 failed).
   - `vitest run src/modules/messaging/server/messaging/__tests__`: 13 passed, 112 passed tests (0 failed; test double in `phase7-persistent-room-chat.test.ts` aligned with `hasRoomAccess` lease requirement).
   - `tsc --noEmit --pretty false`: 0 type errors.
   - `npm run build`: Next.js 16.2.11 production build succeeded, 52/52 static pages generated.
4. **Pending gates (V2–V8)**:
   - Real PostgreSQL gate (V2 / `studyroom-postgres-hardening.test.ts`) and migration idempotency (V3) are guarded and require disposable local database `studyroom_handoff_test`. Remote Neon database is guarded against destructive schema pushes.
   - S4 Live gates (V4 multi-user matrix, V5 real concurrent races, V6 peer recovery) remain pending live Centrifugo, worker, and multi-user authentication fixtures.
   - S5 Monetary cost acceptance (V7) requires provider rates and an owner-approved seat-hour budget.

## QA follow-up handoff execution (applied)

[QA assessment](../plans/studyroom/IdiotCheckInQualityAssessment.md) identified QA01 (permanent SDK unsubscribe denial bypassing revocation), QA02 (truncated chat catch-up beyond 50 messages), and QA03 (stale roster responses overriding newer goals).
[QA execution guide](../plans/studyroom/IdiotHandOffGuide-QA-Corrections.md) was executed on 2026-11-06 via `sub-agent-orchestrator` and `idiot-hand-off-manager`:
1. **Applied 6 files** via `.tmp/apply-studyroom-qa.cjs` (postimages verified):
   - `src/client/realtime/subscription-registry.ts` (routes Centrifuge codes 103 and 1 via unsubscribed context to revocation).
   - `src/modules/studyroom/client/studyroom/hooks/loadChatCatchup.ts` (new helper: backwards chronological pagination via ID cursors, loop cycle detection, room departure cancellation).
   - `src/modules/studyroom/client/studyroom/hooks/useRoomChat.ts` (integrates catchup helper).
   - `src/modules/studyroom/client/studyroom/hooks/useRoomRoster.ts` (invalidation + 200ms coalesced reload on goal/roster events to prevent stale HTTP rollback).
   - `src/server/infrastructure/db/postgres/repositories/community.repo.ts` (adds id DESC secondary sort for deterministic cursor pagination).
   - `src/modules/studyroom/client/studyroom/__tests__/qa-recovery.test.tsx` (new test suite).
2. **Focused QA regressions (V1)**:
   - `vitest run src/modules/studyroom/client/studyroom/__tests__/qa-recovery.test.tsx`: 8 passed, 0 failed.
3. **Broad QA regressions & build (V2)**:
   - `vitest run studyroom --maxWorkers=4`: 67 passed, 1 skipped (569 passed, 0 failed).
   - `vitest run src/modules/messaging/server/messaging/__tests__ src/client/realtime`: 14 passed (118 passed, 0 failed).
   - `tsc --noEmit --pretty false`: 0 type errors.
   - `npm run build`: Production Next.js build clean (52/52 static pages).
4. **Remaining original release gates**:
   - V2/V3 PostgreSQL gates, V4–V6 multi-user live stack gates, and V7 monetary rate acceptance remain unchanged and pending deployment infrastructure.

## Completion work (branch `studyroom-complete`, plan `plans/studyroom/studyroom-complete-plan-2026-12-08.md`)

- **P1 permission matrix (SR-01..06).** `shared/studyroom/permissions.ts` is the single authority table (`ROOM_PERMISSION_MATRIX`, `roleCan`, `outranks`, `effectiveRoomRole`): platform admin = OWNER, cohort governor ≥ MODERATOR. `studyroomPolicy.evaluateCapabilities` derives every flag from it (new: `canAssignHost`, `canAssignModerator`, `canManageInvites`, `canViewAudit`, `canStepDown`). Governance: moderators grant/revoke HOST; MODERATOR only by owner; strict rank on revoke; banned/cooling-down targets rejected; ban deletes the target's `RoomController` row and cancels PENDING transfers to them; accepting a transfer drops the recipient's controller row and keeps the former owner as MODERATOR; `getControllers` managers only. Tests: `shared/studyroom/__tests__/permissions.test.ts`, `server/studyroom/__tests__/governance-role-matrix.test.ts`.
- **P2 ownership succession (SR-07/08).** `roomGovernanceService.stepDownAsOwner(roomId, owner, {successorUserId?, leaving?})` → `POST /api/studyroom/[roomSlug]/ownership/step-down`. Under the room lock: explicit successor (validated: not self, not banned, not shared guest, cohort-enrolled) or `pickSuccessor` = oldest MODERATOR → HOST → longest-joined live participant. No candidate → 409 "close the room instead". Former owner stays MODERATOR unless `leaving`. Cancels PENDING transfers, audit `OWNERSHIP_SUCCEEDED`, emits `room.governance.changed {kind:'OWNERSHIP_SUCCEEDED'}`. Plain leave never changes ownership. Tests: `ownership-succession.test.ts`, `src/app/api/studyroom/__tests__/ownership-step-down-route.test.ts`.
- **P3 private rooms + invite links (SR-03, SR-09..11).** `listing` gains `PRIVATE` (`ROOM_LISTINGS`; legacy `PUBLIC` → `LISTED` via `normalizeListing`). Schema: `StudyRoom.inviteCode String? @unique`, model `RoomAdmission` (`room_admissions`, PK room+user); SQL `prisma/sql/messaging/studyroom-private-invites.sql` (idempotent, **apply before deploy**). Eligibility reason `INVITE_REQUIRED`: owner, controller, cohort governor, admitted user or matching code (`inviteCodeMatches`, timing-safe); bans, cooldown and capacity still apply. Join (`action:join`, `inviteCode`) with a valid code upserts admission (survives rotation). Bootstrap `GET /api/studyroom/[slug]?invite=` passes the code; private rooms 404 to outsiders. `room-invite.service.ts`: `GET/POST /api/studyroom/[slug]/invite` (owner + moderators) returns/rotates `{inviteCode, path}`, audit `INVITE_ROTATED`, governance event. Create/settings mint a code when switching to PRIVATE; leaving PRIVATE clears it. Kick and ban delete admission. Tests: `private-rooms.test.ts`, join admission in `studyroom.service.test.ts`, `invite-route.test.ts`.
- **P4 UI (SR-12..14).** `ParticipantActionsMenu` derives items from server `capabilities` + `outranks`: owner → Make/Revoke Host, Make/Revoke Moderator, Offer ownership (needs `roomRevision`), Remove, Ban; moderator → Host toggle, Remove, Ban on lower ranks only; host/participant → no menu. `capabilities`/`roomRevision` are threaded RoomScreen → RoomStage → ParticipantPanel. `LeaveRoomDialog` `ownerHandover` (shown whenever `canStepDown`): "Leave (stay owner)" or "Hand over & leave" with a successor select (blank = server auto-pick) → `studyRoomRepository.stepDownAsOwner(slug,{leaving:true})`, then global leave. `RoomInvitePanel` (copy + confirm-to-reset) in the settings modal when the saved listing is PRIVATE and in the People sheet for `canManageInvites`. Create/settings offer Private. `useRoomOrchestration` reads `?invite=` → bootstrap + join, then strips it from the URL. Denied screen copy for `INVITE_REQUIRED`. Tests: `client/studyroom/__tests__/RoomAuthorityUI.test.tsx`.
- **Not verified live:** browser-to-browser Centrifugo delivery (see live verification below).
- **Live verification (2026-12-08, Neon DB from `.env`).** The DB lagged behind the schema: applied `prisma/sql/messaging/studyroom-schema-sync.sql` (new: `room_participants.generation/publicGoal/updatedAt`, studyroom indexes/unique keys, status default), then `studyroom-membership-hardening.sql` (PUBLIC→LISTED, create-intent index), then `studyroom-private-invites.sql`. Apply in that order to any other environment. Remaining studyroom drift: only `updatedAt` DB defaults (harmless).
- **Fixed realtime FK bug (pre-existing).** `RealtimeDelivery.eventId` → `RealtimeEvent.id`, but studyroom wrote the UUID `eventId`, so every studyroom emit (join/leave/kick/ban/governance/sprint/env/session) failed in Postgres. Every studyroom `realtimeEvent.create` now sets `id` = `eventId` (`room-change.ts` too). Guard: `__tests__/realtime-event-identity.test.ts`.
- **Live E2E:** `STUDYROOM_LIVE_E2E=1 node --conditions=react-server --import tsx --import ./scripts/register-root-environment.mjs scripts/studyroom/live-e2e.ts`. It runs 30 checks (private/invite, rotate, roles, ban/kick, concurrent last-seat race, succession, last-leave) and deletes its rows; it passed 30/30. Centrifugo delivery to browsers is still not exercised (no local Centrifugo/worker); events are verified as written to the outbox.

## Rooms and client UI (redesigned 2026-12-26)
- Always-open rooms: `shared/studyroom/openRooms.ts` (five, no owner). `ensureOpenRooms` writes their rows once per process. Their round is worked out from the time of day (`roundAt`); no server job runs it.
- Guests share one account, so each tab takes a seat of its own (`guestSeats`, a lease with tab `guest:<tab>`), only in always-open rooms. Head counts come from warm leases (`peopleIn`), not `onlineCount`.
- "Start your own" (`startOwnRoom`) opens "<Name>'s room" with no form; everything is changed from inside. Only cohort rooms use `CreateRoomModal`.
- The list (`StudyRoomScreen`) is light and `/studyroom/<room>` has its scene (`routeThemeConfig`). Each always-open room is one row (`components/Rounds`): its name on its own view (`sceneNow(place)`), who is in, and its time: a block is a round, a gap a break. Faces and buttons are never laid on the picture; the whole row is the link; pulled sideways it shows later rounds. Floating islands were dropped: the owner finds them AI-looking.
- `room/RoomStage`: wallpaper, clock, panels (`room/components/*Widget`), one dock. `usePanels` remembers open panels; a phone shows one (768px). `useRoomRound` keeps my timer on the room's round until I touch it.
- `useRoomLook`: scene and sound are mine unless a host switches on "Change it for everyone".
- Hand-over and helpers: People panel, dots next to a name; the other person has to accept.
- Without a live connection the roster poll carries `X-Room-Streams`; a counter that moved fires `studyroom:resync` for the round, scene, roles and chat.
- Ten minutes seated calls `recordPresence` (social): today's photo, and an evening beside each friend there.
- Look: panels are coloured tiles. Colours are only set in `RoomStage.module.css` (`--tile --fg --accent --bar`, per `data-panel`/`data-dock-for`); the scene's `tone` (`day`/`dusk`, painted scenes count as dusk) picks the set through `data-tone`. `ui.module.css` keeps dark fallbacks for dialogs. Panels that touch lose the round corners there (`useJoins`).
- `ROOM_SCENES`: five places, each by day and in the evening, generated for the room, no dark layer over them. An open room opens with its `place` by the local hour (`sceneNow`); `sceneId` stays the picture for Home and lists. A new scene id goes in `types.ts`, `backgroundCatalog.ts` and `ALLOWED_SCENES`.
- Other wallpapers in `public/images/studyrooms/scenes`: David Revoy (CC BY 4.0, credit shown in the Scene panel) and karem adem (Unsplash). Keep the credit.

## A room that can be handled (2026-12-30, tests: `client/studyroom/__tests__/roomFeel.test.tsx`; tried with mouse and touch, two people live)
- Every gesture is a second way next to a button, and stands still under reduced motion. Helpers: `src/client/feel/` (`MEMORY/03`).
- Panels (`hooks/useFloating.ts`, `hooks/usePanels.ts`, `room/components/Widget.tsx`): on a computer dragged and thrown by the header, line up with the room, the dock and each other, the last touched on top, places in `localStorage['studyroom:spots']`. Double-click or More → "Put the panels back" sends them home. Dropped on the dock they close; an icon pulled out of the dock brings its panel along. The limits are those of `[data-wall]`, not of the window: the site's bar stands beside it. `.left`, `.right` and `.clock` have no `z-index` on purpose. On phones and narrow windows one panel shows, pulled down to close.
- Timer (`TimerRing.tsx`): before a round starts its end is a dial, once round is an hour; it writes the same setting as the gear. It is a `slider` for keys.
- Tasks (`room/carryTask.ts`): with the mouse onto the timer (picks it, starts an idle clock of one's own, never the one for everybody), onto a day, Tomorrow, Remove. With a finger right is done, left is tomorrow.
- Scene (`RoomBackground.tsx`): pushed sideways for the next, a thumb hung on the wall opens where it lands. It goes through `look.setScene`, so "Change it for everyone" counts. Double-click, or a tap on a phone, leaves only the scene. The scenes beside it load small after 2.5 s.
- `useQuiet`: after a minute without a touch all but the clock and timer fade; off under More → "Dim when I'm working".
- Music and YouTube show only what plays; every list is a page of its own behind it, and the player stays mounted. A moved panel is kept between the name and the row over the dock (`useFloating.ts#clear`).
- Play button: pushed up or down, or the wheel, is the volume. Chat: a message of one emoji blooms at that person's face for everybody in the room (`data-face`), also with the chat closed.
- People (tests: `__tests__/roomPeople.test.tsx`): the row over the dock (`Table.tsx`, tests `Table.test.tsx`) has the round, me and the others: a task has a pencil in front of it, a message is a bubble that goes away. Who has no room for a readable seat is a face in the pile. My own face carried off is my own time (`round.leave`), carried back is the room's; only I see that, the server does not know who follows. A face there opens the list, a face or a name opens `PersonCard` (`tap` for fingers; not for guests). "Bring a friend" (`BringFriends.tsx`, `utils/askIn.ts`) writes to a friend after four seconds in which it can be taken back; closing the panel sends it. It is left out for guests, cohort rooms and private rooms, where the link alone lets nobody in. Phones hand the link to their share sheet.
- Whoever may edit the room writes its name at the top (`RoomName.tsx`). "Remove" asks first, like "Ban". An address without a room is `room/NoRoom.tsx`.
- Sizes: up to 768px the phone, up to 960px the short dock with the panels of a computer, under 500px of height low bars. Where the two columns meet, `inTheWay` puts the oldest panel nobody moved back into the dock, the timer last.
- Lobby: the rows are pulled to look ahead (`Rounds#pull`) with floating offset pill, step buttons (`−30m` / `Now` / `+30m`), and keyboard navigation; rhythm filter pills (`All`, `25 min`, `40–50 min`, `People here`, `utils/lobbyFilter.ts`); on phones the primary CTA sits in thumb reach at the bottom, round rhythms stay visible, and tab swipes show edge hints; other rooms' cards hang on a string (`utils/tug.ts`), show live pulse + tags, and search supports `/` and `Clear filters`.

## Nobody is moved without a yes (2026-12-26, tests: `server/studyroom/__tests__/consent.test.ts`)
- Link-only rooms: the slug is the key (`generateSecretSlug`), new on creation, when a room turns UNLISTED, and on a reset in the settings. Because a slug can change while people are inside, the client asks by room id (`roomKey` in `RoomScreen`) and only shows the slug.
- Blocks: `NOT_FOUND` between a person and the owner (list, view, join, renewal). Two others who blocked each other are left out of each other's roster and faces on the server, and of the chat in the client (`hiddenUserIds`). Whoever may remove people sees everybody.
- Helpers are asked: `RoomController.role` is `HOST_ASKED` / `MODERATOR_ASKED` until they PUT their own `controllers/<me>`; DELETE on it says no or gives the role up. Only `HOST` and `MODERATOR` give power. A change between the two is at once.
- Whoever left a cohort has no role in its rooms, owners too.
- Removed from a private room: the old code no longer works for them, a new link does (`forgetRemovals`). A removal never shortens a ban. A room that turns private admits whoever is inside.
- A no to an offered room tells the owner. If the owner has left it is `DECLINED`, and `closeAbandonedRooms` still closes the room after the day.
- An account with a `UserRestriction` cannot open a room or change its words (`assertMayWrite`). The history leaves out joins.

## Cohort events

- An event is a room with `startsAt` and `endsAt` in a cohort; nothing else is stored but who said they would come (`RoomGoing`). Server: `server/studyroom/events.service.ts`. Client and contract: `shared/events/` (`Events`, `OpenNow`, `EventButton`; query key `['cohort-events', cohortId]`).
- Routes: `GET/POST /api/cohort/<id>/events`, `PUT {going}` and `DELETE /api/cohort/<id>/events/<roomId>`. Home gets its line from `GET /api/studyroom?...&events`.
- Any member plans one (not the shared guest): up to 30 days ahead, 2 upcoming per cohort, none within 10 minutes of another of theirs. `createRoomIn(..., event)` is the only way to set the times; the ordinary create route cannot.
- Doors: `studyroom.policy.ts` lets people in from 10 minutes before the start until the end (`EVENT_NOT_OPEN`, `EVENT_OVER`); whoever is inside at the end stays. `room-access.ts#listedNow` keeps every other event off all room lists. An event that is over and empty is closed when somebody loads the cohort's events. It never reopens, and its listing cannot change. A block hides host and event from each other, and the room with it.
- Timer: `sprint.service.ts#joinEventSprint`, called when a sprint is read. The first one there from `startsAt` on starts it, everybody in the room is on it, it ends at `endsAt`; stopped by a host it stays stopped. Nobody can start a sprint before the event starts.
- Day: `countPresence` on lease renewal. Ten unbroken minutes from the start (a gap longer than the 90 s lease begins again) count through `social/server/days.ts#showUp`.
- Messages: planning puts one silent `event` card in the cohort's chat, if it has one; calling it off marks the card and tells whoever said they would come (`event_off`). The first join tells whoever said they would come and is not there, once (`tellFirstIsIn`).
- Tests: `server/studyroom/__tests__/events.test.ts` (Postgres in the process), `shared/events/__tests__/Events.test.tsx`.
