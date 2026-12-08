# Modules

Each folder is one product area with its own `CLAUDE.md`. Open Claude inside the module folder you're working on to keep context small.

| Module | Owns |
|---|---|
| `landing` | Marketing site |
| `cohort-builder` | Creation studio, curriculum, intake, source pipeline |
| `cohort` | Cohort viewer, playback, progress |
| `feed-home` | Feed, explore, home dashboard |
| `messaging` | DMs, Centrifugo realtime, notifications, attachments |
| `studyroom` | Study rooms, ambient audio |
| `notes` | Local-first notes, GitHub sync |
| `auth-user` | Sign-in, user profile |

Layers inside a module: `client/` (React), `server/` (domain services), `shared/` (types, schemas, pure logic).

## Contract
- Cross-module imports go through the other module's `shared/` layer only.
- Code used by several modules lives in the platform: `src/server/infrastructure`, `src/client/components`, `src/shared/lib`, `src/shared/api`.
- Routes stay in `src/app` (Next.js requirement) and stay thin: they import from a module.
- `eslint.config.mjs` warns on imports into another module's `client/` or `server/`.
