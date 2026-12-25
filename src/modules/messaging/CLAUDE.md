# Module: messaging

The /social page: chats with friends and groups, everything in them, and the way in to Today (body doubling, from `social`). Also the live connection study rooms use, notes (notifications) and its worker.

Work from this folder: `cd src/modules/messaging && claude`. Stay inside it unless a task names another path.
Deeper notes (read on demand, keep current): `./MEMORY.md`.

## Layout
- `client/chat/`: the page. `store` (what the page knows), `api`, `useAddress` (`?chat= ?to= ?join= ?cohort= ?text=`), and `menus/ dialogs/ panel/ viewer/ emoji/`
- `server/chat/`: everything behind `/api/chat/**`; `access` decides who may see and do what, use it first
- `server/messaging/`: the live connection and the chat inside study rooms. `server/notifications/`
- `shared/chat.ts`: the contract between page and server, and the addresses other modules link to

## Entry points outside this folder (Next.js requires routes in src/app)
- `src/app/(dashboard)/social/**`; `src/app/(dashboard)/message` only leads there
- `src/app/api/chat/**`, `src/app/api/notifications/**`, `src/app/api/realtime/**`
- `src/app/api/channels/[channelId]/messages`: study rooms only. Other chats answer 404 there, because it knows nothing of blocks, mutes or cleared history.

## Depends on
- social/shared (people, cards, Today)
- src/server/infrastructure/realtime
- src/server/messaging-worker.ts
- Platform (shared by all modules): `src/server/infrastructure`, `src/client/components`, `src/shared/lib`, `src/shared/api`, `prisma/`.

## Boundary rules
- Other modules may import only this module's `shared/` layer.
- Do not import another module's `client/` or `server/` (ESLint warns).
- Import with `@/src/modules/messaging/...` or relative paths within this module.

## Verify
```
npx vitest run src/modules/messaging
npx tsc --noEmit --incremental false
```
The `server/chat` tests run on a database in memory (PGlite) and are heavy: on a busy machine run its three files one by one.
