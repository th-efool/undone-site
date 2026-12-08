# Module: studyroom

Study rooms, ambient audio engine (Web Audio), presence.

Work from this folder: `cd src/modules/studyroom && claude`. Stay inside it unless a task names another path.
Deeper notes (read on demand, keep current): `./MEMORY.md`.

## Layout
- `client/`: studyroom
- `server/`: studyroom
- `shared/`: studyroom

## Entry points outside this folder (Next.js requires routes in src/app)
- `src/app/(dashboard)/studyroom/**`
- `src/app/api/studyroom/**`

## Depends on
- messaging (room chat)
- Platform (shared by all modules): `src/server/infrastructure`, `src/client/components`, `src/shared/lib`, `src/shared/api`, `prisma/`.

## Boundary rules
- Other modules may import only this module's `shared/` layer.
- Do not import another module's `client/` or `server/` (ESLint warns).
- Import with `@/src/modules/studyroom/...` or relative paths within this module.

## Verify
```
npx vitest run src/modules/studyroom
npx tsc --noEmit --incremental false
```
