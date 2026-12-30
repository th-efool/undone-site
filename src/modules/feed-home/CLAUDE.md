# Module: feed-home

Feed engine, personal feeds, channel preferences, explore, home dashboard.

Work from this folder: `cd src/modules/feed-home && claude`. Stay inside it unless a task names another path.
Deeper notes (read on demand, keep current): `./MEMORY.md`.

## Layout
- `client/`: explore, home
- `server/`: feed, home
- `shared/`: feed

## Entry points outside this folder (Next.js requires routes in src/app)
- `src/app/(dashboard)/home/**`
- `src/app/(dashboard)/explore/**`
- `src/app/api/feed/**`
- `src/app/api/explore/**`
- `src/app/api/people/**`

## Depends on
- cohort/shared
- cohort-builder/shared
- social/shared (the creatures)
- Platform (shared by all modules): `src/server/infrastructure`, `src/client/components`, `src/shared/lib`, `src/shared/api`, `prisma/`.

## Boundary rules
- Other modules may import only this module's `shared/` layer.
- Do not import another module's `client/` or `server/` (ESLint warns).
- Import with `@/src/modules/feed-home/...` or relative paths within this module.

## Verify
```
npx vitest run src/modules/feed-home
npx tsc --noEmit --incremental false
```
