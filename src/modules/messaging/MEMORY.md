# messaging — module memory

> Read on demand (not auto-loaded). Current truth only; update in the same turn as the code. Budget ≤ 300 lines.

## Messaging and Centrifugo Subsystem

Terse, path-first operational guide to the durable messaging backend, outbox dispatcher, Centrifugo v6 real-time distribution, rate limiting, and observability.

## 1. Authoritative Architecture & Boundaries

- **PostgreSQL**: Authoritative source of truth for messages, channels, conversations, participants, receipts, reactions, rate limits, attachments, and focus sessions.
- **Centrifugo OSS v6.10.0**: Ephemeral WebSocket pub/sub broker. Broadcasts committed events; never stores authoritative data.
- **Outbox Pattern**: All state mutations commit an event atomically to `messaging_outbox`. The background dispatcher claims events (`SKIP LOCKED`), dispatches to Centrifugo via HMAC-signed proxy or HTTP broadcast, and marks dispatched.
- **Access Generation Barriers**: When membership changes (leave, kick, ban), `accessGeneration` increments in DB. Centrifugo channel subscriptions are formatted `scope:id:g{generation}`. Channels with mismatched generation tokens are rejected immediately on subscription/refresh.
- **Fail Closed**: Missing production secrets, unauthenticated callers, public viewers, or deleted/banned members fail closed with 401/403.

## 2. Key Paths & Source Files

### Domain & Services (`src/modules/messaging/server/messaging/`)
- `contracts.ts`: Canonical types, error classes (`MessagingForbiddenError`, `MessagingNotFoundError`, `MessagingConflictError`, `MessagingRateLimitError`), channel naming helpers.
- `message.service.ts`: Send message, idempotent retry with `clientRequestId`, monotonic sequence numbering, content sanitization (4k char limit, null byte stripping).
- `rate-limiter.service.ts`: Atomic PostgreSQL sliding-window rate limiting with category budgets and RFC-standard headers.
- `metrics.service.ts`: System health classification (`healthy`, `degraded`, `critical`), dead-letter counts, oldest delivery age, Prometheus metrics export.
- `sanitizer.ts`: Message content length clamping, control character removal, safe URL scheme validation.
- `logger.ts`: Structured JSON logging with automatic token, JWT, API key, and password redaction.
- `outbox-dispatcher.ts`: Supervised outbox claiming, fencing tokens, exponential retry backoff, dead-letter threshold.

### The messages page (`src/modules/messaging/server/chat/`, `/api/chat/**`)
- Contract: `shared/chat.ts`. Every route goes through `chatRoute` (`src/app/api/chat/handle.ts`): sign-in, origin, the guest only looks, errors in plain words.
- Membership is decided in `access.ts` (`chatsOf`, `enter`) and nowhere else; what somebody can see of a chat in `view.ts` (`visible`: joined later, cleared, hidden).
- `Conversation.askedId` says who still has to say yes. `declinedAt` with nobody asked means the two were friends and are not any more: the next message is a question again.
- Invitations: 200 people a day each; a no holds 30 days for that group (the link still works); taking somebody out ends the invitations they sent. When the group's link asks first, so does an invitation from a plain member.
- Handing over a group is an offer: a `ConversationInvitation` with status `OWNER`, 7 days, one at a time. Roles change when it is accepted (`requests.ts#answerOffer`). An owner who leaves still hands over by itself.
- A planned message that cannot go out lands in its writer's own notes, with a note for the dot.
- The page asks (`sync.ts`), nothing is pushed: no Centrifugo events are written here. Whatever changes a message bumps `Message.updatedAt`, a chat `Channel.updatedAt`, a group's shape `Conversation.updatedAt`, my own view `ChannelUserState.updatedAt`. Idle is one query. Typing leaves `updatedAt` alone.
- Other modules write through `chatCards.repo.ts` (`postCard`, `changeCard`); the caller sends the note.
- Files: GridFS bucket `chat_files`, parts of 4,000,000 bytes, one chunk each. The protocol is described at `receive` in `files.ts`. Forwarded copies share the bytes.
- Raw SQL with fragments must be one object: `prisma.$queryRaw(Prisma.sql\`…\`)`. With the plain tag Turbopack's second Prisma runtime binds the fragment as a value (42601), and tests do not notice.
- Tests run on PGlite with the real Prisma client (`chat/__tests__/database.ts`): `npx vitest run src/modules/messaging/server/chat src/app/api/chat`.

### How the page is handled (`src/modules/messaging/client/chat/`)
- Dual theme (`src/modules/social/shared/social-theme.css`): `/social` is unlocked from Tier-1 `ROUTE_THEME_CONFIG` so `useTheme()` switches between Soft Ivory & Royal Indigo (`light`) and Midnight Lounge (`dark`) across the shell, Today, rooms, floating Info Drawer, and `body[data-social-mist]` portals (`PaperMenu`/`PaperSheet`).
- UX features: `ChatList` auto-folds empty unpinned groups into `Quiet rooms · N`; `Results` and `Finder` (`⌘F`) provide 1-tap facet chips (`Links`, `Pins`, `Polls`, `Files`); `Bubble` renders zero-fetch Link Artefact Cards and hover quick-reactions (`❤️ 👍 🔥`); `Talk` jump-to-bottom stops at the unread bar first.
- What a lifted chat or message can be put on is decided in `list/loadRow.ts` and `room/loadMessage.ts`, with the same permissions as the menus. A guest lifts nothing.
- Mouse: a chat onto a friend starts a group, onto a group invites, onto the page opens; a message onto the writing line answers, onto a chat sends it on (with Undo). On words the mouse has to rest first, so they can still be selected.
- Fingers: a row to the right is read or unread, to the left archived; a message to the right answers; hold for the menu and keep moving to carry; two taps are a heart; the chat pushed right goes back, pulled left shows what it is about. The list stays laid out under an open chat, so it keeps its place.
- The microphone locks 64px up and is thrown away to the left.

### Internal & Realtime Routes (`src/app/api/`)
- `src/app/api/internal/messaging/health/route.ts`: Private subsystem health check (gated by `x-internal-secret`).
- `src/app/api/internal/messaging/metrics/route.ts`: Prometheus scrape endpoint.
- `src/app/api/realtime/subscriptions/route.ts`: subscription authorization (verifies session, enrollment, access generation).
- `src/app/api/realtime/token/route.ts`: Client connection JWT token issuer.
- `src/app/api/channels/[channelId]/messages/route.ts`: the chat inside study rooms, and only that.
- Pages open the live connection only under `/studyroom` (`DashboardShell`).

### SQL Schemas (`prisma/sql/messaging/`)
- `prisma/sql/messaging/messaging-durability.sql`: Core messaging, conversations, outbox, deliveries.
- `prisma/sql/messaging/messaging-invitations-and-restrictions.sql`: Invitations, bans, restrictions.
- `prisma/sql/messaging/messaging-phase6-direct-and-group.sql`: DMs, groups, participants.
- `prisma/sql/messaging/messaging-phase7-interactions.sql`: Reactions, read watermarks, edits.
- `prisma/sql/messaging/messaging-phase8-studyroom.sql`: Room leases, participant fencing.
- `prisma/sql/messaging/messaging-phase9-attachments-notifications.sql`: Upload scanning, private attachments.
- `prisma/sql/messaging/messaging-phase10-advanced.sql`: Shared sprints, room revisions, search indices.
- `prisma/sql/messaging/messaging-phase11-hardening.sql`: Rate limit buckets table and indexes.
- `prisma/sql/messaging/studyroom-phase1-product-foundation.sql`: Study room catalog, themes, sessions.

### Infrastructure (`infra/centrifugo/`)
- `infra/centrifugo/centrifugo.config.json`: Centrifugo v6 namespace & proxy config.
- `infra/centrifugo/docker-compose.yml`: Self-hosted Centrifugo service definition.
- `infra/centrifugo/nginx.conf`: TLS & WebSocket reverse proxy config.
- `infra/centrifugo/README.md`: HA Redis/Valkey scaling guide.

## 3. Verification & Test Commands

```bash
# Focused messaging test suite
npx vitest run src/modules/messaging/server/messaging/ src/app/api/internal/messaging/

# Individual suites
npx vitest run src/modules/messaging/server/messaging/__tests__/message-durability.test.ts
npx vitest run src/modules/messaging/server/messaging/__tests__/rate-limiter.test.ts
npx vitest run src/modules/messaging/server/messaging/__tests__/chaos-and-faults.test.ts
npx vitest run src/modules/messaging/server/messaging/__tests__/security-and-abuse.test.ts
npx vitest run src/app/api/internal/messaging/__tests__/health-and-metrics-routes.test.ts
npx vitest run src/modules/messaging/server/messaging/__tests__/load-harness.test.ts
npx vitest run src/modules/messaging/server/messaging/__tests__/readiness-probe.test.ts

# Readiness probe
npm run messaging:readiness

# Load benchmark execution
npm run messaging:load -- --tier=65 --seconds=2
npm run messaging:load -- --tier=650 --seconds=2 --burst --worker-kill
```

## 4. Measured Capacity Limits & SLOs
- Capacity report: `docs/messaging-capacity-and-cost-report.md`
- Single Node Centrifugo (1 vCPU / 2GB): up to ~1,500 active conns.
- Multi-node scale-out: requires Valkey / Redis shared engine.
- SLOs passed: Message acceptance p95 ≤ 750ms (0.13ms observed), transit p95 ≤ 1000ms (31ms observed), 0 lost messages (LOAD-01), 0 duplicates.

## 5. Operational Release Package & Runbooks
- Operational handoff & 12 mandatory runbooks: `docs/messaging-operational-release-package.md`
- Full test ID matrix verified: AUTH-01 through LOAD-01 (43 acceptance test targets).
- Implementing lead completion checklist: all 22 checklist items passed.
