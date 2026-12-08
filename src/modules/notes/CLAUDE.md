# Module: notes

Local-first notes / personal workspace, GitHub sync, offline storage.

Work from this folder: `cd src/modules/notes && claude`. Stay inside it unless a task names another path.
Deeper notes (read on demand, keep current): `./MEMORY.md`.

## Layout
- `client/`: notes, personal-workspace
- `shared/`: personal-workspace

## Entry points outside this folder (Next.js requires routes in src/app)
- `src/app/(dashboard)/notes/**`
- `src/app/api/personal-workspace/**`
- `src/app/api/workspace/**`

## Depends on
- packages/notes-board
- src/server/infrastructure/github
- Platform (shared by all modules): `src/server/infrastructure`, `src/client/components`, `src/shared/lib`, `src/shared/api`, `prisma/`.

## Boundary rules
- Other modules may import only this module's `shared/` layer.
- Do not import another module's `client/` or `server/` (ESLint warns).
- Import with `@/src/modules/notes/...` or relative paths within this module.

## Verify
```
npx vitest run src/modules/notes
npx tsc --noEmit --incremental false
```
