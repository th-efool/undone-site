# Module: landing

Public marketing site ("A Day, Undone"), sections, motion system.

Work from this folder: `cd src/modules/landing && claude`. Stay inside it unless a task names another path.
Deeper notes (read on demand, keep current): `./MEMORY.md`.

## Layout
- `client/`: landing

## Entry points outside this folder (Next.js requires routes in src/app)
- `src/app/(landing)/**`

## Depends on
- cohort-builder/shared (demo curriculum shapes)
- Platform (shared by all modules): `src/server/infrastructure`, `src/client/components`, `src/shared/lib`, `src/shared/api`, `prisma/`.

## Boundary rules
- Other modules may import only this module's `shared/` layer.
- Do not import another module's `client/` or `server/` (ESLint warns).
- Import with `@/src/modules/landing/...` or relative paths within this module.

## Verify
```
npx vitest run src/modules/landing
npx tsc --noEmit --incremental false
```
