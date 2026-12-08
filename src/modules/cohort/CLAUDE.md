# Module: cohort

Cohort viewer, questline/tabs, playback ("play"), progress tracking.

Work from this folder: `cd src/modules/cohort && claude`. Stay inside it unless a task names another path.
Deeper notes (read on demand, keep current): `./MEMORY.md`.

## Layout
- `client/`: cohort, play
- `server/`: cohort, progress

## Entry points outside this folder (Next.js requires routes in src/app)
- `src/app/(dashboard)/cohort/**`
- `src/app/(dashboard)/play/**`
- `src/app/api/cohort/**`
- `src/app/api/progress/**`
- `src/app/api/channels/**`

## Depends on
- cohort-builder/shared
- feed-home/shared
- Platform (shared by all modules): `src/server/infrastructure`, `src/client/components`, `src/shared/lib`, `src/shared/api`, `prisma/`.

## Boundary rules
- Other modules may import only this module's `shared/` layer.
- Do not import another module's `client/` or `server/` (ESLint warns).
- Import with `@/src/modules/cohort/...` or relative paths within this module.

## Verify
```
npx vitest run src/modules/cohort
npx tsc --noEmit --incremental false
```
