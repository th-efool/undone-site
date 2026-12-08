# Module: messaging

DMs/conversations, Centrifugo realtime, notifications, attachments, messaging worker.

Work from this folder: `cd src/modules/messaging && claude`. Stay inside it unless a task names another path.
Deeper notes (read on demand, keep current): `./MEMORY.md`.

## Layout
- `client/`: message
- `server/`: attachments, messaging, notifications

## Entry points outside this folder (Next.js requires routes in src/app)
- `src/app/(dashboard)/message/**`
- `src/app/api/messages/**`
- `src/app/api/conversations/**`
- `src/app/api/notifications/**`
- `src/app/api/attachments/**`
- `src/app/api/realtime/**`

## Depends on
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
