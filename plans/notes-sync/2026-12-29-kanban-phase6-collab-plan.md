# Kanban Phase 6: Members, Comments & Live Editing Plan

Status: **Proposed (follow-up to Phases 1–5 shipped on `notes-kanban`, 2026-12-29).**

## 1. Current State & Why Phase 6 Is Scoped Separately

Phases 1–5 deliver Undone's complete local-first personal Kanban board (desktop & native phone UI, Week/Day planner, card focus timer, Tasks/Calendar sync, Table & swimlane Rows, Automations & spaced revision, Trello import, PNG/CSV/MD/ICS exports, covers, files, and custom fields).

When a board is shared today (`/notes/s/<shareId>`):
- **Works today:** Shared boards preserve column hues, WIP limits, folding, labels, background, day limit, custom fields, cover images, checklists, and Markdown notes (`src/modules/notes/shared/sharing.ts`, `src/modules/notes/client/sharing/content.ts`). Viewers see the Board view, can fold and unfold columns for themselves, and can open cards to read their details; the Week and Table views and filters are hidden for them (`isReadOnly`), or click **Save to my notes** (`copy.ts`) for an independent personal copy.
- **Why live co-editing, assignees, and comments are not turned on yet:**
  1. **Ephemeral relay vs. durable authority:** `src/modules/notes/server/collab/collabHub.ts` (`MAX_ROOMS = 200`, `RING_BUFFER = 120`) is an in-memory SSE/Centrifugo relay that does **not** persist mutations to MongoDB `shared_note_contents` or reconcile back into the owner's IndexedDB + GitHub personal workspace (`undone/notes/<id>.json`). Turning on ephemeral edits on a board would show edits that vanish on reload or overwrite when the owner's `noteSharing.ts` pushes its next snapshot 10 seconds later.
  2. **Read-only ACLs:** `SharedNote` in Postgres (`prisma/schema.prisma`) models read audiences (`open` link + `SharedNoteCohort`), with no `SharedNoteMember` editor role or per-card permission guard.
  3. **Zero fake UI rule:** Per product rules, no member picker, comment box, or "Live collab" button is shown on Kanban boards until durable server backing exists.

---

## 2. Architecture for Phase 6

### 2.1 Board Members & Roles (Postgres)
1. Add `SharedNoteMember` table (`shared_note_id`, `user_id`, `role: 'viewer' | 'commenter' | 'editor'`, `added_at`) and optional cohort-level `role` on `SharedNoteCohort` (default `'viewer'`).
2. Expose member management in `ShareDialog` when `note.contentType === 'kanban'`: invite mutual friends or cohort peers as **Editor** or **Commenter**, and expose `members: SharedOwner[]` on `SharedNoteView` and board host props.
3. Add `assigneeIds?: string[]` to `KanbanCard` in `contracts.ts` (already forward-compatible via `z.looseObject`). Render compact `Face` avatars on cards and an assignee filter chip only when `members.length > 1`.

### 2.2 Card Comments & Activity Notifications (Postgres + Mongo)
1. Store comments in a dedicated `SharedNoteComment` table (`id`, `shared_note_id`, `card_id`, `author_id`, `body`, `created_at`, `updated_at`, `deleted_at`) rather than inside the owner's personal Git blob, so commenters never need write access to the owner's private GitHub repository.
2. Routes under `/api/notes/shared/[id]/comments`:
   - `GET`: returns comments grouped by `cardId` for anyone passing `readable(me, id)`.
   - `POST` / `PATCH` / `DELETE`: requires `'commenter' | 'editor'` (or owner), CSRF origin check (`validateMutationOrigin`), rate limit, and `UserBlock` check.
3. Fan out new/edited comment events over `collabHub` (`notes:collab:<shareId>`) and trigger `tell()` notifications when `@username` is mentioned or a card's assignee receives a comment.

### 2.3 Durable Live Board Co-Editing (Op-Log + 3-Way Merge)
1. **Board Operation Schema (`packages/notes-board/src/NotesKanban/collabOps.ts`):**
   Define deterministic, commutative operations with Lamport/HLC timestamps `(hlc, peerId)`:
   - `upsert_card` / `patch_card` (per-field LWW register keyed by `(cardId, fieldName)`)
   - `move_card` (fractional order key or `(columnId, afterCardId)` causal placement)
   - `toggle_step` (keyed by `(cardId, stepId)` so two people ticking different checklist steps on the same card never overwrite each other)
   - `upsert_column` / `patch_column` / `reorder_column` / `upsert_label`
2. **Server Authority (`POST /api/notes/shared/[id]/ops`):**
   - Authorize `'editor'` role on `SharedNote`.
   - Apply validated ops inside `hold(tx, id)` (`SELECT ... FOR UPDATE` on `shared_notes`) against MongoDB `shared_note_contents`, increment `version`, append to a bounded `shared_note_ops` table for reconnect catch-up, and broadcast via `collabHub.publish`.
3. **Owner Local-First Reconciliation (`noteSharing.ts` + `LocalWorkspace`):**
   - When a board has active editors, the owner's tab subscribes to `/ops?since=<version>` and applies remote ops into IndexedDB via a 3-way merge (`mergeKanbanNoteData(base, local, remote)`), then queues the merged `KanbanNoteRecord` to the owner's GitHub outbox so the owner's private Git repo remains a complete backup.
4. **Live Presence:**
   - Broadcast which card a peer currently has open or is dragging (`presence.openCardId`, `presence.draggingCardId`) over `collabHub`, rendering subtle avatar rings on active cards.

---

## 3. Rollout & Verification Slices

1. **Slice 6A — Members & Assignees:** Prisma migration for `SharedNoteMember`, `ShareDialog` role selector, `assigneeIds` on cards, avatar pills & "Assigned to me" filter.
2. **Slice 6B — Card Comments:** `SharedNoteComment` CRUD + realtime SSE stream + `@mention` notifications, rendered in `CardEditor` / `CardView` only on shared boards.
3. **Slice 6C — Live Multi-User Board Editing:** `mergeKanbanNoteData` unit & property tests (concurrent step ticks, concurrent moves, offline reconnect), durable `/ops` route, owner IndexedDB/GitHub sync bridge, and multi-browser Playwright verification (`maya.localhost` + `arjun.localhost`).
