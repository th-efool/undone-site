# Module: cohort-builder

Cohort creation studio, curriculum planning, intake, text/source pipeline, workers.

Work from this folder: `cd src/modules/cohort-builder && claude`. Stay inside it unless a task names another path.
Deeper notes (read on demand, keep current): `./MEMORY.md`.

## Layout
- `client/`: cohortBuilder
- `server/`: cohort-builder, cohort-creation
- `shared/`: cohort-builder, cohort-creation, curriculum

## Entry points outside this folder (Next.js requires routes in src/app)
- `src/app/(creation)/quest/**`
- `src/app/api/cohort-builder/**`
- `src/app/api/import/**`
- `src/app/api/blocks/**`

## Depends on
- src/server/infrastructure/ai
- packages/interaction-builder
- Platform (shared by all modules): `src/server/infrastructure`, `src/client/components`, `src/shared/lib`, `src/shared/api`, `prisma/`.

## Boundary rules
- Other modules may import only this module's `shared/` layer.
- Do not import another module's `client/` or `server/` (ESLint warns).
- Import with `@/src/modules/cohort-builder/...` or relative paths within this module.

## Verify
```
npx vitest run src/modules/cohort-builder
npx tsc --noEmit --incremental false
```
