# Study Rooms — completion plan (2026-12-08)

Branch: `studyroom-complete` from `origin/master` @ `4029dcdd`.
Scope: `src/modules/studyroom/**`, thin routes in `src/app/(dashboard)/studyroom/**` and `src/app/api/studyroom/**`, `prisma/schema.prisma` (+ SQL script).

## 1. Audit summary (what exists)

| Area | State at `4029dcdd` |
|---|---|
| Create | `roomManagementService.createRoom` provisions room + channel + stream + environment + audit in one tx; quota (3 open standalone, 10/day); DRAFT/OPEN; LISTED/UNLISTED. Works. |
| Join | `studyRoomService.joinRoom` (POST `/api/studyroom` `action:join`): user lock + room lock, eligibility (status, ban/kick cooldown, cohort enrolment, distinct-user capacity), single-room participant row, tab leases with generation fencing, idempotent `requestId`. Works. |
| Leave | `leaveRoom`: per-tab and global; generation/room fencing; emits `room.participant.left`. Works. Last member leaving leaves an empty, still-OPEN persistent room (intended). |
| Hosting | `RoomController` row (`HOST`/`MODERATOR`). Host = environment + group-sprint control, only while holding a live lease. Works. |
| Ownership | Durable `StudyRoom.ownerId`; propose → accept/cancel transfer with revision fencing and 24h expiry. **No path when the owner wants to leave/step down.** |
| Moderation | Kick (2 min cooldown) and ban (timed/indefinite), hierarchy check, outbox `participant.left` with `KICKED`/`BANNED`; client exits on self-kick. |
| Realtime | `room.governance.changed`, `room.participant.*` via transactional outbox → messaging worker → Centrifugo `room:<id>:g<gen>`; client refetches bootstrap/roster. |
| Privacy | LISTED (directory) / UNLISTED (link only = slug). **No invite-only rooms, no invite links.** |
| UI | Directory, create modal, room stage, roster with actions menu (Make/Revoke Host, Kick, Ban), settings modal (settings, controllers, transfer, audit), leave dialog. |

## 2. Issue register

| ID | Sev | Area | Issue | Phase |
|---|---|---|---|---|
| SR-01 | High | Roles | No single permission matrix; capabilities are hand-computed in `evaluateCapabilities`, the governance service and the UI separately, so they drift (e.g. platform-admin vs owner, cohort governor). | P1 |
| SR-02 | High | Roles | Moderators cannot grant/revoke HOST, although they outrank hosts; only the owner can. | P1 |
| SR-03 | High | Roles | `setController` accepts a banned / cooling-down target, and a user outside a private room. | P1/P3 |
| SR-04 | High | Moderation | Banning a moderator/host leaves their `RoomController` row: unban silently restores authority; a banned recipient's pending ownership transfer stays acceptable. | P1 |
| SR-05 | Med | Ownership | Accepting a transfer leaves the new owner's stale `RoomController` row and drops the former owner to plain participant with no authority. | P1 |
| SR-06 | Med | Roles | `getControllers` resolves the actor's role and ignores it: any signed-in user can list a room's controllers. | P1 |
| SR-07 | High | Ownership | Owner cannot leave/step down: no succession. Leaving keeps ownership, so the room is stranded if the owner never returns. | P2 |
| SR-08 | Med | Ownership | No auto-successor selection rule (moderator → host → longest present participant). | P2 |
| SR-09 | High | Privacy | No invite-only rooms; UNLISTED is protected only by an unguessable slug, and titles derive slugs. | P3 |
| SR-10 | High | Privacy | No invite links (create, copy, rotate/revoke); no admission record, so rotating cannot invalidate a leaked link while keeping admitted members. | P3 |
| SR-11 | Med | Privacy | Ban/kick must revoke private-room admission. | P3 |
| SR-12 | Med | UI | Roster menu offers no Make/Revoke Moderator or Offer ownership; menu gating uses raw role props, not the shared matrix. | P4 |
| SR-13 | Med | UI | Leave dialog has no owner-specific flow (step down + pick successor). | P4 |
| SR-14 | Med | UI | Settings has no Private option and no invite-link panel; room page ignores `?invite=`; admission screen lacks `INVITE_REQUIRED` copy. | P4 |

Edge cases checked (no change needed unless noted): last member leaving (room stays OPEN, onlineCount 0); host disconnecting (host authority lapses with the lease, sprint/env continue); kicked user rejoining (blocked for 2 min, then allowed); banned user rejoining (blocked until expiry/unban; P1 strips roles, P3 strips admission); concurrent joins at capacity (room row lock + distinct-lease count inside the tx); owner stepping down concurrently with a transfer accept (both take the room lock and recheck `ownerId`; P2 cancels pending transfers).

## 3. Role and permission matrix

Roles: **OWNER** (durable, one per room), **MODERATOR** (delegated), **HOST** (delegated, needs a live lease for host powers), **PARTICIPANT** (live lease), **VIEWER** (signed-in, not in room; shared guest accounts are always VIEWER and can never join). Platform admins act as OWNER except for transfer/step-down; cohort creators/moderators act as MODERATOR.

| Action (`RoomAction`) | OWNER | MODERATOR | HOST | PARTICIPANT | VIEWER |
|---|---|---|---|---|---|
| `room.view` (bootstrap preview) | ✓ | ✓ | ✓ | ✓ | if eligible/listed/invited |
| `room.join` | ✓ | ✓ | ✓ | ✓ | if eligible |
| `room.chat` / `sprint.join` / `goal.publish` | ✓ | ✓ | ✓ | ✓ | – |
| `environment.control` / `sprint.control` (live lease) | ✓ | ✓ | ✓ | – | – |
| `participant.remove` (lower rank only) | ✓ | ✓ | – | – | – |
| `participant.ban` / `participant.unban` | ✓ | ✓ | – | – | – |
| `role.assignHost` / `role.revokeHost` | ✓ | ✓ | – | – | – |
| `role.assignModerator` / `role.revokeModerator` | ✓ | – | – | – | – |
| `invite.view` / `invite.rotate` | ✓ | ✓ | – | – | – |
| `room.edit` (settings, listing) | ✓ | – | – | – | – |
| `room.lifecycle` (publish/close/reopen/archive) | ✓ | – | – | – | – |
| `audit.view` / `controllers.view` | ✓ | ✓ | – | – | – |
| `ownership.transfer` / `ownership.stepDown` | ✓ (durable owner only) | – | – | – | – |
| `ownership.accept` | designated recipient only | | | | |

Target hierarchy (remove/ban/revoke): actor rank must be strictly greater than target rank: OWNER 4 > MODERATOR 3 > HOST 2 > PARTICIPANT = VIEWER 1.

## 4. Server-side enforcement design

- New client-safe `shared/studyroom/permissions.ts`: `RoomAction`, `ROOM_PERMISSION_MATRIX`, `roleCan(role, action)`, `ROLE_RANK`, `outranks(actor, target)`. Both the server and the UI import it, so a single table decides.
- `studyroomPolicy.effectiveRole(resolved)`: platform admin → OWNER-equivalent, cohort governor → at least MODERATOR. `studyroomPolicy.assertCan(room, userId, action, tx?)` throws `RoomForbiddenError`.
- `evaluateCapabilities` derives every flag from the matrix and adds `canAssignHost`, `canAssignModerator`, `canManageInvites`, `canStepDown`, `canViewAudit`.
- Every governance mutation re-resolves actor + target **inside** the transaction after `lockRooms`, so role changes racing with the mutation are fenced (already the pattern for kick/ban; extend to controllers, step-down, invites).
- Routes stay thin: authenticate → resolve room → call service → map `StudyRoomError`.

## 5. Data model and migration

```prisma
model StudyRoom { ... inviteCode String? @unique  admissions RoomAdmission[] }
model RoomAdmission {
  studyRoomId String; userId String; grantedById String?; createdAt DateTime @default(now())
  @@id([studyRoomId, userId]) @@index([userId]) @@map("room_admissions")
}
```
- `listing` gains `'PRIVATE'` (string column, no enum change).
- SQL: `prisma/sql/messaging/studyroom-private-invites.sql` (idempotent `ALTER TABLE ... ADD COLUMN IF NOT EXISTS`, `CREATE TABLE IF NOT EXISTS`, unique index). Owner and controllers need no admission row. Creating a PRIVATE room, or switching to PRIVATE, generates an `inviteCode` (24 url-safe chars from `crypto.randomBytes`).
- Then `npx prisma generate`.

## 6. Realtime events

Reuse `room.governance.changed` (payload `{roomId, kind}`) for: controller assign/revoke, ownership accept, **step-down** (`kind:'OWNERSHIP_SUCCEEDED'`, `newOwnerId`), invite rotation (`kind:'INVITE_ROTATED'`). Clients already refetch bootstrap and roster on this event, so promoted and demoted peers update without new channels. Kick/ban keep `room.participant.left` with `KICKED`/`BANNED`.

## 7. Pages, routes and UX flows

API (new):
- `POST /api/studyroom/[roomSlug]/ownership/step-down` `{successorUserId?, leave?: boolean}` → `{newOwnerId}`.
- `GET /api/studyroom/[roomSlug]/invite` → `{inviteCode, url}` (managers); `POST` rotates.
- `POST /api/studyroom` `action:join` accepts `inviteCode`; `GET /api/studyroom/[roomSlug]?invite=` passes it to bootstrap.

API (modified): controllers PUT/DELETE use the matrix (moderators may manage HOST); `GET controllers` is managers only.

Pages: `/studyroom/[roomSlug]?invite=CODE` (modified): RoomScreen forwards the code to bootstrap and join. No pages removed or added: the room page and settings modal cover the flows.

UX flows:
1. **Create private room** → settings shows the invite link → Copy. Rotate shows a confirmation ("old link stops working; people already admitted keep access").
2. **Invitee** opens the link → preview with Join → joins → admission recorded → can return later without the code.
3. **Outsider without a code** → 404 (private rooms do not leak existence).
4. **Roster menu** (rank-gated): Make/Revoke Host (owner, moderator), Make/Revoke Moderator (owner), Offer ownership (owner), Remove, Ban.
5. **Owner leaves** → the dialog offers "Leave (stay owner)" or "Hand over & leave", with a successor picker defaulting to the auto-pick. Success refreshes peers via realtime.
6. **Denied screen** reasons include `INVITE_REQUIRED`.

## 8. Phases

### P1 — Permission matrix and governance correctness (SR-01..06)
- Add `permissions.ts`; refactor policy `evaluateCapabilities`, `assertTargetHierarchy` to it; new capability flags.
- Governance: HOST manageable by moderators; reject restricted targets; ban strips controller row and cancels transfers addressed to the target; accept removes recipient controller row and makes former owner MODERATOR; `getControllers` managers only.
- Tests: `permissions.test.ts` (full matrix × actions, hierarchy); governance tests for each fix.
- Exit: vitest studyroom + route tests green, tsc clean.

### P2 — Ownership succession (SR-07, SR-08)
- `roomGovernanceService.stepDownAsOwner(roomId, actorId, {successorUserId?})` + `pickSuccessor` (moderator by assignment age → host → longest-joined live participant; excludes banned, non-enrolled). No candidate → `RoomConflictError('No eligible successor — close the room instead')`. Former owner becomes MODERATOR unless leaving. Cancels pending transfers; audit `OWNERSHIP_SUCCEEDED`; governance event.
- Route `ownership/step-down`.
- Tests: auto-pick ordering, explicit successor validation, no-successor conflict, non-owner forbidden, concurrent ownerId change → conflict.

### P3 — Private rooms and invite links (SR-03, SR-09..11)
- Schema + SQL + generate. Policy eligibility `INVITE_REQUIRED` for PRIVATE when no owner/controller/governor/admission and no valid code. `joinRoom` accepts `inviteCode` → upserts admission in-tx. Bootstrap honours code; hides private rooms otherwise. Create/settings generate a code on PRIVATE. Invite service `getInvite`/`rotateInvite`. Ban/kick delete admission. Discovery already filters to LISTED.
- Tests: eligibility matrix for private (owner, controller, admitted, code valid/invalid/rotated, banned with code), rotate keeps admissions, ban deletes admission, invite route permissions.

### P4 — UI/UX (SR-12..14)
- `ParticipantActionsMenu` driven by `roleCan`/`outranks` with Moderator and Offer-ownership items; settings Privacy select gains Private + invite panel; `LeaveRoomDialog` owner variant with successor; RoomScreen `INVITE_REQUIRED` copy and `?invite=` passthrough; repository methods.
- Tests: menu items per viewer role, leave dialog owner variant, settings invite panel.

### P5 — Docs and PR
- Update `src/modules/studyroom/MEMORY.md` (authority contract, routes) and changelog in `MEMORY/06_STATUS_AND_CHANGELOG.md`; push; PR.

Verification per phase: `npx vitest run src/modules/studyroom src/app/api/studyroom` and `npx tsc --noEmit --incremental false`.
Not verifiable here: live two-browser Centrifugo runs and a real PostgreSQL migration apply (the SQL is idempotent; apply it to staging before deploy).
