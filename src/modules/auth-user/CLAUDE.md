# Module: auth-user

Sign-in screens, Auth.js wiring, user profile/domain.

Work from this folder: `cd src/modules/auth-user && claude`. Stay inside it unless a task names another path.

## Layout
- `client/`: auth
- `server/`: user
- `shared/`: auth

## Entry points outside this folder (Next.js requires routes in src/app)
- `src/app/(auth)/**`
- `src/app/[person]/**`
- `src/app/api/auth/**`
- `src/app/api/user/**`

## Depends on
- src/server/infrastructure/auth
- Platform (shared by all modules): `src/server/infrastructure`, `src/client/components`, `src/shared/lib`, `src/shared/api`, `prisma/`.

## Boundary rules
- Other modules may import only this module's `shared/` layer.
- Do not import another module's `client/` or `server/` (ESLint warns).
- Import with `@/src/modules/auth-user/...` or relative paths within this module.

## Verify
```
npx vitest run src/modules/auth-user
npx tsc --noEmit --incremental false
```
